// Estoque: saldo de cada item (kg com 3 casas ou unidade), alerta de estoque baixo,
// movimentos (entrada, perda, devolução, ajuste, contagem), histórico e contagem em lote.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { lerNumero, semAcento } from '../lib/util'
import { baixo, carregarEstoque, fmtQtd, lancarContagem, unidade, type ItemEstoque } from './estoque'
import { EstoqueItem } from './EstoqueItem'
import { Historico } from './Historico'

type Filtro = 'controlados' | 'baixo' | 'zerado' | 'sem-controle'

export function Estoque({ onMudou }: { onMudou?: () => void }) {
  const [aba, setAba] = useState<'saldos' | 'historico'>('saldos')
  const [itens, setItens] = useState<ItemEstoque[]>([])
  const [categorias, setCategorias] = useState<{ id: string; nome: string }[]>([])
  const [erro, setErro] = useState('')
  const [carregando, setCarregando] = useState(true)
  const [busca, setBusca] = useState('')
  const [categoria, setCategoria] = useState('')
  const [filtro, setFiltro] = useState<Filtro>('controlados')
  const [aberto, setAberto] = useState<ItemEstoque | null>(null)
  const [contando, setContando] = useState(false)
  const [contagem, setContagem] = useState<Record<string, string>>({})
  const [salvandoContagem, setSalvandoContagem] = useState(false)
  const [aviso, setAviso] = useState('')

  const carregar = useCallback(async () => {
    try {
      const r = await carregarEstoque()
      setItens(r.itens); setCategorias(r.categorias); setErro('')
    } catch (e) { setErro((e as Error).message) }
    setCarregando(false)
  }, [])
  useEffect(() => { void carregar() }, [carregar])

  function mostrar(msg: string) { setAviso(msg); window.setTimeout(() => setAviso((a) => (a === msg ? '' : a)), 4000) }

  const ativos = itens.filter((i) => i.ativo)
  const nBaixo = ativos.filter(baixo).length
  const nZerado = ativos.filter((i) => i.controla_estoque && i.estoque_atual <= 0).length
  const nSemControle = ativos.filter((i) => !i.controla_estoque).length
  const nomeCategoria = useMemo(() => new Map(categorias.map((c) => [c.id, c.nome])), [categorias])

  const visiveis = useMemo(() => {
    const b = semAcento(busca.trim())
    return itens.filter((i) => i.ativo &&
      (filtro === 'sem-controle' ? !i.controla_estoque
        : i.controla_estoque && (filtro === 'controlados' || (filtro === 'baixo' ? baixo(i) : i.estoque_atual <= 0))) &&
      (!categoria || i.categoria_id === categoria) &&
      (!b || semAcento(i.nome).includes(b)))
  }, [itens, busca, categoria, filtro])

  const contados = Object.entries(contagem).filter(([, v]) => v.trim() !== '')

  async function salvarContagem() {
    const invalido = contados.find(([, v]) => { const n = lerNumero(v); return n == null || n < 0 })
    if (invalido) { mostrar(`Confira a quantidade de ${itens.find((i) => i.id === invalido[0])?.nome}.`); return }
    setSalvandoContagem(true)
    let ok = 0
    const falhas: string[] = []
    for (const [id, v] of contados) {
      try { await lancarContagem(id, lerNumero(v)!, 'Contagem em lote'); ok++ }
      catch { falhas.push(itens.find((i) => i.id === id)?.nome ?? id) }
    }
    setSalvandoContagem(false)
    await carregar(); onMudou?.()
    if (falhas.length) {
      setContagem((c) => Object.fromEntries(Object.entries(c).filter(([id]) => falhas.includes(itens.find((i) => i.id === id)?.nome ?? id))))
      mostrar(`${ok} itens salvos. Não salvou: ${falhas.join(', ')}.`)
    } else {
      setContagem({}); setContando(false)
      mostrar(`Contagem salva: ${ok} ${ok === 1 ? 'item' : 'itens'}. As diferenças ficaram no histórico.`)
    }
  }

  return (
    <section>
      <header className="adm-topo">
        <div>
          <h1>Estoque</h1>
          <p className="suave">
            {ativos.filter((i) => i.controla_estoque).length} itens controlados
            {nBaixo > 0 && <> · <b className="txt-alerta">{nBaixo} com estoque baixo</b></>}
          </p>
        </div>
        <div className="adm-abas" role="tablist">
          <button role="tab" aria-selected={aba === 'saldos'} className={aba === 'saldos' ? 'ativo' : ''} onClick={() => setAba('saldos')}>Saldos</button>
          <button role="tab" aria-selected={aba === 'historico'} className={aba === 'historico' ? 'ativo' : ''} onClick={() => setAba('historico')}>Histórico</button>
        </div>
      </header>

      {aba === 'historico' ? <Historico itens={itens} /> : <>
        <p className="adm-dica">
          O saldo baixa sozinho a cada venda dos celulares. Uma caixa ou saco vendido baixa o peso dele do item em kg (ex.: Caixa de tomate = 15 kg).
          Clique num item para lançar entrada, perda, devolução ou contagem.
        </p>

        <div className="adm-filtros">
          <input type="search" placeholder="Buscar item" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <select value={categoria} onChange={(e) => setCategoria(e.target.value)}>
            <option value="">Todas as categorias</option>
            {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
          <div className="adm-abas">
            {([['controlados', 'Todos'], ['baixo', `Estoque baixo (${nBaixo})`], ['zerado', `Zerados (${nZerado})`], ['sem-controle', `Sem controle (${nSemControle})`]] as [Filtro, string][]).map(([f, nome]) => (
              <button key={f} className={filtro === f ? 'ativo' : ''} onClick={() => setFiltro(f)}>{nome}</button>
            ))}
          </div>
          <span className="espaco" />
          {contando ? <>
            <button className="adm-botao secundario" onClick={() => { setContando(false); setContagem({}) }}>Cancelar</button>
            <button className="adm-botao" disabled={!contados.length || salvandoContagem} onClick={() => void salvarContagem()}>
              {salvandoContagem ? 'Salvando…' : `Salvar contagem (${contados.length})`}
            </button>
          </> : <button className="adm-botao secundario" onClick={() => setContando(true)}>Fazer contagem</button>}
        </div>

        {contando && <p className="adm-dica alerta">Digite o que foi contado na prateleira. Só os itens preenchidos mudam; o sistema lança a diferença como "Contagem" no histórico.</p>}
        {erro && <p className="adm-erro">Não foi possível carregar o estoque: {erro}</p>}
        {carregando && <p className="suave">Carregando…</p>}

        {!carregando && (
          <table className="adm-lista">
            <thead>
              <tr><th colSpan={2}>Item</th><th>Categoria</th><th className="num">Saldo</th><th className="num">Mínimo</th>{contando && <th className="num">Contado</th>}</tr>
            </thead>
            <tbody>
              {visiveis.map((i) => {
                const porPeso = i.vendido_por === 'peso'
                return (
                  <tr key={i.id} className={contando ? '' : 'clicavel'} onClick={() => !contando && setAberto(i)}>
                    <td className="mini">{i.imagem_url ? <img src={i.imagem_url} alt="" loading="lazy" /> : <span />}</td>
                    <td><b>{i.produto}</b>{i.variacao && <span className="suave"> · {i.variacao}</span>}</td>
                    <td className="suave">{i.categoria_id ? nomeCategoria.get(i.categoria_id) : ''}</td>
                    <td className="num">
                      {i.controla_estoque
                        ? <span className={baixo(i) || i.estoque_atual <= 0 ? 'txt-alerta' : ''}>{fmtQtd(i.estoque_atual, porPeso)}</span>
                        : <span className="suave">não controla</span>}
                      {baixo(i) && <span className="selo-alerta">baixo</span>}
                    </td>
                    <td className="num suave">{i.estoque_minimo != null ? fmtQtd(i.estoque_minimo, porPeso) : '—'}</td>
                    {contando && <td className="num">
                      {i.controla_estoque && <span className="campo-qtd">
                        <input inputMode="decimal" value={contagem[i.id] ?? ''} placeholder={String(i.estoque_atual).replace('.', ',')}
                          onChange={(e) => setContagem((c) => ({ ...c, [i.id]: e.target.value }))} />
                        <small>{unidade(porPeso)}</small>
                      </span>}
                    </td>}
                  </tr>
                )
              })}
              {!visiveis.length && <tr><td colSpan={6} className="suave vazio-tab">Nenhum item neste filtro.</td></tr>}
            </tbody>
          </table>
        )}
      </>}

      {aberto && (
        <EstoqueItem key={aberto.id} item={aberto}
          onFechar={() => setAberto(null)}
          onMudou={async (msg) => {
            const r = await carregarEstoque().catch(() => null)
            if (r) { setItens(r.itens); setAberto(r.itens.find((x) => x.id === aberto.id) ?? null) }
            onMudou?.(); mostrar(msg)
          }} />
      )}
      {aviso && <div className="adm-aviso" role="status">{aviso}</div>}
    </section>
  )
}
