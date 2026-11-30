// "Papel" da térmica: monta o recibo como imagem, do jeito que o Loyverse faz.
// A letra sai do celular (fonte do sistema, em negrito), não da fonte interna da impressora,
// então fica grossa, legível e com acentos. A imagem final vai em faixas pelo GS v 0.
import { Esc } from './escpos'

export const LARGURA = 384 // pontos da Kapbom 58 mm
const MARGEM = 4
const UTIL = LARGURA - MARGEM * 2
const FONTE = 'Roboto, "Noto Sans", "Helvetica Neue", Arial, sans-serif'

export type Alinhar = 'esq' | 'centro' | 'dir'
export interface Estilo { tam?: number; negrito?: boolean; alinhar?: Alinhar; italico?: boolean }

export class Papel {
  private c = document.createElement('canvas')
  private ctx: CanvasRenderingContext2D
  private y = 0

  constructor(alturaMax = 6000) {
    this.c.width = LARGURA
    this.c.height = alturaMax
    this.ctx = this.c.getContext('2d', { willReadFrequently: true })!
    this.ctx.fillStyle = '#fff'
    this.ctx.fillRect(0, 0, LARGURA, alturaMax)
    this.ctx.fillStyle = '#000'
    this.ctx.textBaseline = 'top'
  }

  private fonte(e: Estilo) {
    this.ctx.font = `${e.italico ? 'italic ' : ''}${e.negrito === false ? 500 : 700} ${e.tam ?? 22}px ${FONTE}`
  }

  private quebrar(s: string, largura: number): string[] {
    const linhas: string[] = []
    let atual = ''
    for (const p of s.split(/\s+/).filter(Boolean)) {
      const tentativa = atual ? atual + ' ' + p : p
      if (this.ctx.measureText(tentativa).width <= largura || !atual) atual = tentativa
      else { linhas.push(atual); atual = p }
    }
    if (atual) linhas.push(atual)
    return linhas.length ? linhas : ['']
  }

  private alturaLinha(e: Estilo) { return Math.round((e.tam ?? 22) * 1.3) }

  /** Texto com quebra de linha automática */
  texto(s: string, e: Estilo = {}) {
    this.fonte(e)
    const al = e.alinhar ?? 'esq'
    for (const l of this.quebrar(s, UTIL)) {
      const w = this.ctx.measureText(l).width
      const x = al === 'centro' ? (LARGURA - w) / 2 : al === 'dir' ? LARGURA - MARGEM - w : MARGEM
      this.ctx.fillText(l, x, this.y)
      this.y += this.alturaLinha(e)
    }
    return this
  }

  /** Texto à esquerda e valor à direita na mesma linha (o da esquerda quebra se precisar) */
  par(esq: string, dir: string, e: Estilo = {}) {
    this.fonte(e)
    const wd = this.ctx.measureText(dir).width
    const linhas = this.quebrar(esq, UTIL - wd - 12)
    this.ctx.fillText(dir, LARGURA - MARGEM - wd, this.y)
    for (const l of linhas) { this.ctx.fillText(l, MARGEM, this.y); this.y += this.alturaLinha(e) }
    return this
  }

  /** Linha pontilhada, como a do Loyverse */
  tracejado() {
    this.y += 6
    for (let x = MARGEM; x < LARGURA - MARGEM; x += 6) this.ctx.fillRect(x, this.y, 3, 2)
    this.y += 10
    return this
  }

  espaco(px = 10) { this.y += px; return this }

  /** Imagem já em 1 bit (logo), centralizada pela própria conversão */
  bits(b: { bits: Uint8Array; larguraBytes: number; altura: number }) {
    const img = this.ctx.createImageData(b.larguraBytes * 8, b.altura)
    for (let yy = 0; yy < b.altura; yy++) for (let x = 0; x < b.larguraBytes * 8; x++) {
      const preto = b.bits[yy * b.larguraBytes + (x >> 3)] & (0x80 >> (x & 7))
      const v = preto ? 0 : 255, i = (yy * b.larguraBytes * 8 + x) * 4
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255
    }
    this.ctx.putImageData(img, 0, this.y)
    this.y += b.altura + 6
    return this
  }

  /** Converte o papel em 1 bit (corte simples, um pouco generoso para a letra sair grossa) */
  paraBits() {
    const h = Math.max(1, Math.ceil(this.y))
    const d = this.ctx.getImageData(0, 0, LARGURA, h).data
    const lb = LARGURA / 8
    const bits = new Uint8Array(lb * h)
    for (let yy = 0; yy < h; yy++) for (let x = 0; x < LARGURA; x++) {
      const i = (yy * LARGURA + x) * 4
      if (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2] < 170) bits[yy * lb + (x >> 3)] |= 0x80 >> (x & 7)
    }
    return { bits, larguraBytes: lb, altura: h }
  }

  /** Bytes ESC/POS prontos: imagem, avanço e corte */
  bytes() {
    const b = this.paraBits()
    return new Esc().imagem(b.bits, b.larguraBytes, b.altura).avanca(4).corte().bytes()
  }

  /** Para a prévia na tela (PNG) */
  png() {
    const h = Math.max(1, Math.ceil(this.y))
    const out = document.createElement('canvas'); out.width = LARGURA; out.height = h
    out.getContext('2d')!.drawImage(this.c, 0, 0)
    return out.toDataURL('image/png')
  }
}
