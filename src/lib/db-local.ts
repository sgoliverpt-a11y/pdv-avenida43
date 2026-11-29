// Banco local do celular (IndexedDB). Guarda o catálogo para vender sem internet,
// as vendas (enviadas ou não) e os trabalhos de impressão.
import Dexie, { type EntityTable } from 'dexie'
import type {
  Categoria, Cliente, Dispositivo, FormaPagamento, Funcionario, Impressora, Produto, TicketAberto, Variante, VendaLocal,
} from './tipos'

export interface Parametro { chave: string; valor: unknown }

export interface TrabalhoImpressao {
  id: string
  venda_id: string
  funcao: 'recibo' | 'separacao'
  bytes: Uint8Array
  status: 'pendente' | 'impresso' | 'erro'
  tentativas: number
  erro?: string
  criado_em: string
  servidor?: boolean // true quando o trabalho também foi para a fila compartilhada
}

export const dbLocal = new Dexie('pdv-avenida43') as Dexie & {
  parametros: EntityTable<Parametro, 'chave'>
  categorias: EntityTable<Categoria, 'id'>
  produtos: EntityTable<Produto, 'id'>
  variantes: EntityTable<Variante, 'id'>
  clientes: EntityTable<Cliente, 'id'>
  funcionarios: EntityTable<Funcionario, 'id'>
  dispositivos: EntityTable<Dispositivo, 'id'>
  formas: EntityTable<FormaPagamento, 'id'>
  impressoras: EntityTable<Impressora, 'id'>
  vendas: EntityTable<VendaLocal, 'id'>
  impressoes: EntityTable<TrabalhoImpressao, 'id'>
  tickets: EntityTable<TicketAberto, 'id'>
}

dbLocal.version(1).stores({
  vendasPendentes: 'id, criadaEm',
  parametros: 'chave',
})

dbLocal.version(2).stores({
  vendasPendentes: null,
  parametros: 'chave',
  categorias: 'id',
  produtos: 'id, categoria_id, busca',
  variantes: 'id, produto_id',
  clientes: 'id, busca, pendente',
  funcionarios: 'id',
  dispositivos: 'id',
  formas: 'id',
  impressoras: 'id',
  vendas: 'id, criada_em, sincronizada, busca',
  impressoes: 'id, status, criado_em, venda_id',
})

dbLocal.version(3).stores({ tickets: 'id, atualizado_em, pendente' })

export async function lerParametro<T>(chave: string): Promise<T | undefined> {
  return (await dbLocal.parametros.get(chave))?.valor as T | undefined
}

export async function gravarParametro(chave: string, valor: unknown) {
  await dbLocal.parametros.put({ chave, valor })
}

/** Próximo número de venda deste celular. Atômico dentro do IndexedDB. */
export async function proximoNumeroLocal(): Promise<number> {
  return dbLocal.transaction('rw', dbLocal.parametros, async () => {
    const atual = ((await dbLocal.parametros.get('numero_local'))?.valor as number | undefined) ?? 0
    const prox = atual + 1
    await dbLocal.parametros.put({ chave: 'numero_local', valor: prox })
    return prox
  })
}
