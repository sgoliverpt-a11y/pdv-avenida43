// Clientes: cadastro, busca sem acento, quanto cada um compra, quem deve no fiado,
// histórico de compras e juntar cadastros repetidos (criados em celulares diferentes).
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { brl, dataHora, numeroVenda, semAcento } from '../lib/util'
import { ReciboDetalhe } from './ReciboDetalhe'
import { buscarRecibos, carregarClientes, excluirCliente, juntarClientes, salvarCliente, type ClienteAdm, type ReciboResumo } from './vendas'

type Filtro = 'todos' | 'fiado' | 'sem-compras'
type Ordem = 'nome' | 'gasto' | 'ultima'

export function Clientes() {
  const [clientes, setClientes] = useState<ClienteAdm[] | null>(null)
  const [erro, setErro] = useState('')
  const [busca, setBusca] = useState('')
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const [ordem, setOrdem] = useState<Ordem>('nome')
  const [params, setParams] = useSearchParams()
  const [novo, setNovo] = useState(false)
  const [aviso, setAviso] = useState('')

  const carregar = useCallback(async () => {
    try { setClientes(await carregarClientes()); setErro('') } catch (e) { setErro((e as Error).message) }
  }, [])
  useEffect(() => { void carregar() }, [carregar])

  const abertoId = params.get('abrir')
  const aberto = abertoId ? clientes?.find((c) => c.id === abertoId) ?? null : null
  const abrir = (id: string | null) => setParams(id ? { abrir: id } : {}, { replace: !id })

  const visiveis = useMemo(() => {
    const b = semAcento(busca.trim())
    const digitos = busca.replace(/\D/g, '')
    return (clientes ?? []).filter((c) =>
      (filtro === 'todos' || (filtro === 'fiado' ? c.fiado > 0.004 : c.compras === 0)) &&
      (!b || semAcento(c.nome).includes(b) || (digitos.length >= 3 && (c.telefone ?? '').replace(/\D/g, '').includes(digitos))))
      .sort((a, b) => ordem === 'gasto' ? b.gasto - a.gasto : ordem === 'ultima' ? (b.ultima ?? '').localeCompare(a.ultima ?? '') : a.nome.localeCompare(b.nome, 'pt-BR'))
  }, [clientes, busca, filtro, ordem])

  const nFiado = (clientes ?? []).filter((c) => c.fiado > 0.004).length
  const totalFiado = (clientes ?? []).reduce((s, c) => s + Math.max(0, c.fiado), 0)
  function mostrar(msg: string) { setAviso(msg); window.setTimeout(() => setAviso((a) => (a === msg ? '' : a)), 4000) }

  return (
    <section>
      <header className="adm-topo">
        <div>
          <h1>Clientes</h1>
          <p className="suave">{clientes?.length ?? 0} clientes{nFiado > 0 && <> · <b className="txt-alerta">{nFiado} devendo {brl(totalFiado)} no fiado</b></>}</p>
        </div>
        <button className="adm-botao" onClick={() => setNovo(true)}>+ Novo cliente</button>
      </header>

      <div className="adm-filtros" style={{ marginTop: 16 }}>
        <input type="search" className="busca-larga" placeholder="Nome ou telefone" value={busca} onChange={(e) => setBusca(e.target.value)} autoFocus />
        <div className="adm-abas">
          {([['todos', 'Todos'], ['fiado', `Devendo fiado (${nFiado})`], ['sem-compras', 'Sem compras']] as [Filtro, string][]).map(([f, n]) => (
            <button key={f} className={filtro === f ? 'ativo' : ''} onClick={() => setFiltro(f)}>{n}</button>
          ))}
        </div>
        <select value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)}>
          <option value="nome">Ordem: nome</option>
          <option value="gasto">Ordem: quem mais compra</option>
          <option value="ultima">Ordem: compra mais recente</option>
        </select>
      </div>

      {erro && <p className="adm-erro">Não foi possível carregar os clientes: {erro}</p>}
      {clientes == null && !erro ? <p className="suave">Carregando…</p> : (
        <table className="adm-lista">
          <thead><tr><th>Nome</th><th>Telefone</th><th className="num">Compras</th><th className="num">Total comprado</th><th>Última compra</th><th className="num">Fiado</th></tr></thead>
          <tbody>
            {visiveis.map((c) => (
              <tr key={c.id} className="clicavel" onClick={() => abrir(c.id)}>
                <td><b>{c.nome}</b>{c.observacao && <small className="suave obs-linha">{c.observacao}</small>}</td>
                <td className="suave nowrap">{c.telefone}</td>
                <td className="num">{c.compras || ''}</td>
                <td className="num nowrap">{c.gasto ? brl(c.gasto) : ''}</td>
                <td className="suave nowrap">{c.ultima ? dataHora(c.ultima) : ''}</td>
                <td className="num nowrap">{c.fiado > 0.004 ? <b className="txt-alerta">{brl(c.fiado)}</b> : ''}</td>
              </tr>
            ))}
            {!visiveis.length && <tr><td colSpan={6} className="suave vazio-tab">Nenhum cliente encontrado.</td></tr>}
          </tbody>
        </table>
      )}

      {(aberto || novo) && (
        <ClienteDetalhe key={aberto?.id ?? 'novo'} cliente={novo ? null : aberto} todos={clientes ?? []}
          onFechar={() => { setNovo(false); abrir(null) }}
          onMudou={async (msg, fechar) => { await carregar(); mostrar(msg); if (fechar) { setNovo(false); abrir(null) } }} />
      )}
      {aviso && <div className="adm-aviso" role="status">{aviso}</div>}
    </section>
  )
}

