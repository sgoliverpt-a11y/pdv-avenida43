// Dados do estoque para o back office. O saldo de cada variação é mantido pelo banco:
// todo movimento entra em estoque_movimentos e o trigger atualiza variantes.estoque_atual.
import { supabase } from '../lib/supabase'
import type { VendidoPor } from '../lib/tipos'
import { qtd } from '../lib/util'

export interface ItemEstoque {
  id: string            // variante
  produto_id: string
  produto: string
  variacao: string | null
  nome: string          // "Tomate Italiano · Kg"
  categoria_id: string | null
  imagem_url: string | null
  vendido_por: VendidoPor
  controla_estoque: boolean
  estoque_atual: number
  estoque_minimo: number | null
  custo: number | null
  ativo: boolean
  volumes: { nome: string; fator: number }[]  // volumes que baixam desta variação: Caixa = 15 kg
}

export type TipoMov = 'entrada' | 'venda' | 'reembolso' | 'cancelamento' | 'ajuste' | 'perda' | 'contagem' | 'edicao'

export interface Movimento {
  id: string
  variante_id: string
  tipo: TipoMov
  quantidade: number
  saldo_apos: number | null
  custo_unitario: number | null
  venda_id: string | null
  observacao: string | null
  criado_em: string
  funcionario: string | null
  venda_numero: number | null
  venda_cliente: string | null
}

export const NOME_TIPO: Record<TipoMov, string> = {
  entrada: 'Entrada', venda: 'Venda', reembolso: 'Devolução', cancelamento: 'Venda cancelada',
  ajuste: 'Ajuste', perda: 'Perda', contagem: 'Contagem', edicao: 'Nota corrigida',
}

export const unidade = (porPeso: boolean) => (porPeso ? 'kg' : 'un')
export const fmtQtd = (v: number, porPeso: boolean) => `${qtd(v, porPeso)} ${unidade(porPeso)}`
export const baixo = (i: ItemEstoque) => i.controla_estoque && i.estoque_minimo != null && i.estoque_atual <= i.estoque_minimo

export async function carregarEstoque(): Promise<{ itens: ItemEstoque[]; categorias: { id: string; nome: string }[] }> {
  const [c, p, v, k] = await Promise.all([
    supabase.from('categorias').select('id, nome, ordem').order('ordem').order('nome'),
    supabase.from('produtos').select('id, nome, categoria_id, imagem_url, ativo'),
    supabase.from('variantes').select('id, produto_id, opcao1_valor, vendido_por, controla_estoque, estoque_atual, estoque_minimo, custo, ativo, ordem').order('ordem'),
    supabase.from('composicao').select('variante_id, componente_id, quantidade'),
  ])
  const e = [c, p, v, k].find((r) => r.error)?.error
  if (e) throw new Error(e.message)

  const produtos = new Map(p.data!.map((x) => [x.id, x]))
  const variantes = new Map(v.data!.map((x) => [x.id, x]))
  const kits = new Set(k.data!.map((x) => x.variante_id))
  const volumes = new Map<string, { nome: string; fator: number }[]>()
  for (const x of k.data!) {
    const kit = variantes.get(x.variante_id)
    if (!kit || !kit.ativo) continue
    const prodKit = produtos.get(kit.produto_id)
    const comp = variantes.get(x.componente_id)
    const nome = comp && comp.produto_id === kit.produto_id ? kit.opcao1_valor ?? prodKit?.nome ?? '' : `${prodKit?.nome ?? ''}${kit.opcao1_valor ? ` ${kit.opcao1_valor}` : ''}`
    volumes.set(x.componente_id, [...(volumes.get(x.componente_id) ?? []), { nome, fator: Number(x.quantidade) }])
  }

  const itens: ItemEstoque[] = []
  for (const x of v.data!) {
    if (kits.has(x.id)) continue  // o volume baixa da variação base, não tem saldo próprio
    const pr = produtos.get(x.produto_id)
    if (!pr) continue
    itens.push({
      id: x.id, produto_id: x.produto_id, produto: pr.nome, variacao: x.opcao1_valor,
      nome: x.opcao1_valor ? `${pr.nome} · ${x.opcao1_valor}` : pr.nome,
      categoria_id: pr.categoria_id, imagem_url: pr.imagem_url, vendido_por: x.vendido_por as VendidoPor,
      controla_estoque: x.controla_estoque, estoque_atual: Number(x.estoque_atual),
      estoque_minimo: x.estoque_minimo == null ? null : Number(x.estoque_minimo),
      custo: x.custo == null ? null : Number(x.custo), ativo: x.ativo && pr.ativo,
      volumes: (volumes.get(x.id) ?? []).sort((a, b) => a.fator - b.fator),
    })
  }
  itens.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
  return { itens, categorias: c.data! }
}

/** Histórico de movimentos, mais novos primeiro */
export async function carregarMovimentos(f: { varianteId?: string; tipo?: string; de?: string; ate?: string; limite?: number }): Promise<Movimento[]> {
  let q = supabase.from('estoque_movimentos')
    .select('id, variante_id, tipo, quantidade, saldo_apos, custo_unitario, venda_id, observacao, criado_em, funcionarios(nome), vendas(numero, cliente_nome)')
    .order('criado_em', { ascending: false })
    .limit(f.limite ?? 300)
  if (f.varianteId) q = q.eq('variante_id', f.varianteId)
  if (f.tipo) q = q.eq('tipo', f.tipo)
  if (f.de) q = q.gte('criado_em', new Date(`${f.de}T00:00:00`).toISOString())
  if (f.ate) q = q.lt('criado_em', new Date(new Date(`${f.ate}T00:00:00`).getTime() + 864e5).toISOString())
  const { data, error } = await q
  if (error) throw new Error(error.message)
  type Linha = Omit<Movimento, 'funcionario' | 'venda_numero' | 'venda_cliente'> & {
    funcionarios: { nome: string } | null; vendas: { numero: number; cliente_nome: string | null } | null
  }
  return (data as unknown as Linha[]).map(({ funcionarios, vendas, ...m }) => ({
    ...m, quantidade: Number(m.quantidade), saldo_apos: m.saldo_apos == null ? null : Number(m.saldo_apos),
    custo_unitario: m.custo_unitario == null ? null : Number(m.custo_unitario),
    funcionario: funcionarios?.nome ?? null, venda_numero: vendas?.numero ?? null, venda_cliente: vendas?.cliente_nome ?? null,
  }))
}

/** Lança um movimento (entrada, perda, ajuste, devolução). Quantidade com sinal. */
export async function lancarMovimento(m: { variante_id: string; tipo: TipoMov; quantidade: number; custo_unitario?: number | null; observacao?: string | null }) {
  const { error } = await supabase.from('estoque_movimentos').insert(m)
  if (error) throw new Error(error.message)
}

/** Contagem: informa o saldo contado e o banco lança a diferença */
export async function lancarContagem(varianteId: string, saldo: number, observacao?: string | null) {
  const { error } = await supabase.rpc('registrar_contagem', { p_variante_id: varianteId, p_saldo: saldo, p_observacao: observacao || null })
  if (error) throw new Error(error.message)
}

export async function salvarConfigEstoque(varianteId: string, d: { estoque_minimo: number | null; controla_estoque: boolean }) {
  const { error } = await supabase.from('variantes').update(d).eq('id', varianteId)
  if (error) throw new Error(error.message)
}
