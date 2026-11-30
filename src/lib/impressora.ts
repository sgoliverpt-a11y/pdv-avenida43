// No APK, tudo passa pela ponte nativa (impressora-nativa.ts): impressora lembrada pelo endereço,
// reconexão sozinha e Bluetooth clássico. O resto deste arquivo é a Web Bluetooth do Chrome.
//
// Conexão Bluetooth (BLE) com as Kapbom 58 mm, validada no teste de 27/11/2026:
// serviço 49535343-fe7d-..., característica 49535343-8841-....
// Os recibos são imagem (~20 a 50 KB). Todo pacote espera a confirmação da impressora: sem isso,
// enquanto ela imprime o logo (lento, muito preto) o buffer enche e pacotes se perdem, e as linhas
// seguintes saem encavaladas (teste de 30/11/2026). Para compensar, os pacotes são maiores (180 bytes).
// O modo seguro volta aos pacotes de 100 bytes.

export const SERVICO = '49535343-fe7d-4ae5-8fa9-9fafd205e455'
export const CARACTERISTICA = '49535343-8841-43f4-a8d4-ecbe34729bb3'
const PACOTE = 180
const PACOTE_SEGURO = 100

import { nativa, noApk, paraBase64 } from './impressora-nativa'

export const modoSeguro = () => { try { return localStorage.getItem('impressao_segura') === '1' } catch { return false } }
export const definirModoSeguro = (v: boolean) => { try { localStorage.setItem('impressao_segura', v ? '1' : '0') } catch { /* sem armazenamento */ } }

export type Funcao = 'recibo' | 'separacao'

const aparelhos = new Map<Funcao, BluetoothDevice>()
const canais = new Map<Funcao, BluetoothRemoteGATTCharacteristic>()

// No APK a chave é outra: lá o id é o endereço (MAC) da impressora, no Chrome é um código do próprio Chrome
const chaveId = (f: Funcao) => (noApk() ? `impressora_apk_${f}` : `impressora_${f}`)
export const bluetoothDisponivel = () => noApk() || (typeof navigator !== 'undefined' && !!navigator.bluetooth)

/** Código curto para diferenciar impressoras com o mesmo nome Bluetooth */
export const codigoImpressora = (id: string) => id.replace(/[^A-Za-z0-9]/g, '').slice(-4).toUpperCase()

export function impressoraSalva(f: Funcao): { id: string; nome: string } | null {
  try { return JSON.parse(localStorage.getItem(chaveId(f)) || 'null') } catch { return null }
}

/** APK: guarda a impressora escolhida na lista do próprio PDV */
export function salvarImpressoraApk(f: Funcao, endereco: string, nome: string) {
  try { localStorage.setItem(chaveId(f), JSON.stringify({ id: endereco, nome })) } catch { /* sem armazenamento */ }
  avisarConexao()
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
  // pelo id; pelo nome só se nenhuma outra tiver o mesmo nome (as Kapbom podem vir todas como "KA-1445")
  const mesmoNome = lista.filter((x) => !!x.name && x.name === salva.nome)
  const d = lista.find((x) => x.id === salva.id) ?? (mesmoNome.length === 1 ? mesmoNome[0] : null)
  if (d) aparelhos.set(f, d)
  return d
}

const ouvintes = new Set<() => void>()
export const aoMudarConexao = (fn: () => void) => { ouvintes.add(fn); return () => { ouvintes.delete(fn) } }
const avisarConexao = () => ouvintes.forEach((fn) => fn())

/** Impressoras escolhidas neste celular que o Chrome esqueceu desde que o app abriu */
export async function impressorasParaReconectar(): Promise<Funcao[]> {
  if (!bluetoothDisponivel() || noApk()) return [] // no APK reconecta sozinho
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
  if (noApk()) return true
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
export async function prepararImpressora(f: Funcao): Promise<string | null> {
  if (noApk()) return (await nativa.conectar({ endereco: enderecoApk(f) })).meio
  await conectar(f)
  return null
}

function enderecoApk(f: Funcao) {
  const salva = impressoraSalva(f)
  if (!salva) throw new Error('Impressora de ' + f + ' não configurada neste celular')
  return salva.id
}

// Um envio por vez neste celular. Sem isso, a fila automática podia soltar a impressora
// (desconectar) no meio de um teste ou de outro recibo, principalmente quando Recibo e
// Separação são a mesma impressora, e aparecia "GATT Server is disconnected".
let vez: Promise<unknown> = Promise.resolve()
function naVez<T>(fn: () => Promise<T>): Promise<T> {
  const r = vez.then(fn, fn)
  vez = r.catch(() => undefined)
  return r
}

/** Desconecta para liberar a impressora para os outros celulares (depois dos envios em andamento) */
export function desconectar(f: Funcao) {
  return naVez(async () => {
    if (noApk()) { const s = impressoraSalva(f); if (s) await nativa.soltar({ endereco: s.id }); return }
    const d = aparelhos.get(f)
    canais.delete(f)
    if (d?.gatt?.connected) d.gatt.disconnect()
  })
}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))
const caiu = (e: unknown) => /disconnected|not connected|connection|GATT operation failed|NetworkError/i.test(String((e as Error)?.message ?? e))

/** Mensagem em português para mostrar na tela */
export function mensagemErro(e: unknown) {
  const m = String((e as Error)?.message ?? e)
  if (/[áéíóúãõç]|Toque|Impressora/.test(m)) return m // já é nossa
  if (caiu(e)) return 'A impressora desconectou. Veja se está ligada e perto do celular e tente de novo.'
  if (/NotFoundError|cancel/i.test(m)) return 'Nenhuma impressora escolhida.'
  return 'Não consegui imprimir. Veja se a impressora está ligada e tente de novo.'
}

export function enviar(f: Funcao, bytes: Uint8Array) {
  return naVez(async () => {
    if (noApk()) { await nativa.enviar({ endereco: enderecoApk(f), dados: paraBase64(bytes), seguro: modoSeguro() }); return }
    let car = await conectarComTentativas(f)
    let tam = modoSeguro() ? PACOTE_SEGURO : PACOTE
    let quedas = 0
    for (let i = 0; i < bytes.length;) {
      const parte = bytes.slice(i, i + tam)
      try {
        await car.writeValueWithResponse(parte)
        i += parte.length
      } catch (e) {
        if (caiu(e) || !car.service.device.gatt?.connected) {
          // a conexão caiu no meio: reconecta e continua do mesmo ponto
          if (++quedas > 3) throw e
          canais.delete(f)
          await espera(400 * quedas)
          car = await conectarComTentativas(f)
          continue
        }
        // pacote grande demais para esta conexão: tenta menor
        if (tam > PACOTE_SEGURO) { tam = PACOTE_SEGURO; continue }
        if (tam > 20) { tam = 20; continue }
        throw e
      }
    }
  })
}

async function conectarComTentativas(f: Funcao) {
  for (let t = 1; ; t++) {
    try { return await conectar(f) } catch (e) {
      if (t >= 3 || !caiu(e)) throw e
      canais.delete(f)
      await espera(500 * t)
    }
  }
}
