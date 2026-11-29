// Conexão Bluetooth (BLE) com as Kapbom 58 mm, validada no teste de 27/11/2026:
// serviço 49535343-fe7d-..., característica 49535343-8841-..., escrita COM confirmação, pacotes de 100 bytes.

export const SERVICO = '49535343-fe7d-4ae5-8fa9-9fafd205e455'
export const CARACTERISTICA = '49535343-8841-43f4-a8d4-ecbe34729bb3'
const PACOTE = 100

export type Funcao = 'recibo' | 'separacao'

const aparelhos = new Map<Funcao, BluetoothDevice>()
const canais = new Map<Funcao, BluetoothRemoteGATTCharacteristic>()

const chaveId = (f: Funcao) => `impressora_${f}`
export const bluetoothDisponivel = () => typeof navigator !== 'undefined' && !!navigator.bluetooth

export function impressoraSalva(f: Funcao): { id: string; nome: string } | null {
  try { return JSON.parse(localStorage.getItem(chaveId(f)) || 'null') } catch { return null }
}

/** Abre a lista do Bluetooth para escolher a impressora. Precisa ser chamado num toque do usuário. */
export async function escolherImpressora(f: Funcao) {
  const d = await navigator.bluetooth.requestDevice({
    acceptAllDevices: true,
    optionalServices: [SERVICO],
  })
  aparelhos.set(f, d)
  canais.delete(f)
  try { localStorage.setItem(chaveId(f), JSON.stringify({ id: d.id, nome: d.name || 'Impressora' })) } catch { /* sem armazenamento */ }
  await conectar(f)
  return d.name || 'Impressora'
}

/** Recupera a impressora já autorizada sem abrir a lista (Chrome com getDevices) */
async function recuperar(f: Funcao): Promise<BluetoothDevice | null> {
  const atual = aparelhos.get(f)
  if (atual) return atual
  const salva = impressoraSalva(f)
  if (!salva || !navigator.bluetooth?.getDevices) return null
  const lista = await navigator.bluetooth.getDevices()
  const d = lista.find((x) => x.id === salva.id) ?? null
  if (d) aparelhos.set(f, d)
  return d
}

export async function temImpressora(f: Funcao) {
  return bluetoothDisponivel() && !!(await recuperar(f))
}

async function conectar(f: Funcao): Promise<BluetoothRemoteGATTCharacteristic> {
  const c = canais.get(f)
  if (c && c.service.device.gatt?.connected) return c
  const d = await recuperar(f)
  if (!d?.gatt) throw new Error('Impressora de ' + f + ' não configurada neste celular')
  const servidor = await d.gatt.connect()
  const servico = await servidor.getPrimaryService(SERVICO)
  const car = await servico.getCharacteristic(CARACTERISTICA)
  canais.set(f, car)
  d.addEventListener('gattserverdisconnected', () => canais.delete(f), { once: true })
  return car
}

/** Desconecta para liberar a impressora para os outros celulares */
export function desconectar(f: Funcao) {
  const d = aparelhos.get(f)
  canais.delete(f)
  if (d?.gatt?.connected) d.gatt.disconnect()
}

export async function enviar(f: Funcao, bytes: Uint8Array) {
  const car = await conectar(f)
  let tam = PACOTE
  for (let i = 0; i < bytes.length; i += tam) {
    const parte = bytes.slice(i, i + tam)
    try {
      await car.writeValueWithResponse(parte)
    } catch (e) {
      if (tam > 20) { tam = 20; i -= 20; continue } // volta para pacotes menores
      throw e
    }
  }
}
