// Ponte com o APK (android/.../ImpressoraPlugin.java). Só existe quando o PDV roda dentro do APK;
// no Chrome continua valendo a Web Bluetooth de impressora.ts.
// No APK a impressora fica lembrada pelo endereço (MAC) e o app reconecta sozinho, sem toque.
import { Capacitor, registerPlugin } from '@capacitor/core'

export type AparelhoBluetooth = {
  endereco: string
  nome: string
  tipo: 'classico' | 'ble' | 'duplo' | 'desconhecido'
  pareado: boolean
}

type Meio = { meio: 'classico' | 'ble' }

interface ImpressoraPlugin {
  estado(): Promise<{ temBluetooth: boolean; ligado: boolean; permissao: boolean }>
  listar(): Promise<{ aparelhos: AparelhoBluetooth[] }>
  buscar(o: { segundos?: number }): Promise<{ aparelhos: AparelhoBluetooth[] }>
  conectar(o: { endereco: string }): Promise<Meio>
  enviar(o: { endereco: string; dados: string; seguro: boolean }): Promise<Meio>
  soltar(o: { endereco?: string }): Promise<void>
}

export const nativa = registerPlugin<ImpressoraPlugin>('Impressora')

/** true quando o PDV está aberto dentro do APK (com a ponte das impressoras) */
export const noApk = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('Impressora')

export function paraBase64(b: Uint8Array) {
  let s = ''
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
  return btoa(s)
}

/** Ordena para as impressoras aparecerem primeiro na lista */
export function ordenarAparelhos(lista: AparelhoBluetooth[]) {
  const pareceImpressora = (a: AparelhoBluetooth) => /print|impress|pos|mtp|ka-|kp|58|80|rpp|pt-|bt/i.test(a.nome)
  return [...lista].sort((a, b) => Number(pareceImpressora(b)) - Number(pareceImpressora(a)) || a.nome.localeCompare(b.nome))
}

export const NOME_MEIO: Record<Meio['meio'], string> = { classico: 'Bluetooth clássico', ble: 'Bluetooth BLE' }
