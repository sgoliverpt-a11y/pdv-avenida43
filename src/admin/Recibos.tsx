// Recibos: todas as vendas dos 4 celulares, com busca pelo nome do cliente (sem ligar para acento),
// pelo número (2-0145) e por período, forma de pagamento e funcionário. Resumo do período no topo.
import { useEffect, useMemo, useState } from 'react'
import { brl, dataHora, numeroVenda } from '../lib/util'
import { ReciboDetalhe } from './ReciboDetalhe'
import { buscarRecibos, type ReciboResumo } from './vendas'

const hojeISO = () => new Date().toLocaleDateString('sv-SE')
const diasAtrasISO = (n: number) => new Date(Date.now() - n * 864e5).toLocaleDateString('sv-SE')

export function Recibos({ onAbrirCliente }: { onAbrirCliente?: (id: string) => void }) {
  const [busca, setBusca] = useState('')
  const [termo, setTermo] = useState('')       // busca com atraso, para não consultar a cada letra
  const [de, setDe] = useState(diasAtrasISO(6))
  const [ate, setAte] = useState(hojeISO())
  const [forma, setForma] = useState('')
  const [funcionario, setFuncionario] = useState('')
  const [mostrarCanceladas, setMostrarCanceladas] = useState(true)
  const [lista, setLista] = useState<ReciboResumo[] | null>(null)
  const [erro, setErro] = useState('')
  const [aberto, setAberto] = useState<ReciboResumo | null>(null)
  const [aviso, setAviso] = useState('')
  const [versao, setVersao] = useState(0)

  useEffect(() => { const t = window.setTimeout(() => setTermo(busca), 350); return () => window.clearTimeout(t) }, [busca])
  useEffect(() => {
    let vivo = true
    buscarRecibos({ busca: termo, de, ate })
      .then((l) => { if (vivo) { setLista(l); setErro('') } })
      .catch((e: Error) => vivo && setErro(e.message))
    return () => { vivo = false }
  }, [termo, de, ate, versao])

  const formas = useMemo(() => [...new Set((lista ?? []).flatMap((v) => v.pagamentos.map((p) => p.forma_nome)))].sort(), [lista])
  const funcionarios = useMemo(() => [...new Set((lista ?? []).map((v) => v.funcionario_nome).filter(Boolean) as string[])].sort(), [lista])
  const visiveis = useMemo(() => (lista ?? []).filter((v) =>
    (mostrarCanceladas || v.status === 'concluida') &&
    (!forma || v.pagamentos.some((p) => p.forma_nome === forma)) &&
    (!funcionario || v.funcionario_nome === funcionario)), [lista, forma, funcionario, mostrarCanceladas])

  const resumo = useMemo(() => {
    const validas = visiveis.filter((v) => v.status === 'concluida')
    const porForma = new Map<string, number>()
    let total = 0
    for (const v of validas) {
      const sinal = v.tipo === 'reembolso' ? -1 : 1
      total += sinal * v.total
      for (const p of v.pagamentos) porForma.set(p.forma_nome, (porForma.get(p.forma_nome) ?? 0) + sinal * (p.valor - p.troco))
    }
    return { qtd: validas.filter((v) => v.tipo === 'venda').length, total, porForma: [...porForma].sort((a, b) => b[1] - a[1]) }
  }, [visiveis])

  const porNumero = /^#?\s*\d+(\s*-\s*\d+)?$/.test(termo.trim())

  return (
    <section>
      <header className="adm-topo">
        <div>
          <h1>Recibos</h1>
          <p className="suave">Vendas de todos os celulares. Busque pelo nome do cliente ou pelo número do recibo.</p>
        </div>
      </header>

      <div className="adm-filtros" style={{ marginTop: 16 }}>
        <input type="search" className="busca-larga" placeholder="Nome do cliente ou nº (ex.: 2-0145)" value={busca} onChange={(e) => setBusca(e.target.value)} autoFocus />
        <label className="periodo">De <input type="date" value={de} max={ate} disabled={porNumero} onChange={(e) => setDe(e.target.value)} /></label>
        <label className="periodo">até <input type="date" value={ate} min={de} disabled={porNumero} onChange={(e) => setAte(e.target.value)} /></label>
        <div className="adm-abas">
          {[['Hoje', 0], ['7 dias', 6], ['30 dias', 29], ['1 ano', 364]].map(([nome, d]) => (
            <button key={nome} className={de === diasAtrasISO(d as number) && ate === hojeISO() ? 'ativo' : ''}
              onClick={() => { setDe(diasAtrasISO(d as number)); setAte(hojeISO()) }}>{nome}</button>
          ))}
        </div>
        <select value={forma} onChange={(e) => setForma(e.target.value)}>
          <option value="">Toda forma de pagamento</option>
          {formas.map((f) => <option key={f}>{f}</option>)}
        </select>
        <select value={funcionario} onChange={(e) => setFuncionario(e.target.value)}>
          <option value="">Todos os funcionários</option>
          {funcionarios.map((f) => <option key={f}>{f}</option>)}
        </select>
        <label className="adm-check"><input type="checkbox" checked={mostrarCanceladas} onChange={(e) => setMostrarCanceladas(e.target.checked)} /> Mostrar canceladas</label>
      </div>

      {lista && (
        <div className="resumo">
          <div><small>Vendas</small><b>{resumo.qtd}</b></div>
          <div><small>Total</small><b>{brl(resumo.total)}</b></div>
          {resumo.porForma.map(([f, v]) => <div key={f}><small>{f}</small><b>{brl(v)}</b></div>)}
        </div>
      )}

      {erro && <p className="adm-erro">Não foi possível buscar os recibos: {erro}</p>}
      {lista == null && !erro ? <p className="suave">Carregando…</p> : (
        <table className="adm-lista">
          <thead>
            <tr><th>Nº</th><th>Data</th><th>Cliente</th><th>Funcionário</th><th>Pagamento</th><th className="num">Total</th></tr>
          </thead>
          <tbody>
            {visiveis.map((v) => (
              <tr key={v.id} className={`clicavel${v.status === 'cancelada' ? ' riscado' : ''}`} onClick={() => setAberto(v)}>
                <td className="nowrap"><b>{numeroVenda(v.dispositivo_id, v.numero_local)}</b></td>
                <td className="nowrap suave">{dataHora(v.criada_em)}</td>
                <td>{v.cliente_nome || <span className="suave">Sem cliente</span>}
                  {v.tipo === 'reembolso' && <span className="tipo-mov t-reembolso">devolução</span>}
                  {v.status === 'cancelada' && <span className="selo-alerta">cancelada</span>}</td>
                <td className="suave">{v.funcionario_nome}</td>
                <td className="suave">{v.pagamentos.map((p) => p.forma_nome).join(' + ')}</td>
                <td className="num nowrap"><b>{brl(v.total)}</b></td>
              </tr>
            ))}
            {!visiveis.length && <tr><td colSpan={6} className="suave vazio-tab">Nenhum recibo encontrado{termo ? ` para "${termo}"` : ' neste período'}.</td></tr>}
          </tbody>
        </table>
      )}
      {lista?.length === 2000 && <p className="suave pequeno">Mostrando os 2.000 recibos mais recentes. Diminua o período para ver os mais antigos.</p>}

      {aberto && <ReciboDetalhe recibo={aberto} onFechar={() => setAberto(null)}
        onCliente={onAbrirCliente ? (id) => { setAberto(null); onAbrirCliente(id) } : undefined}
        onMudou={(msg) => { setAberto(null); setVersao((x) => x + 1); setAviso(msg); window.setTimeout(() => setAviso(''), 4000) }} />}
      {aviso && <div className="adm-aviso" role="status">{aviso}</div>}
    </section>
  )
}
