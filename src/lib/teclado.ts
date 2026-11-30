// Regras de digitação do teclado numérico do PDV (Teclado.tsx)
import { brl, lerNumero } from './util'

export type Tecla = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | ',' | 'apagar'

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

/** Valor em R$: 12 vale R$ 12,00; os centavos só entram depois da vírgula (12,5 = R$ 12,50). */
export function teclarValor(atual: string, t: Tecla, substituir: boolean): string {
  return teclarQuantidade(atual, t, substituir, 2)
}

/** Texto do mostrador de valor: inteiro aparece como R$ 12,00; com vírgula, mostra o que foi digitado (R$ 12,5). */
export function mostrarValor(s: string, padrao = 0): string {
  if (s.includes(',')) return 'R$ ' + s
  return brl(lerNumero(s) ?? padrao)
}

/** Valor já existente (do cadastro, do saldo) no formato do teclado: 4.5 → "4,50" */
export const valorTeclado = (v: number) => v.toFixed(2).replace('.', ',')
