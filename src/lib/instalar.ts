// Instalar o PDV como app no celular (PWA).
// O Chrome avisa uma vez (beforeinstallprompt) que dá para instalar; guardamos o aviso
// para mostrar o botão no menu. No iPhone não existe esse aviso: mostramos o passo a passo.
interface AvisoInstalar extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

let aviso: AvisoInstalar | null = null
const ouvintes = new Set<() => void>()
const avisar = () => ouvintes.forEach((f) => f())

window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); aviso = e as AvisoInstalar; avisar() })
window.addEventListener('appinstalled', () => { aviso = null; avisar() })

export const aoMudarInstalar = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f) } }
export const jaInstalado = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
export const ehIphone = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
export const podeInstalar = () => !!aviso

/** Abre a janela de instalação do Chrome. Retorna false se não houver aviso disponível. */
export async function instalar(): Promise<boolean> {
  if (!aviso) return false
  await aviso.prompt()
  const { outcome } = await aviso.userChoice
  if (outcome === 'accepted') aviso = null
  avisar()
  return true
}
