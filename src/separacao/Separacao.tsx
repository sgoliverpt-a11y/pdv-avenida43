// Tela de separação no tablet: os pedidos que estão sendo montados nos celulares aparecem
// em tempo real, lado a lado. Tocar num item risca (separado); tocar de novo desfaz.
// Precisa de internet (Supabase Realtime). Sem internet vale a separação impressa.
import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import {
  concluir, marcar, removidos, separarTudoETirar, situacao, todosSeparados, tudoSeparado, type Atendimento, type ItemAtendimento, type Marca,
} from '../lib/atendimento'
import { LoginLoja } from '../pdv/Entrada'
import '../pdv/pdv.css'
import './separacao.css'

const quant = (v: number, peso: boolean) =>
  peso ? v.toLocaleString('pt-BR', { minimumFractionDigits: 3, maximumFractionDigits: 3 }) + ' kg'
    : v.toLocaleString('pt-BR', { maximumFractionDigits: 3 }) + ' x'
const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
const ROTULO: Record<Atendimento['status'], string> = { aberto: 'Atendendo', salvo: 'Ticket salvo', cobrado: 'Cobrado', cancelado: 'Cancelado' }
const JANELA_HORAS = 12 // atendimentos esquecidos abertos mais que isso não aparecem
const SOME_EM_MS = 15000 // pedido fechado e todo separado sai da tela sozinho depois disso

// Beep curto quando entra pedido novo. O Chrome só libera o som depois do primeiro toque na tela.
let audio: AudioContext | null = null
function liberarSom() {
  try { audio ??= new AudioContext(); if (audio.state === 'suspended') void audio.resume() } catch { /* sem som */ }
}
/** Dois bipes fortes e curtos. Onda quadrada em ~2 kHz soa bem mais alto no alto-falante pequeno
 *  do tablet do que a senoide de antes; o compressor deixa no volume máximo sem distorcer. */
function beep() {
  if (!audio || audio.state !== 'running') return
  const comp = audio.createDynamicsCompressor()
  comp.threshold.value = -6; comp.ratio.value = 4
  comp.connect(audio.destination)
  const t0 = audio.currentTime
  for (const [inicio, freq] of [[0, 2000], [0.2, 2400]] as const) {
    const t = t0 + inicio
    const o = audio.createOscillator(), g = audio.createGain()
    o.type = 'square'; o.frequency.value = freq
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(1, t + 0.01)
    g.gain.setValueAtTime(1, t + 0.12)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16)
    o.connect(g).connect(comp)
    o.start(t); o.stop(t + 0.17)
  }
}

/** Aparece na tela? */
function visivel(a: Atendimento) {
  if (a.concluido_em) return false
  if (Date.now() - new Date(a.atualizado_em).getTime() > JANELA_HORAS * 3600e3) return false
  const temMarca = Object.keys(a.separados ?? {}).length > 0
  if (a.status === 'cancelado') return removidos(a).length > 0
  return a.itens.length > 0 || temMarca
}

export function Separacao() {
  const [fase, setFase] = useState<'carregando' | 'login' | 'pronto'>('carregando')
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setFase(data.session ? 'pronto' : 'login'))
  }, [])
  if (fase === 'carregando') return <main className="entrada"><p className="suave">Abrindo…</p></main>
  if (fase === 'login') return <LoginLoja onEntrou={() => setFase('pronto')} />
  return <Protecao><Painel /></Protecao>
}

/** Se algo inesperado quebrar a tela, reabre sozinha em 3 s em vez de ficar em branco */
class Protecao extends Component<{ children: ReactNode }, { quebrou: boolean }> {
  state = { quebrou: false }
  static getDerivedStateFromError() { return { quebrou: true } }
  componentDidCatch(e: unknown) { console.error('Tela de separação quebrou', e); setTimeout(() => location.reload(), 3000) }
  render() {
    return this.state.quebrou ? <main className="entrada"><p className="suave">Recarregando…</p></main> : this.props.children
  }
}

/** Garante itens/separados sempre presentes (evita a tela quebrar com um aviso incompleto) */
const normal = (a: Atendimento): Atendimento => ({
  ...a,
  itens: Array.isArray(a.itens) ? a.itens : [],
  separados: a.separados && typeof a.separados === 'object' ? a.separados : {},
})

