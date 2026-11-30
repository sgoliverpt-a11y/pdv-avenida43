// Regras de digitação do teclado numérico do PDV (Teclado.tsx)
import { lerNumero } from './util'

export type Tecla = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | ',' | 'apagar'

const virgula2 = (v: number) => v.toFixed(2).replace('.', ',')

/** Quantidade ou peso: digita com vírgula, até `casas` casas decimais.
 *  `substituir` = primeira tecla depois de escolher o campo apaga o que havia. */
export function teclarQuantidade(atual: string, t: Tecla, substituir: boolean, casas = 3): string {
  const s = substituir ? '' : atual
  if (t === 'apagar') return s.slice(0, -1)
  if (t === ',') return s.includes(',') ? s : (s || '0') + ','
  const [inteiro, dec] = s.split(',')
  if (dec !== undefined) return dec.length >= casas ? s : s + t
  if (inteiro.length >= 5) return s
  return s === '0' ? t : s + t
}

/** Valor em R$: cada dígito entra pela direita, como na maquininha. */
export function teclarValor(atual: string, t: Tecla, substituir: boolean): string {
  let c = substituir ? 0 : Math.round((lerNumero(atual) ?? 0) * 100)
  if (t === 'apagar') c = Math.floor(c / 10)
  else if (t === ',') return atual
  else if (c < 10_000_000) c = c * 10 + Number(t)
  return c ? virgula2(c / 100) : ''
}
