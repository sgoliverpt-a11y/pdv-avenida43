import { dbLocal, lerParametro, proximoNumeroLocal } from './db-local'
import { enfileirar } from './fila'
import { bytesRecibo, bytesSeparacao, papelSeparacaoTicket } from './recibo'
import { enviarPendentes } from './sincronizar'
import type { Cliente, Config, Funcionario, ItemCarrinho, Pagamento, Venda, VendaLocal } from './tipos'
import { arred2, novoId, semAcento } from './util'

export async function finalizarVenda(args: {
  itens: ItemCarrinho[]
  cliente: Cliente | null
  funcionario: Funcionario
  pagamentos: Pagamento[]
}): Promise<VendaLocal> {
  const dispositivo_id = (await lerParametro<number>('dispositivo_id'))!
  const numero_local = await proximoNumeroLocal()
  const subtotal = arred2(args.itens.reduce((s, i) => s + i.total, 0))
  const venda: VendaLocal = {
    id: novoId(),
    tipo: 'venda',
    dispositivo_id,
    numero_local,
    cliente_id: args.cliente?.id ?? null,
    cliente_nome: args.cliente?.nome ?? null,
    funcionario_id: args.funcionario.id,
    funcionario_nome: args.funcionario.nome,
    subtotal,
    desconto: 0,
    total: subtotal,
    observacao: null,
    criada_em: new Date().toISOString(),
    itens: args.itens.map(({ produto_id: _p, separado: _s, ...it }, i) => ({ ...it, linha: i + 1 })),
    pagamentos: args.pagamentos,
    sincronizada: 0,
    busca: semAcento(args.cliente?.nome ?? ''),
  }
  // Primeiro grava no celular: a venda nunca se perde, mesmo sem internet
  await dbLocal.vendas.put(venda)
  try { await enviarPendentes() } catch { /* fica pendente e sobe depois */ }
  const salva = (await dbLocal.vendas.get(venda.id))!
  // Itens que já saíram na separação quando o ticket foi salvo não saem de novo
  const faltam = args.itens.flatMap((it, i) => (it.separado ? [] : [i + 1]))
  await imprimirVenda(salva, faltam.length === args.itens.length ? {} : faltam.length ? { linhasSeparacao: faltam } : { separacao: false })
  return salva
}

export async function imprimirVenda(v: VendaLocal, o: { recibo?: boolean; separacao?: boolean; segundaVia?: boolean; linhasSeparacao?: number[] } = {}) {
  const cfg = await lerParametro<Config>('config')
  if (!cfg) return
  const pdv = (await dbLocal.dispositivos.get(v.dispositivo_id))?.nome ?? `PDV ${v.dispositivo_id}`
  const corpo: Venda = v
  const recibo = o.recibo ?? true
  const separacao = o.separacao ?? cfg.recibo.imprimir_separacao
  if (recibo) await enfileirar(v.id, 'recibo', await bytesRecibo(corpo, cfg, pdv, { segundaVia: o.segundaVia }), v.sincronizada === 1)
  if (separacao) await enfileirar(v.id, 'separacao', await bytesSeparacao(corpo, pdv, cfg, { linhas: o.linhasSeparacao }), v.sincronizada === 1)
}

/** Ao salvar um ticket (antes de cobrar): só a separação dos itens novos, sem recibo.
 *  Vai para a mesma fila de impressão da venda, então funciona no app Android e no Chrome. */
export async function imprimirSeparacaoTicket(t: { id: string; nome: string; cliente_nome: string | null; acrescimo: boolean },
  itens: ItemCarrinho[]) {
  const cfg = await lerParametro<Config>('config')
  if (!cfg || !cfg.recibo.imprimir_separacao || !itens.length) return
  const disp = await lerParametro<number>('dispositivo_id')
  const pdv = (disp != null ? (await dbLocal.dispositivos.get(disp))?.nome : null) ?? `PDV ${disp ?? ''}`.trim()
  await enfileirar(t.id, 'separacao', await papelSeparacaoTicket(t, itens, pdv, cfg).bytes(), false)
}
