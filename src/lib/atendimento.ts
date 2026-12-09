// Atendimentos em andamento, para a tela de separação no tablet.
// O celular publica o carrinho (nome do cliente e itens) a cada mudança; o tablet recebe
// pelo Supabase Realtime e risca os itens separados. Sem internet nada disso funciona,
// e a separação impressa continua sendo o caminho de sempre.
import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { lerParametro } from './db-local'
import type { ItemCarrinho, VendidoPor } from './tipos'
import { novoId } from './util'

export type StatusAtendimento = 'aberto' | 'salvo' | 'cobrado' | 'cancelado'
export interface ItemAtendimento { uid: string; descricao: string; quantidade: number; vendido_por: VendidoPor }
/** Item riscado no tablet: a quantidade e a descrição que estavam na hora */
export interface Marca { q: number; d: string; v?: VendidoPor }
export interface Atendimento {
  id: string
  dispositivo_id: number | null
  funcionario_nome: string | null
  nome: string
  itens: ItemAtendimento[]
  status: StatusAtendimento
  separados: Record<string, Marca>
  criado_em: string
  atualizado_em: string
  concluido_em: string | null
}

/** Todo item do carrinho ganha um código fixo, para a marcação do tablet não pular de item */
export const comUid = (itens: ItemCarrinho[]) => itens.map((i) => (i.uid ? i : { ...i, uid: novoId() }))

// ---------- Celular: publicar ----------
interface Publicacao {
  id: string; nome: string; status: StatusAtendimento; funcionario_nome: string | null; itens: ItemCarrinho[]
}
const fila = new Map<string, Publicacao>()
const publicados = new Set<string>()
let timer: ReturnType<typeof setTimeout> | null = null
let enviando: Promise<void> | null = null

/** Já foi para o tablet (então mudanças, mesmo para vazio, precisam ir também) */
export const jaPublicado = (id: string) => publicados.has(id) || fila.has(id)

/** Guarda a última versão deste atendimento e envia logo em seguida (junta toques rápidos) */
export function publicarAtendimento(p: Publicacao, imediato = false) {
  tirarDaTela.delete(p.id) // reaberto depois de tirado
  fila.set(p.id, p)
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => { timer = null; void enviarFila() }, imediato ? 0 : 400)
}

// Um envio por vez, na ordem. Se pedirem outro envio no meio, roda mais uma volta no fim
// (antes, dois pedidos ao mesmo tempo podiam abrir dois envios em paralelo).
let deNovo = false
function enviarFila(): Promise<void> {
  if (enviando) { deNovo = true; return enviando }
  enviando = (async () => {
    try {
      do { deNovo = false; await enviarUmaVez() } while (deNovo && navigator.onLine)
    } finally { enviando = null }
  })()
  return enviando
}

async function enviarUmaVez() {
  if (!navigator.onLine) return
  const disp = (await lerParametro<number>('dispositivo_id')) ?? null
  for (const id of [...tirarDaTela]) {
    const { error } = await supabase.from('atendimentos')
      .update({ status: 'cancelado', concluido_em: new Date().toISOString() }).eq('id', id)
    if (!error) { tirarDaTela.delete(id); publicados.delete(id) }
  }
  for (const [id, p] of [...fila]) {
    if (tirarDaTela.has(id)) continue
    const { error } = await supabase.from('atendimentos').upsert({
      id, nome: p.nome, status: p.status, funcionario_nome: p.funcionario_nome, dispositivo_id: disp,
      itens: p.itens.map((i) => ({ uid: i.uid, descricao: i.descricao, quantidade: i.quantidade, vendido_por: i.vendido_por })),
      atualizado_em: new Date().toISOString(), concluido_em: null,
    })
    if (error) { console.warn('Atendimento não foi para o tablet', error.message); continue }
    // Só tira da fila se não chegou versão mais nova enquanto enviava
    if (fila.get(id) === p) fila.delete(id)
    publicados.add(id)
  }
}

/** Ticket excluído ou carrinho limpo: some da tela de separação (também quando a exclusão foi feita sem internet) */
const tirarDaTela = new Set<string>()
export function tirarDoTablet(id: string | undefined) {
  if (!id) return
  fila.delete(id) // nada mais deste atendimento vai para o tablet
  tirarDaTela.add(id)
  void enviarFila()
}

// Sem internet a fila espera; tenta de novo quando a conexão volta e de tempos em tempos
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { void enviarFila() })
  setInterval(() => { if (fila.size || tirarDaTela.size) void enviarFila() }, 15000)
}

/** Celular: acompanha o que o tablet já riscou neste atendimento */
export function useSeparados(id: string | undefined) {
  const [separados, setSeparados] = useState<Record<string, Marca>>({})
  useEffect(() => {
    setSeparados({})
    if (!id) return
    let vivo = true
    const ler = () => {
      void supabase.from('atendimentos').select('separados').eq('id', id).maybeSingle()
        .then(({ data }) => { if (vivo && data) setSeparados(data.separados ?? {}) })
    }
    ler()
    const canal = supabase.channel('atendimento-' + id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'atendimentos', filter: `id=eq.${id}` },
        (p) => { if (vivo && p.new && 'separados' in p.new) setSeparados((p.new as Atendimento).separados ?? {}) })
      .subscribe((s) => { if (s === 'SUBSCRIBED') ler() })
    return () => { vivo = false; void supabase.removeChannel(canal) }
  }, [id])
  return separados
}

// ---------- Tablet ----------
export const marcar = (id: string, uid: string, marca: Marca | null) =>
  supabase.rpc('marcar_separado', { p_id: id, p_uid: uid, p_marca: marca })

/** Marca todos os itens como separados e tira da tela, de uma vez */
export const todosSeparados = (a: Pick<Atendimento, 'itens'>): Record<string, Marca> =>
  Object.fromEntries(a.itens.map((i) => [i.uid, { q: i.quantidade, d: i.descricao, v: i.vendido_por }]))
export const separarTudoETirar = (a: Atendimento, quando: string) =>
  supabase.from('atendimentos').update({ separados: todosSeparados(a), concluido_em: quando }).eq('id', a.id)

export const concluir = (id: string) =>
  supabase.from('atendimentos').update({ concluido_em: new Date().toISOString() }).eq('id', id)

/** Situação de cada item na tela do tablet */
export function situacao(item: ItemAtendimento, separados: Record<string, Marca>): 'falta' | 'separado' | 'mudou' {
  const m = separados[item.uid]
  if (!m) return 'falta'
  return Math.abs(m.q - item.quantidade) < 0.0005 ? 'separado' : 'mudou'
}

/** Itens riscados que saíram do pedido (removidos no celular): precisam voltar */
export const removidos = (a: Pick<Atendimento, 'itens' | 'separados'>) => {
  const uids = new Set(a.itens.map((i) => i.uid))
  return Object.entries(a.separados ?? {}).filter(([uid]) => !uids.has(uid))
}

export const tudoSeparado = (a: Atendimento) =>
  a.itens.length > 0 && a.itens.every((i) => situacao(i, a.separados) === 'separado') && removidos(a).length === 0
