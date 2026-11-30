// Recibos (vendas) e clientes para o back office.
import { supabase } from '../lib/supabase'
import type { VendidoPor } from '../lib/tipos'
import { semAcento } from '../lib/util'
import { todasAsPaginas } from './paginar'

export interface ReciboResumo {
  id: string
  tipo: 'venda' | 'reembolso'
  dispositivo_id: number
  numero_local: number
  numero: number
  cliente_id: string | null
  cliente_nome: string | null
  funcionario_nome: string | null
  subtotal: number
  desconto: number
  total: number
  status: 'concluida' | 'cancelada'
  observacao: string | null
  criada_em: string
  pagamentos: { forma_pagamento_id: number | null; forma_nome: string; valor: number; troco: number }[]
}

export interface ReciboItem { linha: number; descricao: string; vendido_por: VendidoPor; quantidade: number; preco_unitario: number; desconto: number; total: number }

const CAMPOS = 'id, tipo, dispositivo_id, numero_local, numero, cliente_id, cliente_nome, funcionario_nome, subtotal, desconto, total, status, observacao, criada_em, venda_pagamentos(forma_pagamento_id, forma_nome, valor, troco)'

type Linha = Omit<ReciboResumo, 'pagamentos'> & { venda_pagamentos: ReciboResumo['pagamentos'] }
const converter = (l: Linha): ReciboResumo => {
  const { venda_pagamentos, ...v } = l
  return {
    ...v, subtotal: Number(v.subtotal), desconto: Number(v.desconto), total: Number(v.total),
    pagamentos: venda_pagamentos.map((p) => ({ ...p, valor: Number(p.valor), troco: Number(p.troco) })),
  }
}

export interface FiltroRecibos { busca: string; de: string; ate: string; clienteId?: string; limite?: number }

