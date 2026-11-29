export const brl = (v: number) =>
  v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

/** Quantidade: kg com 3 casas, unidade sem casas quando inteira */
export const qtd = (v: number, porPeso: boolean) =>
  porPeso
    ? v.toLocaleString('pt-BR', { minimumFractionDigits: 3, maximumFractionDigits: 3 })
    : v.toLocaleString('pt-BR', { maximumFractionDigits: 3 })

export const semAcento = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export const arred2 = (v: number) => Math.round(v * 100) / 100

/** "1,250" ou "1.250" → 1.25 */
export function lerNumero(s: string): number | null {
  const t = s.trim().replace(/\s/g, '').replace(',', '.')
  if (!t) return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

export async function sha256(texto: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export const novoId = () => crypto.randomUUID()

export const dataHora = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' })

export const numeroVenda = (dispositivo: number, local: number) => `${dispositivo}-${String(local).padStart(4, '0')}`
