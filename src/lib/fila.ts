// Fila de impressão compartilhada pelos 4 celulares.
// Cada impressão vira um trabalho em fila_impressao (Supabase) com os bytes prontos.
// Qualquer celular que tenha aquela impressora configurada pega o próximo trabalho com
// pegar_trabalho_impressao() (um por vez, FOR UPDATE SKIP LOCKED), imprime, marca como impresso
// e desconecta, liberando a impressora. Sem internet, o celular imprime direto o que é dele.
import { supabase } from './supabase'
import { dbLocal, lerParametro, type TrabalhoImpressao } from './db-local'
import { desconectar, enviar, temImpressora, type Funcao } from './impressora'
import { novoId } from './util'

const paraBase64 = (b: Uint8Array) => { let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s) }
const deBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

type Ouvinte = () => void
const ouvintes = new Set<Ouvinte>()
export const aoMudarFila = (f: Ouvinte) => { ouvintes.add(f); return () => { ouvintes.delete(f) } }
const avisar = () => ouvintes.forEach((f) => f())

async function idImpressora(f: Funcao): Promise<number | null> {
  const lista = await dbLocal.impressoras.toArray()
  return (lista.find((i) => i.funcao === f) ?? lista.find((i) => i.funcao === 'ambos'))?.id ?? null
}

export async function enfileirar(vendaId: string, funcao: Funcao, bytes: Uint8Array, vendaNoServidor: boolean) {
  const t: TrabalhoImpressao = {
    id: novoId(), venda_id: vendaId, funcao, bytes, status: 'pendente', tentativas: 0, criado_em: new Date().toISOString(),
  }
  const impId = await idImpressora(funcao)
  const disp = await lerParametro<number>('dispositivo_id')
  if (navigator.onLine && impId) {
    const { error } = await supabase.from('fila_impressao').insert({
      id: t.id, impressora_id: impId, venda_id: vendaNoServidor ? vendaId : null, tipo: funcao,
      conteudo: paraBase64(bytes), pedido_por: disp ?? null,
    })
    t.servidor = !error
  }
  await dbLocal.impressoes.put(t)
  avisar()
  void processarFila()
}

let rodando = false
export async function processarFila() {
  if (rodando) return
  rodando = true
  try {
    const disp = await lerParametro<number>('dispositivo_id')
    for (const funcao of ['recibo', 'separacao'] as Funcao[]) {
      if (!(await temImpressora(funcao))) continue
      try {
        if (navigator.onLine) await processarServidor(funcao, disp ?? null)
        await processarLocal(funcao)
      } finally {
        await desconectar(funcao)
      }
    }
    if (navigator.onLine) await atualizarStatus()
  } finally {
    rodando = false
    avisar()
  }
}

async function processarServidor(funcao: Funcao, disp: number | null) {
  const impId = await idImpressora(funcao)
  if (!impId) return
  for (let i = 0; i < 20; i++) {
    const { data, error } = await supabase.rpc('pegar_trabalho_impressao', { p_impressora_id: impId, p_dispositivo_id: disp })
    if (error || !data?.length) return
    const job = data[0] as { id: string; conteudo: string | null }
    try {
      if (job.conteudo) await enviar(funcao, deBase64(job.conteudo))
      await supabase.from('fila_impressao').update({ status: 'impresso', erro: null }).eq('id', job.id)
      await dbLocal.impressoes.update(job.id, { status: 'impresso' })
    } catch (e) {
      // Impressora ocupada ou desligada: devolve para a fila para outro celular (ou nova tentativa)
      await supabase.from('fila_impressao').update({ status: 'pendente', erro: String((e as Error).message ?? e) }).eq('id', job.id)
      return
    }
    avisar()
  }
}

/** Trabalhos que não chegaram ao servidor (feitos sem internet): imprime direto */
async function processarLocal(funcao: Funcao) {
  const locais = (await dbLocal.impressoes.where('status').equals('pendente').sortBy('criado_em'))
    .filter((t) => t.funcao === funcao && !t.servidor)
  for (const t of locais) {
    try {
      await enviar(funcao, t.bytes)
      await dbLocal.impressoes.update(t.id, { status: 'impresso' })
    } catch (e) {
      await dbLocal.impressoes.update(t.id, { tentativas: t.tentativas + 1, erro: String((e as Error).message ?? e) })
      return
    }
  }
}

/** Atualiza no celular o que outro celular imprimiu */
async function atualizarStatus() {
  const pend = await dbLocal.impressoes.where('status').equals('pendente').toArray()
  const ids = pend.filter((t) => t.servidor).map((t) => t.id)
  if (!ids.length) return
  const { data } = await supabase.from('fila_impressao').select('id, status, erro').in('id', ids)
  for (const r of data ?? []) if (r.status === 'impresso') await dbLocal.impressoes.update(r.id, { status: 'impresso' })
}

export async function pendentesNaFila() {
  return dbLocal.impressoes.where('status').equals('pendente').count()
}

/** Roda a fila de tempos em tempos enquanto o app está aberto */
export function iniciarFilaAutomatica(intervaloMs = 8000) {
  const t = setInterval(() => { void processarFila() }, intervaloMs)
  const online = () => { void processarFila() }
  window.addEventListener('online', online)
  return () => { clearInterval(t); window.removeEventListener('online', online) }
}
