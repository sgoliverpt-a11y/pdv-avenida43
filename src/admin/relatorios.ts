// Dados dos relatórios: vendas concluídas do período com itens e pagamentos, mais o catálogo para agrupar por produto.
import { supabase } from '../lib/supabase'
import type { VendidoPor } from '../lib/tipos'
import { todasAsPaginas } from './paginar'

export interface VendaRel {
  id: string; tipo: 'venda' | 'reembolso'; dispositivo_id: number; cliente_id: string | null; cliente_nome: string | null
  funcionario_nome: string | null; desconto: number; total: number; criada_em: string
  itens: { variante_id: string | null; descricao: string; vendido_por: VendidoPor; quantidade: number; total: number }[]
  pagamentos: { forma_nome: string; valor: number; troco: number }[]
}
export interface Catalogo {
  variantes: Map<string, { produto_id: string; variacao: string | null }>
  produtos: Map<string, { nome: string; categoria_id: string | null }>
  categorias: { id: string; nome: string }[]
}

export async function carregarVendas(de: string, ate: string): Promise<VendaRel[]> {
  const ini = new Date(`${de}T00:00:00`).toISOString()
  const fim = new Date(new Date(`${ate}T00:00:00`).getTime() + 864e5).toISOString()
  type Linha = Omit<VendaRel, 'itens' | 'pagamentos'> & { venda_itens: VendaRel['itens']; venda_pagamentos: VendaRel['pagamentos'] }
  const linhas = await todasAsPaginas<Linha>((a, b) => supabase.from('vendas')
    .select('id, tipo, dispositivo_id, cliente_id, cliente_nome, funcionario_nome, desconto, total, criada_em, venda_itens(variante_id, descricao, vendido_por, quantidade, total), venda_pagamentos(forma_nome, valor, troco)')
    .eq('status', 'concluida').gte('criada_em', ini).lt('criada_em', fim)
    .order('criada_em').order('id').range(a, b) as unknown as PromiseLike<{ data: Linha[] | null; error: { message: string } | null }>)
  return linhas.map(({ venda_itens, venda_pagamentos, ...v }) => ({
    ...v, desconto: Number(v.desconto), total: Number(v.total),
    itens: venda_itens.map((i) => ({ ...i, quantidade: Number(i.quantidade), total: Number(i.total) })),
    pagamentos: venda_pagamentos.map((p) => ({ ...p, valor: Number(p.valor), troco: Number(p.troco) })),
  }))
}

export async function carregarCatalogo(): Promise<Catalogo> {
  const [v, p, c] = await Promise.all([
    supabase.from('variantes').select('id, produto_id, opcao1_valor'),
    supabase.from('produtos').select('id, nome, categoria_id'),
    supabase.from('categorias').select('id, nome, ordem').order('ordem').order('nome'),
  ])
  const e = [v, p, c].find((r) => r.error)?.error
  if (e) throw new Error(e.message)
  return {
    variantes: new Map(v.data!.map((x) => [x.id, { produto_id: x.produto_id, variacao: x.opcao1_valor }])),
    produtos: new Map(p.data!.map((x) => [x.id, { nome: x.nome, categoria_id: x.categoria_id }])),
    categorias: c.data!,
  }
}
