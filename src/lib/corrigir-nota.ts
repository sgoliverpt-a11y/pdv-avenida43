// Corrigir nota lançada errado (fiado ou qualquer venda já enviada): editar itens ou excluir.
// Tudo acontece no servidor (editar_venda / cancelar_venda), que acerta o fiado e o estoque
// e guarda o histórico em venda_alteracoes. Usado pelo celular e pelo back office.
import { supabase } from './supabase'
import type { VendidoPor } from './tipos'
import { arred2 } from './util'

export interface LinhaNota {
  chave: string // só para a tela
  variante_id: string | null
  descricao: string
  vendido_por: VendidoPor
  quantidade: number
  preco_unitario: number
  desconto: number
}
export interface Nota {
  id: string; dispositivo_id: number; numero_local: number; cliente_nome: string | null
  criada_em: string; total: number; status: 'concluida' | 'cancelada'; tipo: 'venda' | 'reembolso'
  itens: LinhaNota[]
}
export interface Alteracao {
  id: string; acao: 'edicao' | 'exclusao'; motivo: string | null; funcionario_nome: string | null; criado_em: string
  antes: { total: number } | null; depois: { total: number } | null
}
export interface ProdutoEscolha { variante_id: string; descricao: string; vendido_por: VendidoPor; preco: number | null; busca: string }

export const totalLinha = (l: Pick<LinhaNota, 'quantidade' | 'preco_unitario' | 'desconto'>) =>
  Math.max(arred2(Math.round(l.quantidade * 1000) / 1000 * l.preco_unitario - l.desconto), 0)

const semRede = (e: { message: string }) => new Error(
  /fetch|network/i.test(e.message) ? 'Sem internet. Corrigir nota precisa de conexão.'
    : /editar_venda|cancelar_venda|p_funcionario_nome|schema cache/i.test(e.message) ? 'Falta rodar o SQL do passo 5 no Supabase (editar e excluir notas).'
    : e.message)

export async function carregarNota(vendaId: string): Promise<Nota> {
  const { data, error } = await supabase.from('vendas')
    .select('id, dispositivo_id, numero_local, cliente_nome, criada_em, total, status, tipo, venda_itens(linha, variante_id, descricao, vendido_por, quantidade, preco_unitario, desconto)')
    .eq('id', vendaId).single()
  if (error) throw semRede(error)
  type L = { linha: number; variante_id: string | null; descricao: string; vendido_por: VendidoPor; quantidade: number; preco_unitario: number; desconto: number }
  const itens = [...(data.venda_itens as L[])].sort((a, b) => a.linha - b.linha).map((i) => ({
    chave: String(i.linha), variante_id: i.variante_id, descricao: i.descricao, vendido_por: i.vendido_por,
    quantidade: Number(i.quantidade), preco_unitario: Number(i.preco_unitario), desconto: Number(i.desconto),
  }))
  return { ...data, total: Number(data.total), itens } as Nota
}

export async function salvarNota(vendaId: string, itens: LinhaNota[], motivo: string, func: { id: string | null; nome: string }) {
  const corpo = itens.map(({ chave: _c, ...i }) => ({ ...i, quantidade: Math.round(i.quantidade * 1000) / 1000 }))
  const { data, error } = await supabase.rpc('editar_venda', {
    p_venda_id: vendaId, p_itens: corpo, p_motivo: motivo, p_funcionario_id: func.id, p_funcionario_nome: func.nome,
  })
  if (error) throw semRede(error)
  return Number(data)
}

export async function excluirNota(vendaId: string, motivo: string, func: { id: string | null; nome: string }) {
  const { error } = await supabase.rpc('cancelar_venda', {
    p_venda_id: vendaId, p_motivo: motivo, p_funcionario_id: func.id, p_funcionario_nome: func.nome,
  })
  if (error) throw semRede(error)
}

export async function alteracoesNota(vendaId: string): Promise<Alteracao[]> {
  const { data, error } = await supabase.from('venda_alteracoes')
    .select('id, acao, motivo, funcionario_nome, criado_em, antes, depois').eq('venda_id', vendaId).order('criado_em')
  if (error) return [] // tabela ainda não criada (SQL do passo 5 não rodado)
  return data as Alteracao[]
}

/** Texto curto do que mudou entre a nota original e a corrigida, para a confirmação */
export function resumoMudancas(antes: LinhaNota[], depois: LinhaNota[]) {
  const linhas: string[] = []
  const porChave = new Map(depois.map((l) => [l.chave, l]))
  for (const a of antes) {
    const d = porChave.get(a.chave)
    if (!d) linhas.push(`Tirar ${a.descricao}`)
    else if (d.quantidade !== a.quantidade || d.preco_unitario !== a.preco_unitario) linhas.push(`Alterar ${a.descricao}`)
  }
  const chavesAntes = new Set(antes.map((a) => a.chave))
  for (const d of depois) if (!chavesAntes.has(d.chave)) linhas.push(`Incluir ${d.descricao}`)
  return linhas
}
