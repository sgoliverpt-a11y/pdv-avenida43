// Fiado: vendas anotadas para o cliente pagar depois, pagamentos que abatem a dívida e o extrato.
// O saldo junta os 4 celulares, então vem do Supabase. Vendas fiado feitas sem internet
// e ainda não enviadas entram no extrato a partir do próprio celular.
import { supabase } from './supabase'
import { dbLocal, lerParametro } from './db-local'
import { enfileirar } from './fila'
import { Papel } from './termica'
import { data, hora, logo, reais } from './recibo'
import type { Cliente, Config, FormaPagamento, Funcionario, VendidoPor } from './tipos'
import { arred2, novoId, numeroVenda } from './util'

export interface SaldoFiado { cliente_id: string; nome: string; comprado: number; pago: number; saldo: number; ultima_compra: string | null }
export interface CompraFiado {
  id: string; numero: string; criada_em: string; valor: number; pendente: boolean
  itens: { descricao: string; quantidade: number; preco_unitario: number; total: number; vendido_por: VendidoPor }[]
}
export interface PagamentoFiado { id: string; valor: number; forma_nome: string; criado_em: string }
export interface Extrato { cliente: { id: string; nome: string }; desde: string | null; compras: CompraFiado[]; pagamentos: PagamentoFiado[]; saldo: number }

async function idsFiado() {
  return (await dbLocal.formas.toArray()).filter((f) => f.tipo === 'fiado').map((f) => f.id)
}

/** Vendas fiado deste celular que ainda não subiram */
async function comprasLocais(clienteId?: string): Promise<(CompraFiado & { cliente_id: string; cliente_nome: string })[]> {
  const ids = await idsFiado()
  const pend = await dbLocal.vendas.where('sincronizada').equals(0).toArray()
  return pend.filter((v) => v.cliente_id && (!clienteId || v.cliente_id === clienteId))
    .map((v) => ({ v, valor: v.pagamentos.filter((p) => ids.includes(p.forma_pagamento_id)).reduce((s, p) => s + p.valor, 0) }))
    .filter((x) => x.valor > 0)
    .map(({ v, valor }) => ({
      id: v.id, numero: numeroVenda(v.dispositivo_id, v.numero_local), criada_em: v.criada_em, valor, pendente: true,
      itens: v.itens, cliente_id: v.cliente_id!, cliente_nome: v.cliente_nome ?? '',
    }))
}

export async function saldosFiado(): Promise<SaldoFiado[]> {
  const { data: linhas, error } = await supabase.from('fiado_saldos').select('cliente_id, nome, comprado, pago, saldo, ultima_compra')
  if (error) throw new Error(error.message)
  const m = new Map<string, SaldoFiado>(linhas.map((r) => [r.cliente_id, {
    ...r, comprado: Number(r.comprado), pago: Number(r.pago), saldo: Number(r.saldo),
  }]))
  for (const c of await comprasLocais()) {
    const s = m.get(c.cliente_id) ?? { cliente_id: c.cliente_id, nome: c.cliente_nome, comprado: 0, pago: 0, saldo: 0, ultima_compra: null }
    s.comprado = arred2(s.comprado + c.valor); s.saldo = arred2(s.saldo + c.valor)
    if (!s.ultima_compra || c.criada_em > s.ultima_compra) s.ultima_compra = c.criada_em
    m.set(c.cliente_id, s)
  }
  return [...m.values()].sort((a, b) => b.saldo - a.saldo || a.nome.localeCompare(b.nome))
}

