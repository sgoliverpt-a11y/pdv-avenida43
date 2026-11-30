// Monta os bytes do RECIBO do cliente e da SEPARAÇÃO (comanda), no layout do Loyverse que a loja usa.
import { imagemParaBits } from './escpos'
import { Papel } from './termica'
import type { Config, Venda } from './tipos'
import { numeroVenda } from './util'

export const reais = (v: number) => 'R$' + v.toFixed(2).replace('.', ',')
const quant = (v: number, peso: boolean) => (peso ? v.toFixed(3) : String(+v.toFixed(3))).replace('.', ',')
export const data = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
export const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

// Logo do topo do recibo: o enviado no back office (Configurações) ou o padrão da loja
const logoCache = new Map<string, Awaited<ReturnType<typeof imagemParaBits>>>()
export async function logo(cfg?: Config | null) {
  const fonte = cfg?.logo_recibo?.imagem || '/logo-recibo.png'
  if (!logoCache.has(fonte)) {
    try { logoCache.set(fonte, await imagemParaBits(fonte, 200)) } catch (e) {
      console.warn('Logo do recibo não carregou', e)
      if (fonte !== '/logo-recibo.png') return logo(null)
      return null
    }
  }
  return logoCache.get(fonte)!
}

export async function bytesRecibo(v: Venda, cfg: Config, nomePdv: string, opts: { segundaVia?: boolean } = {}) {
  return (await papelRecibo(v, cfg, nomePdv, opts)).bytes()
}

/** Recibo do cliente, no layout do Loyverse (letra do celular, em negrito) */
export async function papelRecibo(v: Venda, cfg: Config, nomePdv: string, opts: { segundaVia?: boolean } = {}) {
  const p = new Papel()
  const num = numeroVenda(v.dispositivo_id, v.numero_local)
  const l = await logo(cfg)
  if (l) p.bits(l)
  p.texto(cfg.loja.nome, { alinhar: 'centro', tam: 24 })
  if (cfg.loja.subtitulo) p.texto(cfg.loja.subtitulo, { alinhar: 'centro', negrito: false })
  if (opts.segundaVia) p.espaco(6).texto('*** 2ª VIA ***', { alinhar: 'centro' })
  if (v.tipo === 'reembolso') p.espaco(6).texto('*** DEVOLUÇÃO ***', { alinhar: 'centro' })
  p.espaco(14)
    .texto(`Pedido: ${num}`, { negrito: false })
  if (v.cliente_nome) p.texto(`Cliente: ${v.cliente_nome}`, { negrito: false })
  p.texto(`Funcionário: ${v.funcionario_nome || '-'}`, { negrito: false })
    .texto(`PDV: ${nomePdv}`, { negrito: false })
    .tracejado().texto(cfg.loja.retirada || 'Retirar na Loja', { negrito: false }).tracejado()
  for (const it of v.itens) {
    const peso = it.vendido_por === 'peso'
    p.par(it.descricao, reais(it.total), { negrito: false })
    p.texto(`${quant(it.quantidade, peso)} x ${reais(it.preco_unitario)}`, { negrito: false }).espaco(10)
  }
  p.tracejado()
  if (v.desconto > 0) p.par('Subtotal', reais(v.subtotal), { negrito: false }).par('Desconto', '-' + reais(v.desconto), { negrito: false })
  p.espaco(4).par('Total', reais(v.total), { tam: 30 }).espaco(6)
  for (const pg of v.pagamentos) {
    p.par(pg.forma_nome, reais(pg.valor), { negrito: false })
    if (pg.troco > 0) p.par('Troco', reais(pg.troco), { negrito: false })
  }
  p.tracejado()
  const rodape = [cfg.recibo.rodape, `Você sabia que pode fazer seu pedido com antecedência pelo nosso WhatsApp? ${cfg.loja.whatsapp}`]
    .filter(Boolean).join(' ')
  p.texto(rodape, { alinhar: 'centro', negrito: false }).espaco(8)
    .par(`${data(v.criada_em)} ${hora(v.criada_em)}`, '#' + num, { tam: 18, negrito: false })
  return p
}

export async function bytesSeparacao(v: Venda, nomePdv: string, cfg: Config) {
  return papelSeparacao(v, nomePdv, cfg).bytes()
}

/** Separação (comanda) como a do Loyverse: número grande, itens grandes em negrito, sem preço */
export function papelSeparacao(v: Venda, nomePdv: string, cfg: Config) {
  const p = new Papel()
  const num = numeroVenda(v.dispositivo_id, v.numero_local)
  p.texto('#' + num, { alinhar: 'centro', tam: 50 })
  p.texto(v.cliente_nome || 'Balcão', { alinhar: 'centro', tam: 40 })
  p.espaco(4).texto(`${data(v.criada_em)} ${hora(v.criada_em)}`, { negrito: false, tam: 24 })
    .texto(`${cfg.loja.nome}, ${nomePdv}`, { negrito: false, tam: 24 })
    .tracejado().texto(cfg.loja.retirada || 'Retirar na Loja', { alinhar: 'centro', tam: 32 }).tracejado()
  for (const it of v.itens) {
    const peso = it.vendido_por === 'peso'
    p.texto(`${quant(it.quantidade, peso)} x ${it.descricao}`, { tam: 38 }).espaco(14)
  }
  p.tracejado()
  return p
}