function ClienteDetalhe({ cliente, todos, onFechar, onMudou }: {
  cliente: ClienteAdm | null; todos: ClienteAdm[]; onFechar: () => void; onMudou: (msg: string, fechar?: boolean) => Promise<void>
}) {
  const [nome, setNome] = useState(cliente?.nome ?? '')
  const [telefone, setTelefone] = useState(cliente?.telefone ?? '')
  const [obs, setObs] = useState(cliente?.observacao ?? '')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [compras, setCompras] = useState<ReciboResumo[] | null>(null)
  const [recibo, setRecibo] = useState<ReciboResumo | null>(null)
  const [juntando, setJuntando] = useState(false)
  const [buscaJuntar, setBuscaJuntar] = useState('')
  const [versao, setVersao] = useState(0)

  useEffect(() => {
    if (!cliente) return
    let vivo = true
    buscarRecibos({ busca: '', de: '', ate: '', clienteId: cliente.id, limite: 500 }).then((l) => vivo && setCompras(l)).catch(() => vivo && setCompras([]))
    return () => { vivo = false }
  }, [cliente, versao])
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !recibo) onFechar() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onFechar, recibo])

  const mudou = !cliente || nome.trim() !== cliente.nome || (telefone.trim() || null) !== cliente.telefone || (obs.trim() || null) !== cliente.observacao

  async function salvar(ev: React.FormEvent) {
    ev.preventDefault()
    if (!nome.trim()) { setErro('Digite o nome.'); return }
    const repetido = todos.find((c) => c.id !== cliente?.id && semAcento(c.nome.trim()) === semAcento(nome.trim()))
    if (repetido && !cliente) { setErro(`Já existe um cliente chamado ${repetido.nome}.`); return }
    setSalvando(true); setErro('')
    try {
      await salvarCliente({ id: cliente?.id, nome: nome.trim(), telefone: telefone.trim() || null, observacao: obs.trim() || null })
      await onMudou(cliente ? `${nome.trim()} salvo.` : `${nome.trim()} cadastrado.`, !cliente)
    } catch (e) { setErro((e as Error).message) }
    setSalvando(false)
  }

  async function juntar(dup: ClienteAdm) {
    if (!cliente) return
    setSalvando(true); setErro('')
    try {
      await juntarClientes({ id: cliente.id, nome: cliente.nome }, dup.id)
      setJuntando(false); setBuscaJuntar(''); setVersao((v) => v + 1)
      await onMudou(`${dup.nome} foi juntado em ${cliente.nome}.`)
    } catch (e) { setErro((e as Error).message) }
    setSalvando(false)
  }

  async function excluir() {
    if (!cliente) return
    setSalvando(true); setErro('')
    try { await excluirCliente(cliente.id); await onMudou(`${cliente.nome} excluído.`, true) }
    catch (e) { setErro((e as Error).message) }
    setSalvando(false)
  }

  const candidatos = useMemo(() => {
    const b = semAcento(buscaJuntar.trim())
    if (!b || !cliente) return []
    return todos.filter((c) => c.id !== cliente.id && semAcento(c.nome).includes(b)).slice(0, 8)
  }, [buscaJuntar, todos, cliente])

  return (
    <div className="adm-modal" onMouseDown={(e) => { if (e.target === e.currentTarget) onFechar() }}>
      <div className="adm-painel">
        <header>
          <h2>{cliente ? cliente.nome : 'Novo cliente'}</h2>
          <button type="button" className="adm-fechar" onClick={onFechar} aria-label="Fechar">✕</button>
        </header>
        <div className="adm-painel-corpo">
          {cliente && (
            <div className="resumo">
              <div><small>Compras</small><b>{cliente.compras}</b></div>
              <div><small>Total comprado</small><b>{brl(cliente.gasto)}</b></div>
              <div><small>Fiado devendo</small><b className={cliente.fiado > 0.004 ? 'txt-alerta' : ''}>{brl(Math.max(0, cliente.fiado))}</b></div>
            </div>
          )}
          <form className="adm-campos" onSubmit={salvar}>
            <label className="largo">Nome<input value={nome} autoFocus={!cliente} onChange={(e) => setNome(e.target.value)} /></label>
            <label>Telefone / WhatsApp<input value={telefone} inputMode="tel" placeholder="(21) 9…" onChange={(e) => setTelefone(e.target.value)} /></label>
            <label>Observação<input value={obs} placeholder="Ex.: restaurante, entrega" onChange={(e) => setObs(e.target.value)} /></label>
            {erro && <p className="adm-erro largo">{erro}</p>}
            {mudou && <div className="largo"><button className="adm-botao" disabled={salvando}>{salvando ? 'Salvando…' : cliente ? 'Salvar' : 'Cadastrar'}</button></div>}
          </form>

          {cliente && <>
            <h3>Compras</h3>
            {compras == null ? <p className="suave">Carregando…</p> : !compras.length ? <p className="suave">Nenhuma compra ainda.</p> : (
              <table className="adm-lista compacta">
                <thead><tr><th>Nº</th><th>Data</th><th>Pagamento</th><th className="num">Total</th></tr></thead>
                <tbody>
                  {compras.map((v) => (
                    <tr key={v.id} className={`clicavel${v.status === 'cancelada' ? ' riscado' : ''}`} onClick={() => setRecibo(v)}>
                      <td className="nowrap">{numeroVenda(v.dispositivo_id, v.numero_local)}</td>
                      <td className="nowrap suave">{dataHora(v.criada_em)}</td>
                      <td className="suave">{v.pagamentos.map((p) => p.forma_nome).join(' + ')}{v.status === 'cancelada' && <span className="selo-alerta">cancelada</span>}</td>
                      <td className="num nowrap">{brl(v.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <h3>Cadastro repetido?</h3>
            {juntando ? (
              <div className="mov-form">
                <p className="pequeno">Procure o outro cadastro da mesma pessoa. As compras, o fiado e os tickets dele passam para <b>{cliente.nome}</b> e o cadastro repetido é apagado.</p>
                <input autoFocus placeholder="Nome do cadastro repetido" value={buscaJuntar} onChange={(e) => setBuscaJuntar(e.target.value)} />
                {candidatos.map((c) => (
                  <div key={c.id} className="candidato">
                    <span><b>{c.nome}</b> <small className="suave">{c.compras} compras{c.telefone ? ` · ${c.telefone}` : ''}</small></span>
                    <button className="adm-botao secundario" disabled={salvando} onClick={() => void juntar(c)}>Juntar aqui</button>
                  </div>
                ))}
                <button className="adm-link" onClick={() => setJuntando(false)}>Cancelar</button>
              </div>
            ) : <button className="adm-link" onClick={() => setJuntando(true)}>Juntar com outro cadastro…</button>}

            {cliente.compras === 0 && cliente.fiado === 0 && (
              <p><button className="adm-link perigo" disabled={salvando} onClick={() => void excluir()}>Excluir este cliente</button></p>
            )}
          </>}
        </div>
      </div>
      {recibo && <ReciboDetalhe recibo={recibo} onFechar={() => setRecibo(null)}
        onMudou={(msg) => { setRecibo(null); setVersao((v) => v + 1); void onMudou(msg) }} />}
    </div>
  )
}
