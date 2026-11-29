import type { VendidoPor } from '../lib/tipos'

export interface CategoriaAdm { id: string; nome: string; ordem: number }

export interface ProdutoAdm {
  id: string
  nome: string
  categoria_id: string | null
  descricao: string | null
  vendido_por: VendidoPor
  imagem_url: string | null
  ativo: boolean
  opcao1_nome: string | null
}

export interface VarianteAdm {
  id: string
  produto_id: string
  opcao1_valor: string | null
  sku: string | null
  preco: number | null
  vendido_por: VendidoPor
  ativo: boolean
  ordem: number
}
