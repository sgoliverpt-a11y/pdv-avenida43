// Histórico de movimentos do estoque: todas as entradas, vendas, perdas, devoluções e contagens.
import { useEffect, useMemo, useState } from 'react'
import { brl, dataHora, semAcento } from '../lib/util'
import { carregarMovimentos, fmtQtd, NOME_TIPO, type ItemEstoque, type Movimento, type TipoMov } from './estoque'

const hoje = () => new Date().toLocaleDateString('sv-SE')  // AAAA-MM-DD no fuso do PC
const diasAtras = (n: number) => new Date(Date.now() - n * 864e5).toLocaleDateString('sv-SE')

export function Historico({ itens }: { itens: ItemEstoque[] }) {
  const [tipo, setTipo] = useState('')
  const [de, setDe] = useState(diasAtras(6))
  const [ate, setAte] = useState(hoje())
  const [busca, setBusca] = useState('')
  const [movs, setMovs] = useState<Movimento[] | null>(null)
  const [erro, setErro] = useState('')

  useEffect(() => {
    let vivo = true
    carregarMovimentos({ tipo: tipo || undefined, de, ate, limite: 1000 })
      .then((m) => { if (vivo) { setMovs(m); setErro('') } })
      .catch((e: Error) => { if (vivo) setErro(e.message) })
    return () => { vivo = false }
  }, [tipo, de, ate])

  const porId = useMemo(() => new Map(itens.map((i) => [i.id, i])), [itens])
  const visiveis = useMemo(() => {
    const b = semAcento(busca.trim())
    return (movs ?? []).filter((m) => !b || semAcento(porId.get(m.variante_id)?.nome ?? '').includes(b))
  }, [movs, busca, porId])

  return (
    <>
      <div className="adm-filtros" style={{ marginTop: 16 }}>
        <input type="search" placeholder="Buscar item" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <select value={tipo} onChange={(e) => setTipo(e.target.value)}>
          <option value="">Todos os tipos</option>
          {(Object.keys(NOME_TIPO) as TipoMov[]).map((t) => <option key={t} value={t}>{NOME_TIPO[t]}</option>)}
        </select>
        <label className="periodo">De <input type="date" value={de} max={ate} onChange={(e) => setDe(e.target.value)} /></label>
        <label className="periodo">até <input type="date" value={ate} min={de} onChange={(e) => setAte(e.target.value)} /></label>
      </div>
      {erro && <p className="adm-erro">Não foi possível carregar o histórico: {erro}</p>}
      {movs == null && !erro ? <p className="suave">Carregando…</p> : <TabelaMovimentos movs={visiveis} itens={porId} />}
      {movs?.length === 1000 && <p className="suave pequeno">Mostrando os 1.000 movimentos mais recentes do período.</p>}
    </>
  )
}

/** Tabela de movimentos. Com `itens` mostra a coluna do item (histórico geral); sem, é o histórico de um item só. */
export function TabelaMovimentos({ movs, itens, porPeso }: { movs: Movimento[]; itens?: Map<string, ItemEstoque>; porPeso?: boolean }) {
  if (!movs.length) return <p className="suave">Nenhum movimento.</p>
  return (
    <table className="adm-lista compacta">
      <thead>
        <tr><th>Data</th>{itens && <th>Item</th>}<th>Tipo</th><th className="num">Quantidade</th><th className="num">Saldo depois</th><th>Detalhe</th></tr>
      </thead>
      <tbody>
        {movs.map((m) => {
          const item = itens?.get(m.variante_id)
          const peso = porPeso ?? item?.vendido_por === 'peso'
          const detalhe = [
            m.venda_numero ? `Venda nº ${m.venda_numero}${m.venda_cliente ? ` · ${m.venda_cliente}` : ''}` : null,
            m.observacao, m.funcionario,
            m.custo_unitario != null ? `custo ${brl(m.custo_unitario)}` : null,
          ].filter(Boolean).join(' · ')
          return (
            <tr key={m.id}>
              <td className="nowrap">{dataHora(m.criado_em)}</td>
              {itens && <td>{item?.nome ?? '—'}</td>}
              <td><span className={`tipo-mov t-${m.tipo}`}>{NOME_TIPO[m.tipo]}</span></td>
              <td className={`num nowrap ${m.quantidade < 0 ? 'neg' : 'pos'}`}>{m.quantidade > 0 ? '+' : ''}{fmtQtd(m.quantidade, peso)}</td>
              <td className="num nowrap suave">{m.saldo_apos != null ? fmtQtd(m.saldo_apos, peso) : ''}</td>
              <td className="suave">{detalhe}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
