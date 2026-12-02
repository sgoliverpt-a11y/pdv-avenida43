// Tela de separação no tablet: os pedidos que estão sendo montados nos celulares aparecem
// em tempo real, lado a lado. Tocar num item risca (separado); tocar de novo desfaz.
// Precisa de internet (Supabase Realtime). Sem internet vale a separação impressa.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import {
  concluir, marcar, removidos, situacao, tudoSeparado, type Atendimento, type ItemAtendimento, type Marca,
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
  return <Painel />
}

function Painel() {
  const [lista, setLista] = useState<Map<string, Atendimento>>(new Map())
  const [celulares, setCelulares] = useState<Map<number, string>>(new Map())
  const [conectado, setConectado] = useState(false)
  const [erro, setErro] = useState('')
  const [, setRelogio] = useState(0)

  const carregar = useCallback(async () => {
    const desde = new Date(Date.now() - JANELA_HORAS * 3600e3).toISOString()
    const { data, error } = await supabase.from('atendimentos').select('*').is('concluido_em', null).gte('atualizado_em', desde)
    if (error) { setErro('Não consegui ler os pedidos: ' + error.message); return }
    setErro('')
    setLista(new Map((data as Atendimento[]).map((a) => [a.id, a])))
  }, [])

  useEffect(() => {
    void supabase.from('dispositivos').select('id, nome').then(({ data }) =>
      setCelulares(new Map((data ?? []).map((d: { id: number; nome: string }) => [d.id, d.nome]))))
    // Limpeza: o que foi concluído há mais de 2 dias não serve mais
    void supabase.from('atendimentos').delete().lt('atualizado_em', new Date(Date.now() - 2 * 86400e3).toISOString()).then(() => {})
  }, [])

  // Tempo real: qualquer mudança em atendimentos chega aqui na hora
  useEffect(() => {
    void carregar()
    const canal = supabase.channel('separacao')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'atendimentos' }, (p) => {
        setLista((m) => {
          const n = new Map(m)
          if (p.eventType === 'DELETE') n.delete((p.old as { id: string }).id)
          else n.set((p.new as Atendimento).id, p.new as Atendimento)
          return n
        })
      })
      .subscribe((s) => {
        setConectado(s === 'SUBSCRIBED')
        if (s === 'SUBSCRIBED') void carregar() // pega o que mudou enquanto estava desconectado
      })
    // Garantia extra caso algum aviso se perca
    const t = setInterval(() => { void carregar() }, 30000)
    const r = setInterval(() => setRelogio((x) => x + 1), 20000)
    const voltar = () => { if (document.visibilityState === 'visible') void carregar() }
    document.addEventListener('visibilitychange', voltar)
    window.addEventListener('online', voltar)
    return () => {
      clearInterval(t); clearInterval(r)
      document.removeEventListener('visibilitychange', voltar); window.removeEventListener('online', voltar)
      void supabase.removeChannel(canal)
    }
  }, [carregar])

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
    setLista((m) => { const a = m.get(id); if (!a) return m; const n = new Map(m); n.set(id, f(a)); return n })
  }

  async function alternar(a: Atendimento, uid: string, marca: Marca | null) {
    const antes = a.separados
    atualizarLocal(a.id, (x) => {
      const s = { ...x.separados }
      if (marca) s[uid] = marca; else delete s[uid]
      return { ...x, separados: s }
    })
    const { error } = await marcar(a.id, uid, marca)
    if (error) {
      atualizarLocal(a.id, (x) => ({ ...x, separados: antes }))
      setErro('Não consegui marcar (sem internet?). Tente de novo.')
    } else setErro('')
  }

  async function tirar(id: string) {
    atualizarLocal(id, (x) => ({ ...x, concluido_em: new Date().toISOString() }))
    const { error } = await concluir(id)
    if (error) setErro('Não consegui tirar o pedido da tela: ' + error.message)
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
            <Coluna key={a.id} a={a} celular={a.dispositivo_id != null ? celulares.get(a.dispositivo_id) ?? `Celular ${a.dispositivo_id}` : null}
              onMarcar={(uid, m) => void alternar(a, uid, m)} onTirar={() => void tirar(a.id)} />
          ))}
        </main>
      )}
    </div>
  )
}

function Coluna({ a, celular, onMarcar, onTirar }: {
  a: Atendimento; celular: string | null
  onMarcar: (uid: string, m: Marca | null) => void; onTirar: () => void
}) {
  const fora = removidos(a)
  const feitos = a.itens.filter((i) => situacao(i, a.separados) === 'separado').length
  const completo = tudoSeparado(a)
  const marcarItem = (i: ItemAtendimento) =>
    onMarcar(i.uid, situacao(i, a.separados) === 'separado' ? null : { q: i.quantidade, d: i.descricao, v: i.vendido_por })

  function tirar() {
    const faltam = a.itens.length - feitos
    if (faltam > 0 && !confirm(`Ainda ${faltam === 1 ? 'falta 1 item' : `faltam ${faltam} itens`}. Tirar "${a.nome}" da tela mesmo assim?`)) return
    onTirar()
  }

  return (
    <section className={`sep-coluna st-${a.status}${completo ? ' completo' : ''}`}>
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
        <button onClick={tirar}>Tirar da tela</button>
      </div>
    </section>
  )
}
