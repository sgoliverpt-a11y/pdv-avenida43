// Conexão Bluetooth (BLE) com as Kapbom 58 mm, validada no teste de 27/11/2026:
// serviço 49535343-fe7d-..., característica 49535343-8841-....
// Os recibos são imagem (~20 a 50 KB). Para sair rápido, os pacotes vão sem esperar confirmação
// e só um a cada CONFIRMA espera, para a impressora não transbordar. O modo seguro volta ao envio antigo.

export const SERVICO = '49535343-fe7d-4ae5-8fa9-9fafd205e455'
export const CARACTERISTICA = '49535343-8841-43f4-a8d4-ecbe34729bb3'
const PACOTE = 180
const PACOTE_SEGURO = 100
const CONFIRMA = 8

export const modoSeguro = () => { try { return localStorage.getItem('impressao_segura') === '1' } catch { return false } }
export const definirModoSeguro = (v: boolean) => { try { localStorage.setItem('impressao_segura', v ? '1' : '0') } catch { /* sem armazenamento */ } }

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
  avisarConexao()
  await conectar(f)
  return d.name || 'Impressora'
}

/** Recupera a impressora já autorizada sem abrir a lista (Chrome com getDevices).
 *  No Android o Chrome costuma esquecer a autorização quando o app é fechado: aí precisa de reconectar(). */
async function recuperar(f: Funcao): Promise<BluetoothDevice | null> {
  const atual = aparelhos.get(f)
  if (atual) return atual
  const salva = impressoraSalva(f)
  if (!salva || !navigator.bluetooth?.getDevices) return null
  let lista: BluetoothDevice[] = []
  try { lista = await navigator.bluetooth.getDevices() } catch { return null }
  const d = lista.find((x) => x.id === salva.id) ?? lista.find((x) => !!x.name && x.name === salva.nome) ?? null
  if (d) aparelhos.set(f, d)
  return d
}

const ouvintes = new Set<() => void>()
export const aoMudarConexao = (fn: () => void) => { ouvintes.add(fn); return () => { ouvintes.delete(fn) } }
const avisarConexao = () => ouvintes.forEach((fn) => fn())

/** Impressoras escolhidas neste celular que o Chrome esqueceu desde que o app abriu */
export async function impressorasParaReconectar(): Promise<Funcao[]> {
  if (!bluetoothDisponivel()) return []
  const faltam: Funcao[] = []
  for (const f of ['recibo', 'separacao'] as Funcao[]) if (impressoraSalva(f) && !(await recuperar(f))) faltam.push(f)
  return faltam
}

/** Abre a lista do Bluetooth só com a impressora já escolhida (um toque para confirmar). Precisa de um toque do usuário. */
export async function reconectar(f: Funcao) {
  const salva = impressoraSalva(f)
  if (!salva) throw new Error('Impressora de ' + f + ' não configurada neste celular')
  const d = await navigator.bluetooth.requestDevice({ filters: [{ name: salva.nome }], optionalServices: [SERVICO] })
  aparelhos.set(f, d)
  canais.delete(f)
  try { localStorage.setItem(chaveId(f), JSON.stringify({ id: d.id, nome: d.name || salva.nome })) } catch { /* sem armazenamento */ }
  avisarConexao()
  return d
}

/** Impressora pronta para uso sem toque (a fila só imprime nestas) */
export async function temImpressora(f: Funcao) {
  if (!bluetoothDisponivel() || !impressoraSalva(f)) return false
  if (await recuperar(f)) return true
  avisarConexao() // escolhida mas esquecida pelo Chrome: mostra o aviso no topo do PDV
  return false
}

async function conectar(f: Funcao): Promise<BluetoothRemoteGATTCharacteristic> {
  const c = canais.get(f)
  if (c && c.service.device.gatt?.connected) return c
  let d = await recuperar(f)
  if (!d && impressoraSalva(f)) {
    // dentro de um toque dá para pedir de novo na hora; fora dele, o aviso no topo do PDV pede
    if (navigator.userActivation?.isActive) d = await reconectar(f)
    else { avisarConexao(); throw new Error('Toque em "Conectar impressora" no topo do PDV') }
  }
  if (!d?.gatt) throw new Error('Impressora de ' + f + ' não configurada neste celular')
  const servidor = await d.gatt.connect()
  const servico = await servidor.getPrimaryService(SERVICO)
  const car = await servico.getCharacteristic(CARACTERISTICA)
  canais.set(f, car)
  d.addEventListener('gattserverdisconnected', () => canais.delete(f), { once: true })
  return car
}

/** Conecta já (chamar logo no toque, antes de outras esperas) */
export async function prepararImpressora(f: Funcao) { await conectar(f) }

/** Desconecta para liberar a impressora para os outros celulares */
export function desconectar(f: Funcao) {
  const d = aparelhos.get(f)
  canais.delete(f)
  if (d?.gatt?.connected) d.gatt.disconnect()
}

export async function enviar(f: Funcao, bytes: Uint8Array) {
  const car = await conectar(f)
  const seguro = modoSeguro() || !car.properties.writeWithoutResponse
  let tam = seguro ? PACOTE_SEGURO : PACOTE
  let semConfirmar = !seguro
  for (let i = 0, n = 0; i < bytes.length; n++) {
    const parte = bytes.slice(i, i + tam)
    try {
      if (semConfirmar && n % CONFIRMA !== CONFIRMA - 1) await car.writeValueWithoutResponse(parte)
      else await car.writeValueWithResponse(parte)
      i += parte.length
    } catch (e) {
      // pacote grande demais para esta conexão: tenta menor, e por fim o envio antigo com confirmação
      if (tam > PACOTE_SEGURO) { tam = PACOTE_SEGURO; continue }
      if (semConfirmar) { semConfirmar = false; continue }
      if (tam > 20) { tam = 20; continue }
      throw e
    }
  }
}