function Painel() {
  const [lista, setLista] = useState<Map<string, Atendimento>>(new Map())
  const [celulares, setCelulares] = useState<Map<number, string>>(new Map())
  const [conectado, setConectado] = useState(false)
  const [erro, setErro] = useState('')
  const [, setRelogio] = useState(0)

  // Cada mudança local ou aviso em tempo real ganha um número. Uma leitura completa que
  // começou ANTES dessa mudança não pode apagá-la (era isso que fazia pedido sumir da tela).
  const seq = useRef(0)
  const tocado = useRef(new Map<string, number>())
  const tocar = (id: string) => { tocado.current.set(id, ++seq.current) }
  const ultimaCarga = useRef(0)
  const carregouEm = useRef(0)

  const carregar = useCallback(async () => {
    const minha = ++ultimaCarga.current
    const inicio = seq.current
    const desde = new Date(Date.now() - JANELA_HORAS * 3600e3).toISOString()
    const { data, error } = await supabase.from('atendimentos').select('*').is('concluido_em', null).gte('atualizado_em', desde)
    if (minha !== ultimaCarga.current) return // uma leitura mais nova já foi pedida
    if (error) { setErro('Não consegui ler os pedidos: ' + error.message); return }
    carregouEm.current = Date.now()
    setErro('')
    // O que mudou enquanto a leitura estava a caminho vale a versão local, que é mais nova
    const recentes: string[] = []
    for (const [id, s] of tocado.current) {
      if (s > inicio) recentes.push(id); else tocado.current.delete(id)
    }
    setLista((m) => {
      const n = new Map((data as Atendimento[]).map((a) => [a.id, normal(a)]))
      for (const id of recentes) {
        const local = m.get(id)
        if (local) n.set(id, local); else n.delete(id)
      }
      return n
    })
  }, [])

  /** Relê um pedido só (quando o aviso em tempo real chega incompleto) */
  const recarregarUm = useCallback(async (id: string) => {
    const { data, error } = await supabase.from('atendimentos').select('*').eq('id', id).maybeSingle()
    if (error) return
    tocar(id)
    setLista((m) => {
      const n = new Map(m)
      if (data) n.set(id, normal(data as Atendimento)); else n.delete(id)
      return n
    })
  }, [])

  useEffect(() => {
    void supabase.from('dispositivos').select('id, nome').then(({ data }) =>
      setCelulares(new Map((data ?? []).map((d: { id: number; nome: string }) => [d.id, d.nome]))))
    // Limpeza: o que foi concluído há mais de 2 dias não serve mais
    void supabase.from('atendimentos').delete().lt('atualizado_em', new Date(Date.now() - 2 * 86400e3).toISOString()).then(() => {})
  }, [])

  // Tempo real: qualquer mudança em atendimentos chega aqui na hora
  useEffect(() => {
    let vivo = true
    let canal: ReturnType<typeof supabase.channel> | null = null
    let caiuEm: number | null = Date.now()

    const aoMudar = (p: { eventType: string; new: unknown; old: unknown }) => {
      if (p.eventType === 'DELETE') {
        const id = (p.old as { id?: string }).id
        if (!id) return
        tocar(id)
        setLista((m) => { if (!m.has(id)) return m; const n = new Map(m); n.delete(id); return n })
        return
      }
      const novo = p.new as Partial<Atendimento> & { id: string }
      tocar(novo.id)
      // O Postgres não manda de novo colunas grandes que não mudaram (pedidos com muitos itens):
      // junta com o que já temos e, se faltar algo, relê o pedido inteiro.
      const incompleto = !Array.isArray(novo.itens) || !novo.separados || typeof novo.separados !== 'object'
      setLista((m) => {
        const velho = m.get(novo.id)
        if (!velho && incompleto) return m
        const n = new Map(m)
        n.set(novo.id, normal({ ...velho, ...novo } as Atendimento))
        return n
      })
      if (incompleto) void recarregarUm(novo.id)
    }

    const conectar = () => {
      if (canal) void supabase.removeChannel(canal)
      canal = supabase.channel('separacao-' + Date.now())
        .on('postgres_changes', { event: '*', schema: 'public', table: 'atendimentos' }, aoMudar)
        .subscribe((s) => {
          if (!vivo) return
          const ok = s === 'SUBSCRIBED'
          setConectado(ok)
          if (ok) { caiuEm = null; void carregar() } // pega o que mudou enquanto estava desconectado
          else caiuEm ??= Date.now()
        })
    }
    void carregar()
    conectar()

    // Vigia: sem tempo real lê a cada 10 s; parado há mais de 20 s, refaz a conexão.
    // Com tempo real ok, ainda confere tudo a cada 30 s por garantia.
    const t = setInterval(() => {
      if (caiuEm != null) {
        void carregar()
        if (Date.now() - caiuEm > 20000 && navigator.onLine) { caiuEm = Date.now(); conectar() }
      } else if (Date.now() - carregouEm.current > 30000) void carregar()
    }, 10000)
    const r = setInterval(() => setRelogio((x) => x + 1), 20000)
    const voltar = () => { if (document.visibilityState === 'visible') void carregar() }
    document.addEventListener('visibilitychange', voltar)
    window.addEventListener('online', voltar)
    return () => {
      vivo = false
      clearInterval(t); clearInterval(r)
      document.removeEventListener('visibilitychange', voltar); window.removeEventListener('online', voltar)
      if (canal) void supabase.removeChannel(canal)
    }
  }, [carregar, recarregarUm])

  // Tela sempre acesa
  useEffect(() => {
    let trava: WakeLockSentinel | null = null
    const pedir = () => { void navigator.wakeLock?.request('screen').then((w) => { trava = w }).catch(() => {}) }
    pedir()
    const ver = () => { if (document.visibilityState === 'visible') pedir() }
    document.addEventListener('visibilitychange', ver)
    return () => { document.removeEventListener('visibilitychange', ver); void trava?.release() }
  }, [])

  const visiveis = useMemo(() => [...lista.values()].filter(visivel).sort((a, b) => a.criado_em.localeCompare(b.criado_em)), [lista])

  // Som: libera no primeiro toque e apita quando aparece um pedido que não estava na tela
  const [somLiberado, setSomLiberado] = useState(false)
  useEffect(() => {
    const tocou = () => { liberarSom(); setTimeout(() => setSomLiberado(audio?.state === 'running'), 300) }
    liberarSom()
    setTimeout(() => setSomLiberado(audio?.state === 'running'), 300)
    window.addEventListener('pointerdown', tocou)
    return () => window.removeEventListener('pointerdown', tocou)
  }, [])
  const conhecidos = useRef<Set<string> | null>(null)
  const [piscando, setPiscando] = useState<Set<string>>(new Set())
  useEffect(() => {
    const ids = new Set(visiveis.map((a) => a.id))
    const chegaram = conhecidos.current ? [...ids].filter((id) => !conhecidos.current!.has(id)) : []
    if (chegaram.length) {
      beep()
      // O pedido novo pisca por alguns segundos, para quem não ouviu o som
      setPiscando((p) => new Set([...p, ...chegaram]))
      setTimeout(() => setPiscando((p) => { const n = new Set(p); for (const id of chegaram) n.delete(id); return n }), 6000)
    }
    if (conhecidos.current || carregouEm.current) conhecidos.current = ids // a primeira leitura não apita
  }, [visiveis])

  // Pedido já salvo/cobrado com tudo separado: sai da tela sozinho depois de alguns segundos
  const agendados = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  useEffect(() => {
    const prontos = new Set(visiveis.filter((a) => a.status !== 'aberto' && tudoSeparado(a)).map((a) => a.id))
    for (const [id, t] of agendados.current) if (!prontos.has(id)) { clearTimeout(t); agendados.current.delete(id) }
    for (const id of prontos) {
      if (agendados.current.has(id)) continue
      agendados.current.set(id, setTimeout(() => { agendados.current.delete(id); void tirar(id) }, SOME_EM_MS))
    }
  })
  useEffect(() => () => { for (const t of agendados.current.values()) clearTimeout(t) }, [])

  function atualizarLocal(id: string, f: (a: Atendimento) => Atendimento) {
    tocar(id)
    setLista((m) => { const a = m.get(id); if (!a) return m; const n = new Map(m); n.set(id, f(a)); return n })
  }

  async function alternar(a: Atendimento, uid: string, marca: Marca | null) {
    atualizarLocal(a.id, (x) => {
      const s = { ...x.separados }
      if (marca) s[uid] = marca; else delete s[uid]
      return { ...x, separados: s }
    })
    const { error } = await marcar(a.id, uid, marca)
    if (error) {
      void recarregarUm(a.id) // volta ao que está gravado
      setErro('Não consegui marcar (sem internet?). Tente de novo.')
    } else setErro('')
  }

  async function tirar(id: string) {
    atualizarLocal(id, (x) => ({ ...x, concluido_em: new Date().toISOString() }))
    const { error } = await concluir(id)
    if (error) { setErro('Não consegui tirar o pedido da tela: ' + error.message); void recarregarUm(id) }
  }

  async function separarTudo(a: Atendimento) {
    const agora = new Date().toISOString()
    atualizarLocal(a.id, (x) => ({ ...x, separados: todosSeparados(x), concluido_em: agora }))
    const { error } = await separarTudoETirar(a, agora)
    if (error) { setErro('Não consegui tirar o pedido da tela: ' + error.message); void recarregarUm(a.id) }
    else setErro('')
  }

  const cheia = () => { void document.documentElement.requestFullscreen?.().catch(() => {}) }

  return (
    <div className="separacao">
      <header className="sep-topo">
        <b>Separação</b>
        <span className={conectado ? 'sep-status ok' : 'sep-status off'}>
          {conectado ? '● ao vivo' : '● sem conexão: use a separação impressa'}
        </span>
        <span className="sep-relogio">{hora(new Date().toISOString())}</span>
        {!somLiberado && <button className="sep-cheia" onClick={liberarSom}>🔔 Ativar som</button>}
        {!document.fullscreenElement && <button className="sep-cheia" onClick={cheia}>Tela cheia</button>}
      </header>
      {erro && <div className="sep-erro">{erro}</div>}
      {visiveis.length === 0 ? (
        <div className="sep-vazio">
          <p>Nenhum pedido sendo montado agora.</p>
          <small>Os pedidos aparecem aqui assim que o balcão adiciona o primeiro item no celular.</small>
        </div>
      ) : (
        <main className="sep-colunas" style={{ '--colunas': Math.min(visiveis.length, 4) } as React.CSSProperties}>
          {visiveis.map((a) => (
            <Coluna key={a.id} a={a} novo={piscando.has(a.id)} celular={a.dispositivo_id != null ? celulares.get(a.dispositivo_id) ?? `Celular ${a.dispositivo_id}` : null}
              onMarcar={(uid, m) => void alternar(a, uid, m)} onTirar={() => void separarTudo(a)} />
          ))}
        </main>
      )}
    </div>
  )
}

