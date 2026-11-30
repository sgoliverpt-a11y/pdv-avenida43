// Monta os bytes do RECIBO do cliente e da SEPARAÇÃO (comanda), no layout do Loyverse que a loja usa.
import { Esc, imagemParaBits } from './escpos'
import type { Config, Venda } from './tipos'
import { numeroVenda } from './util'

export const reais = (v: number) => 'R$' + v.toFixed(2).replace('.', ',')
const quant = (v: number, peso: boolean) => (peso ? v.toFixed(3) : String(+v.toFixed(3))).replace('.', ',')
export const data = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' })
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
  const e = new Esc()
  const num = numeroVenda(v.dispositivo_id, v.numero_local)
  const nomePedido = v.cliente_nome || 'Balcao'
  e.centro()
  const l = await logo(cfg)
  if (l) e.imagem(l.bits, l.larguraBytes, l.altura).ln()
  e.negrito(true).ln(cfg.loja.nome).negrito(false)
  if (cfg.loja.subtitulo) e.quebra(cfg.loja.subtitulo)
  if (opts.segundaVia) e.ln().negrito(true).ln('*** 2a VIA ***').negrito(false)
  if (v.tipo === 'reembolso') e.ln().negrito(true).ln('*** DEVOLUCAO ***').negrito(false)
  e.ln().esq()
    .ln(`Pedido: ${nomePedido} - ${data(v.criada_em)}`)
    .ln(`Cliente: ${v.cliente_nome || '-'}`)
    .ln(`Funcionario: ${v.funcionario_nome || '-'}`)
    .ln(`PDV: ${nomePdv}`)
    .linha().ln(cfg.loja.retirada || 'Retirar na Loja').linha()
  for (const it of v.itens) {
    const peso = it.vendido_por === 'peso'
    e.par(it.descricao, reais(it.total))
    e.ln(`  ${quant(it.quantidade, peso)}${peso ? ' kg' : ''} x ${reais(it.preco_unitario)}`)
  }
  e.linha()
  if (v.desconto > 0) e.par('Subtotal', reais(v.subtotal)).par('Desconto', '-' + reais(v.desconto))
  e.negrito(true).tam(1, 2).par('Total', reais(v.total)).tam(1, 1).negrito(false)
  for (const p of v.pagamentos) {
    e.par(p.forma_nome, reais(p.valor))
    if (p.troco > 0) e.par('Troco', reais(p.troco))
  }
  e.linha().centro()
  if (cfg.recibo.rodape) e.quebra(cfg.recibo.rodape)
  e.ln('Voce sabia que pode fazer seu').ln('pedido com antecedencia pelo')
    .ln(`nosso WhatsApp? ${cfg.loja.whatsapp}`).ln().esq()
    .par(`${data(v.criada_em)} ${hora(v.criada_em)}`, '#' + num)
    .avanca(4).corte()
  return e.bytes()
}

export function bytesSeparacao(v: Venda, nomePdv: string, cfg: Config) {
  const e = new Esc()
  const num = numeroVenda(v.dispositivo_id, v.numero_local)
  e.centro().negrito(true).tam(2, 2).ln('#' + num)
    .tam(1, 2).quebra(v.cliente_nome || 'Balcao', 32)
    .ln(data(v.criada_em)).tam(1, 1).negrito(false)
    .esq().ln(`${data(v.criada_em)} ${hora(v.criada_em)}`).ln(`${cfg.loja.nome}, ${nomePdv}`).linha()
    .centro().negrito(true).ln(cfg.loja.retirada || 'Retirar na Loja').negrito(false).esq().linha()
    .tam(1, 2)
  for (const it of v.itens) {
    const peso = it.vendido_por === 'peso'
    e.quebra(`${quant(it.quantidade, peso)}${peso ? 'kg' : ''} x ${it.descricao}`)
  }
  e.tam(1, 1).linha().avanca(4).corte()
  return e.bytes()
}