export async function extratoFiado(cliente: { id: string; nome: string }, desde: string | null): Promise<Extrato> {
  const ids = await idsFiado()
  let qv = supabase.from('vendas')
    .select('id, dispositivo_id, numero_local, criada_em, venda_itens(linha, descricao, quantidade, preco_unitario, total, vendido_por), venda_pagamentos!inner(valor, forma_pagamento_id)')
    .eq('cliente_id', cliente.id).eq('status', 'concluida').eq('tipo', 'venda')
    .in('venda_pagamentos.forma_pagamento_id', ids).order('criada_em')
  let qp = supabase.from('fiado_pagamentos').select('id, valor, forma_nome, criado_em').eq('cliente_id', cliente.id).order('criado_em')
  if (desde) { qv = qv.gte('criada_em', desde); qp = qp.gte('criado_em', desde) }
  const [v, p, s] = await Promise.all([qv, qp, supabase.from('fiado_saldos').select('saldo').eq('cliente_id', cliente.id).maybeSingle()])
  const erro = v.error ?? p.error ?? s.error
  if (erro) throw new Error(erro.message)

  const compras: CompraFiado[] = (v.data ?? []).map((r) => ({
    id: r.id, numero: numeroVenda(r.dispositivo_id, r.numero_local), criada_em: r.criada_em, pendente: false,
    valor: r.venda_pagamentos.reduce((t: number, x: { valor: number }) => t + Number(x.valor), 0),
    itens: [...r.venda_itens].sort((a, b) => a.linha - b.linha).map((i) => ({
      descricao: i.descricao, quantidade: Number(i.quantidade), preco_unitario: Number(i.preco_unitario), total: Number(i.total), vendido_por: i.vendido_por,
    })),
  }))
  const locais = await comprasLocais(cliente.id)
  for (const c of locais) if (!desde || c.criada_em >= desde) compras.push(c)
  compras.sort((a, b) => a.criada_em.localeCompare(b.criada_em))
  const saldo = arred2(Number(s.data?.saldo ?? 0) + locais.reduce((t, c) => t + c.valor, 0))
  return { cliente, desde, compras, pagamentos: (p.data ?? []).map((x) => ({ ...x, valor: Number(x.valor) })), saldo }
}

export async function receberFiado(cliente: Cliente | { id: string; nome: string }, valor: number, forma: FormaPagamento, funcionario: Funcionario) {
  const { error } = await supabase.from('fiado_pagamentos').insert({
    id: novoId(), cliente_id: cliente.id, valor: arred2(valor), forma_pagamento_id: forma.id, forma_nome: forma.nome,
    funcionario_id: funcionario.id, funcionario_nome: funcionario.nome,
    dispositivo_id: (await lerParametro<number>('dispositivo_id')) ?? null,
  })
  if (error) throw new Error(error.message)
}

/** Compras agrupadas por dia, com o total de cada dia */
export function porDia(compras: CompraFiado[]) {
  const m = new Map<string, { dia: string; compras: CompraFiado[]; total: number }>()
  for (const c of compras) {
    const dia = new Date(c.criada_em).toLocaleDateString('pt-BR')
    const g = m.get(dia) ?? { dia, compras: [], total: 0 }
    g.compras.push(c); g.total = arred2(g.total + c.valor)
    m.set(dia, g)
  }
  return [...m.values()]
}

export async function imprimirExtrato(x: Extrato) {
  const cfg = await lerParametro<Config>('config')
  if (!cfg) return
  const p = new Papel()
  const l = await logo(cfg)
  if (l) p.bits(l)
  p.texto(cfg.loja.nome, { alinhar: 'centro', tam: 24 }).espaco(8)
    .texto('EXTRATO FIADO', { alinhar: 'centro', tam: 30 }).espaco(6)
    .texto(`Cliente: ${x.cliente.nome}`, { tam: 24 })
    .texto(x.desde ? `Período: desde ${data(x.desde)}` : 'Período: todas as compras', { negrito: false })
    .tracejado()
  for (const g of porDia(x.compras)) {
    p.par(g.dia, reais(g.total), { tam: 24 })
    for (const c of g.compras) for (const it of c.itens) {
      const peso = it.vendido_por === 'peso'
      p.par(it.descricao, reais(it.total), { negrito: false })
      p.texto(`${(peso ? it.quantidade.toFixed(3) : String(+it.quantidade.toFixed(3))).replace('.', ',')} x ${reais(it.preco_unitario)}`, { negrito: false, tam: 20 })
    }
    p.espaco(10)
  }
  if (!x.compras.length) p.texto('Nenhuma compra no período.', { negrito: false })
  const totalCompras = arred2(x.compras.reduce((s, c) => s + c.valor, 0))
  p.tracejado().par('Total das compras', reais(totalCompras))
  if (x.pagamentos.length) {
    p.tracejado().texto('Pagamentos')
    for (const pg of x.pagamentos) p.par(`${data(pg.criado_em)} ${pg.forma_nome}`, '-' + reais(pg.valor), { negrito: false })
  }
  const agora = new Date().toISOString()
  p.tracejado().par('TOTAL DEVENDO', reais(x.saldo), { tam: 30 }).tracejado()
    .texto(`${data(agora)} ${hora(agora)}`, { negrito: false, tam: 18 })
  await enfileirar(novoId(), 'recibo', p.bytes(), false)
}