function Coluna({ a, novo, celular, onMarcar, onTirar }: {
  a: Atendimento; novo: boolean; celular: string | null
  onMarcar: (uid: string, m: Marca | null) => void; onTirar: () => void
}) {
  const fora = removidos(a)
  const feitos = a.itens.filter((i) => situacao(i, a.separados) === 'separado').length
  const completo = tudoSeparado(a)
  const marcarItem = (i: ItemAtendimento) =>
    onMarcar(i.uid, situacao(i, a.separados) === 'separado' ? null : { q: i.quantidade, d: i.descricao, v: i.vendido_por })

  return (
    <section className={`sep-coluna st-${a.status}${completo ? ' completo' : ''}${novo ? ' novo' : ''}`}>
      <div className="sep-cabeca">
        <h2>{a.nome}</h2>
        <div className="sep-info">
          <span className="sep-etiqueta">{ROTULO[a.status]}</span>
          <span>{[celular, a.funcionario_nome, hora(a.criado_em)].filter(Boolean).join(' · ')}</span>
        </div>
        <div className="sep-progresso"><span style={{ width: a.itens.length ? `${(feitos / a.itens.length) * 100}%` : 0 }} /></div>
      </div>
      <ul className="sep-itens">
        {fora.map(([uid, m]) => (
          <li key={uid}>
            <button className="sep-item removido" onClick={() => onMarcar(uid, null)}>
              <span className="sep-marca">↩</span>
              <span className="sep-texto">
                <b>{quant(m.q, m.v === 'peso')}</b> {m.d}
                <small>Saiu do pedido no balcão. Já estava separado: devolver. Toque para tirar o aviso.</small>
              </span>
            </button>
          </li>
        ))}
        {a.itens.map((i) => {
          const s = situacao(i, a.separados)
          const m = a.separados[i.uid]
          return (
            <li key={i.uid}>
              <button className={`sep-item ${s}`} onClick={() => marcarItem(i)}>
                <span className="sep-marca">{s === 'separado' ? '✓' : s === 'mudou' ? '!' : ''}</span>
                <span className="sep-texto">
                  <b>{quant(i.quantidade, i.vendido_por === 'peso')}</b> {i.descricao}
                  {s === 'mudou' && <small>Quantidade mudou. Já separado: {quant(m.q, i.vendido_por === 'peso')}</small>}
                </span>
              </button>
            </li>
          )
        })}
        {!a.itens.length && !fora.length && <li className="sep-sem-itens">Sem itens</li>}
      </ul>
      <div className="sep-rodape">
        {completo ? <span className="sep-pronto">✓ Tudo separado</span> : <span>{feitos} de {a.itens.length} separados</span>}
        <button className="sep-tudo" onClick={onTirar}>✓ {completo ? 'Tirar da tela' : 'Separar tudo e tirar'}</button>
      </div>
    </section>
  )
}
