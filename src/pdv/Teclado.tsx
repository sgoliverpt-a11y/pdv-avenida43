// Teclado numérico na tela, no jeito do Loyverse: não abre o teclado do Android
// e deixa a tela livre. Serve para peso/quantidade (com vírgula) e para valores em R$
// (12 = R$ 12,00; centavos depois da vírgula).
import { useEffect, useRef } from 'react'
import type { Tecla } from '../lib/teclado'

const TECLAS: Tecla[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'apagar']

export function Teclado({ onTecla, virgula = true, onOk }: {
  onTecla: (t: Tecla) => void
  virgula?: boolean
  onOk?: () => void
}) {
  // Também aceita o teclado físico (útil no PC)
  const ref = useRef({ onTecla, virgula, onOk })
  useEffect(() => { ref.current = { onTecla, virgula, onOk } })
  useEffect(() => {
    function tecla(e: KeyboardEvent) {
      const alvo = e.target as HTMLElement
      if (alvo.closest('input, textarea, select')) return
      const { onTecla, virgula, onOk } = ref.current
      if (/^[0-9]$/.test(e.key)) onTecla(e.key as Tecla)
      else if ((e.key === ',' || e.key === '.') && virgula) onTecla(',')
      else if (e.key === 'Backspace') onTecla('apagar')
      else if (e.key === 'Enter' && onOk) onOk()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [])

  return (
    <div className="numpad" role="group" aria-label="Teclado numérico">
      {TECLAS.map((t) => t === ',' && !virgula
        ? <span key={t} />
        : <button key={t} type="button" className={t === 'apagar' ? 'apagar' : undefined}
            aria-label={t === 'apagar' ? 'Apagar' : t === ',' ? 'Vírgula' : t}
            onClick={() => onTecla(t)}>{t === 'apagar' ? '⌫' : t}</button>)}
    </div>
  )
}

/** Mostrador de um campo (no lugar do <input>). Tocar nele escolhe o campo. */
export function Mostrador({ rotulo, texto, vazio, ativo, onClick }: {
  rotulo: string
  texto: string
  vazio: boolean
  ativo: boolean
  onClick?: () => void
}) {
  return (
    <button type="button" className={'mostrador' + (ativo ? ' ativo' : '')} onClick={onClick}>
      <small>{rotulo}</small>
      <span className={vazio ? 'vazio' : undefined}>{texto}</span>
    </button>
  )
}
