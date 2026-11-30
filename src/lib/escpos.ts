// Comandos ESC/POS para a Kapbom 58 mm (32 colunas, fonte A).
// A impressora não aceita os códigos de acento: todo texto sai sem acentos.

export const COLUNAS = 32
const FAIXA = 48 // linhas por faixa de imagem

export const tirarAcentos = (s: string) =>
  [...s.normalize('NFD').replace(/[̀-ͯ]/g, '')]
    .map((c) => (c.charCodeAt(0) < 0x80 ? c : '?'))
    .join('')

export class Esc {
  b: number[] = []
  constructor() { this.raw(0x1b, 0x40) } // inicializa
  raw(...x: number[]) { this.b.push(...x); return this }
  txt(s: string) { for (const c of tirarAcentos(s)) this.b.push(c.charCodeAt(0)); return this }
  ln(s = '') { return this.txt(s).raw(0x0a) }
  centro() { return this.raw(0x1b, 0x61, 1) }
  esq() { return this.raw(0x1b, 0x61, 0) }
  negrito(on: boolean) { return this.raw(0x1b, 0x45, on ? 1 : 0) }
  /** largura e altura de 1 a 8 */
  tam(l: number, a: number) { return this.raw(0x1d, 0x21, ((l - 1) << 4) | (a - 1)) }
  linha(ch = '-', cols = COLUNAS) { return this.ln(ch.repeat(cols)) }
  /** texto à esquerda e valor à direita na mesma linha; quebra se não couber */
  par(e: string, d: string, cols = COLUNAS) {
    e = tirarAcentos(e); d = tirarAcentos(d)
    if (e.length + d.length + 1 > cols) return this.ln(e).ln(' '.repeat(Math.max(0, cols - d.length)) + d)
    return this.ln(e + ' '.repeat(cols - e.length - d.length) + d)
  }
  /** quebra texto longo em várias linhas */
  quebra(s: string, cols = COLUNAS) {
    const palavras = tirarAcentos(s).split(/\s+/)
    let atual = ''
    for (const p of palavras) {
      if ((atual + ' ' + p).trim().length > cols) { this.ln(atual); atual = p } else atual = (atual + ' ' + p).trim()
    }
    if (atual) this.ln(atual)
    return this
  }
  avanca(n = 3) { return this.raw(0x1b, 0x64, n) }
  corte() { return this.raw(0x1d, 0x56, 0x42, 0x00) }
  /** imagem 1 bit (GS v 0). bits: 1 = preto, linha a linha, largura em bytes */
  // Vai em faixas: as Kapbom (Bluetooth) perdem a imagem inteira quando ela chega num bloco só.
  // Linhas em branco não são enviadas como imagem: viram um avanço de papel (ESC J), que é bem menor.
  imagem(bits: Uint8Array, larguraBytes: number, altura: number) {
    const branca = (y: number) => {
      for (let i = y * larguraBytes, f = i + larguraBytes; i < f; i++) if (bits[i]) return false
      return true
    }
    let y = 0
    while (y < altura) {
      if (branca(y)) {
        let n = 0
        while (y < altura && branca(y)) { y++; n++ }
        while (n > 0) { const p = Math.min(255, n); this.raw(0x1b, 0x4a, p); n -= p }
        continue
      }
      let h = 0
      while (y + h < altura && h < FAIXA && !branca(y + h)) h++
      this.raw(0x1d, 0x76, 0x30, 0x00, larguraBytes & 0xff, larguraBytes >> 8, h & 0xff, h >> 8)
      for (const x of bits.subarray(y * larguraBytes, (y + h) * larguraBytes)) this.b.push(x)
      y += h
    }
    return this
  }
  bytes() { return new Uint8Array(this.b) }
}

/** Converte uma imagem em bitmap 1 bit com pontilhado (Floyd–Steinberg), centralizada em 384 px */
export async function imagemParaBits(url: string, larguraAlvo = 220): Promise<{ bits: Uint8Array; larguraBytes: number; altura: number }> {
  const img = new Image()
  img.src = url
  await img.decode()
  const largura = 384
  const esc = larguraAlvo / img.width
  const w = Math.round(img.width * esc)
  const h = Math.round(img.height * esc)
  const c = document.createElement('canvas')
  c.width = largura; c.height = h
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, largura, h)
  ctx.drawImage(img, Math.round((largura - w) / 2), 0, w, h)
  const d = ctx.getImageData(0, 0, largura, h).data
  const g = new Float32Array(largura * h)
  for (let i = 0; i < largura * h; i++) {
    const a = d[i * 4 + 3] / 255
    g[i] = (0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]) * a + 255 * (1 - a)
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < largura; x++) {
    const i = y * largura + x, o = g[i], n = o < 128 ? 0 : 255, er = o - n
    g[i] = n
    if (x + 1 < largura) g[i + 1] += (er * 7) / 16
    if (y + 1 < h) {
      if (x > 0) g[i + largura - 1] += (er * 3) / 16
      g[i + largura] += (er * 5) / 16
      if (x + 1 < largura) g[i + largura + 1] += er / 16
    }
  }
  const lb = largura / 8
  const bits = new Uint8Array(lb * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < largura; x++) if (g[y * largura + x] < 128) bits[y * lb + (x >> 3)] |= 0x80 >> (x & 7)
  return { bits, larguraBytes: lb, altura: h }
}
