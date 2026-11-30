// Fiado no back office: saldo de cada cliente (view fiado_saldos), extrato e pagamentos.
import { supabase } from '../lib/supabase'
import type { VendidoPor } from '../lib/tipos'
import { arred2, numeroVenda } from '../lib/util'

export interface SaldoAdm {
  cliente_id: string; nome: string; comprado: number; pago: number; saldo: number
  ultima_compra: string | null; ultimo_pagamento: string | null
}
export interface CompraAdm {
  id: string; numero: string; criada_em: string; valor: number; funcionario: string | null
  itens: { descricao: string; quantidade: number; preco_unitario: number; total: number; vendido_por: VendidoPor }[]
}
export interface PagamentoAdm { id: string; valor: number; forma_nome: string; criado_em: string; funcionario_nome: string | null; observacao: string | null }
export interface FormaAdm { id: number; nome: string; tipo: string }

export async function carregarSaldos(): Promise<SaldoAdm[]> {
  const { data, error } = await supabase.from('fiado_saldos').select('cliente_id, nome, comprado, pago, saldo, ultima_compra, ultimo_pagamento')
  if (error) throw new Error(error.message)
  return data.map((r) => ({ ...r, comprado: Number(r.comprado), pago: Number(r.pago), saldo: Number(r.saldo) }))
    .sort((a, b) => b.saldo - a.saldo || a.nome.localeCompare(b.nome, 'pt-BR'))
}

export async function carregarFormas(): Promise<FormaAdm[]> {
  const { data, error } = await supabase.from('formas_pagamento').select('id, nome, tipo, ordem').eq('ativo', true).order('ordem')
  if (error) throw new Error(error.message)
  return data
}

/** Compras no fiado e pagamentos do cliente a partir de `desde` (null = tudo) */
export async function extrato(clienteId: string, desde: string | null, formasFiado: number[]) {
  let qv = supabase.from('vendas')
    .select('id, dispositivo_id, numero_local, criada_em, funcionario_nome, venda_itens(linha, descricao, quantidade, preco_unitario, total, vendido_por), venda_pagamentos!inner(valor, forma_pagamento_id)')
    .eq('cliente_id', clienteId).eq('status', 'concluida').eq('tipo', 'venda')
    .in('venda_pagamentos.forma_pagamento_id', formasFiado).order('criada_em')
  let qp = supabase.from('fiado_pagamentos').select('id, valor, forma_nome, criado_em, funcionario_nome, observacao').eq('cliente_id', clienteId).order('criado_em')
  if (desde) { qv = qv.gte('criada_em', desde); qp = qp.gte('criado_em', desde) }
  const [v, p] = await Promise.all([qv, qp])
  const erro = v.error ?? p.error
  if (erro) throw new Error(erro.message)
  type LinhaV = { id: string; dispositivo_id: number; numero_local: number; criada_em: string; funcionario_nome: string | null
    venda_itens: { linha: number; descricao: string; quantidade: number; preco_unitario: number; total: number; vendido_por: VendidoPor }[]
    venda_pagamentos: { valor: number }[] }
  const compras: CompraAdm[] = (v.data as unknown as LinhaV[]).map((r) => ({
    id: r.id, numero: numeroVenda(r.dispositivo_id, r.numero_local), criada_em: r.criada_em, funcionario: r.funcionario_nome,
    valor: arred2(r.venda_pagamentos.reduce((t, x) => t + Number(x.valor), 0)),
    itens: [...r.venda_itens].sort((a, b) => a.linha - b.linha).map((i) => ({
      descricao: i.descricao, quantidade: Number(i.quantidade), preco_unitario: Number(i.preco_unitario), total: Number(i.total), vendido_por: i.vendido_por,
    })),
  }))
  const pagamentos: PagamentoAdm[] = (p.data ?? []).map((x) => ({ ...x, valor: Number(x.valor) }))
  return { compras, pagamentos }
}

export async function registrarPagamento(clienteId: string, valor: number, forma: FormaAdm, observacao: string | null) {
  const { error } = await supabase.from('fiado_pagamentos').insert({
    id: crypto.randomUUID(), cliente_id: clienteId, valor: arred2(valor), forma_pagamento_id: forma.id, forma_nome: forma.nome,
    funcionario_nome: 'Back office', observacao,
  })
  if (error) throw new Error(error.message)
}

export async function apagarPagamento(id: string) {
  const { error } = await supabase.from('fiado_pagamentos').delete().eq('id', id)
  if (error) throw new Error(error.message)
}

/** Compras agrupadas por dia, com o total de cada dia */
export function porDia(compras: CompraAdm[]) {
  const m = new Map<string, { dia: string; compras: CompraAdm[]; total: number }>()
  for (const c of compras) {
    const dia = new Date(c.criada_em).toLocaleDateString('pt-BR')
    const g = m.get(dia) ?? { dia, compras: [], total: 0 }
    g.compras.push(c); g.total = arred2(g.total + c.valor)
    m.set(dia, g)
  }
  return [...m.values()]
}
