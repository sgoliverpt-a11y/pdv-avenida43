export type VendidoPor = 'peso' | 'unidade'

export interface Categoria { id: string; nome: string; ordem: number }

export interface Produto {
  id: string
  nome: string
  categoria_id: string | null
  vendido_por: VendidoPor
  imagem_url: string | null
  ativo: boolean
  busca: string // nome sem acento, para filtrar no celular
}

export interface Variante {
  id: string
  produto_id: string
  opcao1_valor: string | null
  opcao2_valor: string | null
  opcao3_valor: string | null
  sku: string | null
  preco: number | null
  vendido_por: VendidoPor
  ativo: boolean
  ordem: number
}

export interface Cliente {
  id: string
  nome: string
  telefone: string | null
  busca: string
  pendente?: 1 // criado offline, ainda não enviado
}

export interface Funcionario { id: string; nome: string; pin_hash: string | null; ativo: boolean }
export interface Dispositivo { id: number; nome: string }
export interface FormaPagamento { id: number; nome: string; tipo: 'pix' | 'dinheiro' | 'cartao' | 'outro' | 'fiado'; ordem: number }
export interface Impressora { id: number; nome: string; funcao: 'recibo' | 'separacao' | 'ambos' }

export interface ItemCarrinho {
  linha: number
  variante_id: string
  produto_id: string
  descricao: string
  vendido_por: VendidoPor
  quantidade: number
  preco_unitario: number
  total: number
  separado?: true // já saiu na separação quando o ticket foi salvo
  uid?: string // código fixo do item (tela de separação no tablet)
}

export interface Pagamento { forma_pagamento_id: number; forma_nome: string; valor: number; troco: number }

/** Venda como sai do celular; é o corpo de registrar_venda() */
export interface Venda {
  id: string
  tipo: 'venda' | 'reembolso'
  dispositivo_id: number
  numero_local: number
  cliente_id: string | null
  cliente_nome: string | null
  funcionario_id: string | null
  funcionario_nome: string | null
  subtotal: number
  desconto: number
  total: number
  observacao: string | null
  criada_em: string
  itens: Omit<ItemCarrinho, 'produto_id'>[]
  pagamentos: Pagamento[]
}

export interface VendaLocal extends Venda {
  sincronizada: 0 | 1
  numero_servidor?: number
  cancelada?: boolean // cancelada no back office
  erro?: string
  busca: string // cliente sem acento, para achar o recibo pelo nome
}

export interface Config {
  loja: { nome: string; subtitulo: string; whatsapp: string; retirada: string }
  recibo: { rodape: string; imprimir_separacao: boolean }
  logo_recibo?: { imagem: string | null } // PNG em data URL enviado pelo back office; sem ele usa /logo-recibo.png
}

/** Carrinho guardado para continuar depois (tickets em aberto do Loyverse) */
export interface TicketAberto {
  id: string
  nome: string
  cliente: Cliente | null
  itens: ItemCarrinho[]
  total: number
  dispositivo_id: number | null
  funcionario_nome: string | null
  atualizado_em: string
  pendente?: 1 // mudança ainda não enviada
  apagado?: 1  // fechado sem internet; some do servidor quando voltar
}