/** "2-0145" → PDV 2, venda 145. Número puro → nº geral do servidor ou nº do celular. */
function lerNumeroVenda(t: string): { disp?: number; local?: number; numero?: number } | null {
  const m = t.match(/^#?\s*(\d+)\s*-\s*(\d+)$/)
  if (m) return { disp: Number(m[1]), local: Number(m[2]) }
  if (/^#?\d+$/.test(t)) return { numero: Number(t.replace('#', '')) }
  return null
}

export async function buscarRecibos(f: FiltroRecibos): Promise<ReciboResumo[]> {
  let q = supabase.from('vendas').select(CAMPOS).order('criada_em', { ascending: false }).limit(f.limite ?? 1000)
  const termo = f.busca.trim()
  const num = lerNumeroVenda(termo)
  if (f.clienteId) q = q.eq('cliente_id', f.clienteId)
  if (num?.disp != null) q = q.eq('dispositivo_id', num.disp).eq('numero_local', num.local!)
  else if (num?.numero != null) q = q.or(`numero.eq.${num.numero},numero_local.eq.${num.numero}`)
  else {
    if (f.de) q = q.gte('criada_em', new Date(`${f.de}T00:00:00`).toISOString())
    if (f.ate) q = q.lt('criada_em', new Date(new Date(`${f.ate}T00:00:00`).getTime() + 864e5).toISOString())
    // Busca pelo nome sem ligar para acento: no banco cada vogal vira "_" (qualquer letra), aqui confere certinho
    if (termo) q = q.ilike('cliente_nome', `%${semAcento(termo).replace(/[%_\\]/g, '').replace(/[aeiouc]/g, '_')}%`)
  }
  const { data, error } = await q
  if (error) throw new Error(error.message)
  const lista = (data as unknown as Linha[]).map(converter)
  if (!termo || num) return lista
  const t = semAcento(termo)
  return lista.filter((v) => semAcento(v.cliente_nome ?? '').includes(t))
}

export async function itensRecibo(vendaId: string): Promise<ReciboItem[]> {
  const { data, error } = await supabase.from('venda_itens')
    .select('linha, descricao, vendido_por, quantidade, preco_unitario, desconto, total').eq('venda_id', vendaId).order('linha')
  if (error) throw new Error(error.message)
  return data.map((i) => ({ ...i, quantidade: Number(i.quantidade), preco_unitario: Number(i.preco_unitario), desconto: Number(i.desconto), total: Number(i.total) })) as ReciboItem[]
}

/** Cancela a venda e devolve ao estoque o que ela baixou */
export async function cancelarVenda(vendaId: string, motivo: string) {
  const { error } = await supabase.rpc('cancelar_venda', { p_venda_id: vendaId, p_motivo: motivo || null })
  if (error) throw new Error(error.message)
}

// ---------------------------------------------------------------------------
// Clientes
// ---------------------------------------------------------------------------

export interface ClienteAdm {
  id: string
  nome: string
  telefone: string | null
  observacao: string | null
  criado_em: string
  compras: number
  gasto: number
  ultima: string | null
  fiado: number  // saldo devendo
}

export async function carregarClientes(): Promise<ClienteAdm[]> {
  const [c, v, f] = await Promise.all([
    todasAsPaginas((de, ate) => supabase.from('clientes').select('id, nome, telefone, observacao, criado_em').order('nome').order('id').range(de, ate))
      .then((data) => ({ data, error: null }), (e: Error) => ({ data: null, error: { message: e.message } })),
    todasAsPaginas((de, ate) => supabase.from('vendas').select('cliente_id, total, criada_em').not('cliente_id', 'is', null)
      .eq('status', 'concluida').eq('tipo', 'venda').order('id').range(de, ate))
      .then((data) => ({ data, error: null }), (e: Error) => ({ data: null, error: { message: e.message } })),
    supabase.from('fiado_saldos').select('cliente_id, saldo'),
  ])
  const e = [c, v].find((r) => r.error)?.error
  if (e) throw new Error(e.message)
  const stats = new Map<string, { compras: number; gasto: number; ultima: string | null }>()
  for (const x of v.data!) {
    const s = stats.get(x.cliente_id!) ?? { compras: 0, gasto: 0, ultima: null }
    s.compras++; s.gasto += Number(x.total)
    if (!s.ultima || x.criada_em > s.ultima) s.ultima = x.criada_em
    stats.set(x.cliente_id!, s)
  }
  const fiado = new Map((f.data ?? []).map((x) => [x.cliente_id as string, Number(x.saldo)]))
  return c.data!.map((x) => ({ ...x, compras: 0, gasto: 0, ultima: null, ...stats.get(x.id), fiado: fiado.get(x.id) ?? 0 }))
}

export async function salvarCliente(d: { id?: string; nome: string; telefone: string | null; observacao: string | null }) {
  const corpo = { nome: d.nome, telefone: d.telefone, observacao: d.observacao }
  const r = d.id
    ? await supabase.from('clientes').update(corpo).eq('id', d.id)
    : await supabase.from('clientes').insert({ id: crypto.randomUUID(), ...corpo })
  if (r.error) throw new Error(r.error.message)
  // Recibos guardam o nome do momento da venda; ao corrigir o nome, os recibos passam a achar pelo nome novo
  if (d.id) await supabase.from('vendas').update({ cliente_nome: d.nome }).eq('cliente_id', d.id)
}

/** Junta dois cadastros do mesmo cliente: as vendas, fiados e tickets do duplicado passam para o principal */
export async function juntarClientes(principal: { id: string; nome: string }, duplicadoId: string) {
  const passos = [
    supabase.from('vendas').update({ cliente_id: principal.id, cliente_nome: principal.nome }).eq('cliente_id', duplicadoId),
    supabase.from('fiado_pagamentos').update({ cliente_id: principal.id }).eq('cliente_id', duplicadoId),
    supabase.from('tickets_abertos').update({ cliente_id: principal.id, cliente_nome: principal.nome }).eq('cliente_id', duplicadoId),
  ]
  for (const p of passos) { const { error } = await p; if (error) throw new Error(error.message) }
  const { error } = await supabase.from('clientes').delete().eq('id', duplicadoId)
  if (error) throw new Error(error.message)
}

export async function excluirCliente(id: string) {
  const { error } = await supabase.from('clientes').delete().eq('id', id)
  if (error) throw new Error(error.message.includes('foreign key') ? 'Este cliente tem pagamentos de fiado; não dá para excluir.' : error.message)
}
