// Relatórios de vendas: resumo (formas de pagamento, por dia, por hora), produtos, clientes e funcionários.
// Devoluções entram com sinal negativo; vendas canceladas ficam de fora.
import { useEffect, useMemo, useState } from 'react'
import { brl, qtd, semAcento } from '../lib/util'
import { baixarCsv } from './paginar'
import { carregarCatalogo, carregarVendas, type Catalogo, type VendaRel } from './relatorios'

type Aba = 'resumo' | 'produtos' | 'clientes' | 'funcionarios'
const iso = (d: Date) => d.toLocaleDateString('sv-SE')
function atalho(n: string): [string, string] {
  const h = new Date()
  const d = (x: number) => { const t = new Date(h); t.setDate(t.getDate() - x); return iso(t) }
  if (n === 'ontem') return [d(1), d(1)]
  if (n === '7') return [d(6), iso(h)]
  if (n === '30') return [d(29), iso(h)]
  if (n === 'mes') return [iso(new Date(h.getFullYear(), h.getMonth(), 1)), iso(h)]
  if (n === 'mes-passado') return [iso(new Date(h.getFullYear(), h.getMonth() - 1, 1)), iso(new Date(h.getFullYear(), h.getMonth(), 0))]
  return [iso(h), iso(h)]
}
const ATALHOS: [string, string][] = [['hoje', 'Hoje'], ['ontem', 'Ontem'], ['7', '7 dias'], ['30', '30 dias'], ['mes', 'Este mês'], ['mes-passado', 'Mês passado']]
const pct = (v: number, t: number) => (t ? `${((v / t) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%` : '')
const sinal = (v: VendaRel) => (v.tipo === 'reembolso' ? -1 : 1)

function Barra({ v, max }: { v: number; max: number }) {
  return <span className="barra-rel"><span style={{ width: `${max > 0 ? Math.max(0, (v / max) * 100) : 0}%` }} /></span>
}
function Qtd({ kg, un }: { kg: number; un: number }) {
  return <>{[kg ? `${qtd(kg, true)} kg` : null, un ? `${qtd(un, false)} un` : null].filter(Boolean).join(' + ') || '—'}</>
}

export function Relatorios() {
  const [[de, ate], setPeriodo] = useState<[string, string]>(atalho('7'))
  const [aba, setAba] = useState<Aba>('resumo')
  const [vendas, setVendas] = useState<VendaRel[] | null>(null)
  const [cat, setCat] = useState<Catalogo | null>(null)
  const [erro, setErro] = useState('')

  useEffect(() => { carregarCatalogo().then(setCat).catch((e: Error) => setErro(e.message)) }, [])
  useEffect(() => {
    let vivo = true
    setVendas(null)
    carregarVendas(de, ate).then((v) => { if (vivo) { setVendas(v); setErro('') } }).catch((e: Error) => vivo && setErro(e.message))
    return () => { vivo = false }
  }, [de, ate])

  const nomePeriodo = de === ate ? new Date(`${de}T12:00:00`).toLocaleDateString('pt-BR') : `${new Date(`${de}T12:00:00`).toLocaleDateString('pt-BR')} a ${new Date(`${ate}T12:00:00`).toLocaleDateString('pt-BR')}`

  return (
    <section>
      <header className="adm-topo">
        <div><h1>Relatórios</h1><p className="suave">Vendas de {nomePeriodo}. Vendas canceladas não entram; devoluções descontam.</p></div>
      </header>
      <div className="adm-filtros" style={{ marginTop: 16 }}>
        <div className="adm-abas">
          {ATALHOS.map(([k, n]) => { const [a, b] = atalho(k); return <button key={k} className={a === de && b === ate ? 'ativo' : ''} onClick={() => setPeriodo([a, b])}>{n}</button> })}
        </div>
        <label className="periodo">De <input type="date" value={de} max={ate} onChange={(e) => setPeriodo([e.target.value, ate])} /></label>
        <label className="periodo">até <input type="date" value={ate} min={de} onChange={(e) => setPeriodo([de, e.target.value])} /></label>
      </div>
      <div className="adm-abas abas-rel">
        {([['resumo', 'Resumo'], ['produtos', 'Produtos'], ['clientes', 'Clientes'], ['funcionarios', 'Funcionários e PDVs']] as [Aba, string][]).map(([a, n]) => (
          <button key={a} className={aba === a ? 'ativo' : ''} onClick={() => setAba(a)}>{n}</button>
        ))}
      </div>
      {erro && <p className="adm-erro">Não foi possível carregar: {erro}</p>}
      {(vendas == null || cat == null) && !erro ? <p className="suave">Carregando…</p> : vendas && cat && (
        aba === 'resumo' ? <Resumo vendas={vendas} de={de} ate={ate} />
          : aba === 'produtos' ? <PorProduto vendas={vendas} cat={cat} arquivo={`produtos-${de}-a-${ate}`} />
            : aba === 'clientes' ? <PorCliente vendas={vendas} arquivo={`clientes-${de}-a-${ate}`} />
              : <PorFuncionario vendas={vendas} />
      )}
    </section>
  )
}

function Resumo({ vendas, de, ate }: { vendas: VendaRel[]; de: string; ate: string }) {
  const r = useMemo(() => {
    let bruto = 0, devol = 0, desconto = 0, n = 0
    const formas = new Map<string, number>()
    const dias = new Map<string, { total: number; n: number }>()
    const horas = Array.from({ length: 24 }, () => ({ total: 0, n: 0 }))
    for (const v of vendas) {
      const s = sinal(v)
      if (s > 0) { bruto += v.total; desconto += v.desconto; n++ } else devol += v.total
      for (const p of v.pagamentos) formas.set(p.forma_nome, (formas.get(p.forma_nome) ?? 0) + s * (p.valor - p.troco))
      const dt = new Date(v.criada_em)
      const dia = iso(dt)
      const d = dias.get(dia) ?? { total: 0, n: 0 }
      d.total += s * v.total; if (s > 0) d.n++
      dias.set(dia, d)
      horas[dt.getHours()].total += s * v.total; if (s > 0) horas[dt.getHours()].n++
    }
    // todos os dias do período, mesmo sem venda
    const listaDias: [string, { total: number; n: number }][] = []
    for (let t = new Date(`${de}T12:00:00`); iso(t) <= ate; t.setDate(t.getDate() + 1)) listaDias.push([iso(t), dias.get(iso(t)) ?? { total: 0, n: 0 }])
    return { bruto, devol, desconto, n, liquido: bruto - devol, formas: [...formas].sort((a, b) => b[1] - a[1]), dias: listaDias, horas }
  }, [vendas, de, ate])
  const maxDia = Math.max(0, ...r.dias.map(([, d]) => d.total))
  const horasUsadas = r.horas.map((h, i) => [i, h] as const).filter(([, h]) => h.n > 0 || h.total !== 0)
  const maxHora = Math.max(0, ...horasUsadas.map(([, h]) => h.total))

  return <>
    <div className="resumo">
      <div><small>Vendido (líquido)</small><b>{brl(r.liquido)}</b></div>
      <div><small>Nº de vendas</small><b>{r.n}</b></div>
      <div><small>Ticket médio</small><b>{brl(r.n ? r.bruto / r.n : 0)}</b></div>
      {r.devol > 0 && <div><small>Devoluções</small><b className="txt-alerta">-{brl(r.devol)}</b></div>}
      {r.desconto > 0 && <div><small>Descontos dados</small><b>{brl(r.desconto)}</b></div>}
    </div>
    <div className="rel-colunas">
      <div>
        <h3>Por forma de pagamento</h3>
        <table className="adm-lista compacta">
          <tbody>
            {r.formas.map(([f, v]) => <tr key={f}><td>{f}</td><td className="num nowrap">{brl(v)}</td><td className="num suave">{pct(v, r.liquido)}</td></tr>)}
            {!r.formas.length && <tr><td className="suave">Sem vendas.</td></tr>}
          </tbody>
        </table>
        {horasUsadas.length > 0 && <>
          <h3>Por hora do dia</h3>
          <table className="adm-lista compacta">
            <tbody>
              {horasUsadas.map(([h, d]) => (
                <tr key={h}><td className="nowrap">{String(h).padStart(2, '0')}h</td><td className="largo-barra"><Barra v={d.total} max={maxHora} /></td><td className="num nowrap">{brl(d.total)}</td><td className="num suave">{d.n}</td></tr>
              ))}
            </tbody>
          </table>
        </>}
      </div>
      <div>
        <h3>Por dia</h3>
        <table className="adm-lista compacta">
          <thead><tr><th>Dia</th><th /><th className="num">Total</th><th className="num">Vendas</th></tr></thead>
          <tbody>
            {r.dias.map(([dia, d]) => (
              <tr key={dia}>
                <td className="nowrap">{new Date(`${dia}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })}</td>
                <td className="largo-barra"><Barra v={d.total} max={maxDia} /></td>
                <td className="num nowrap">{d.total ? brl(d.total) : ''}</td>
                <td className="num suave">{d.n || ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  </>
}

function PorProduto({ vendas, cat, arquivo }: { vendas: VendaRel[]; cat: Catalogo; arquivo: string }) {
  const [categoria, setCategoria] = useState('')
  const [busca, setBusca] = useState('')
  const [abertos, setAbertos] = useState<Set<string>>(new Set())
  const linhas = useMemo(() => {
    type Var = { nome: string; kg: number; un: number; total: number }
    const m = new Map<string, { id: string; nome: string; categoria_id: string | null; kg: number; un: number; total: number; vars: Map<string, Var> }>()
    for (const v of vendas) for (const i of v.itens) {
      const s = sinal(v)
      const va = i.variante_id ? cat.variantes.get(i.variante_id) : undefined
      const pr = va ? cat.produtos.get(va.produto_id) : undefined
      const id = va?.produto_id ?? `avulso:${i.descricao}`
      const p = m.get(id) ?? { id, nome: pr?.nome ?? i.descricao, categoria_id: pr?.categoria_id ?? null, kg: 0, un: 0, total: 0, vars: new Map() }
      const chaveVar = va?.variacao ?? i.descricao
      const x = p.vars.get(chaveVar) ?? { nome: va?.variacao ?? '—', kg: 0, un: 0, total: 0 }
      const q = s * i.quantidade
      if (i.vendido_por === 'peso') { p.kg += q; x.kg += q } else { p.un += q; x.un += q }
      p.total += s * i.total; x.total += s * i.total
      p.vars.set(chaveVar, x); m.set(id, p)
    }
    return [...m.values()].sort((a, b) => b.total - a.total)
  }, [vendas, cat])
  const nomeCat = new Map(cat.categorias.map((c) => [c.id, c.nome]))
  const b = semAcento(busca.trim())
  const vis = linhas.filter((l) => (!categoria || l.categoria_id === categoria) && (!b || semAcento(l.nome).includes(b)))
  const total = vis.reduce((t, l) => t + l.total, 0)
  const max = Math.max(0, ...vis.map((l) => l.total))
  const alternar = (id: string) => setAbertos((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

  return <>
    <div className="adm-filtros">
      <input type="search" placeholder="Buscar produto" value={busca} onChange={(e) => setBusca(e.target.value)} />
      <select value={categoria} onChange={(e) => setCategoria(e.target.value)}>
        <option value="">Todas as categorias</option>
        {cat.categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
      </select>
      <span className="espaco" />
      <button className="adm-botao secundario" onClick={() => baixarCsv(arquivo, ['Produto', 'Variação', 'Categoria', 'Kg', 'Unidades', 'Total R$'],
        vis.flatMap((l) => [...l.vars.values()].map((x) => [l.nome, x.nome, l.categoria_id ? nomeCat.get(l.categoria_id) ?? '' : '', +x.kg.toFixed(3), +x.un.toFixed(3), +x.total.toFixed(2)])))}>Baixar planilha</button>
    </div>
    <table className="adm-lista">
      <thead><tr><th>Produto</th><th>Categoria</th><th className="num">Quantidade</th><th /><th className="num">Total</th><th className="num">%</th></tr></thead>
      <tbody>
        {vis.map((l) => {
          const varias = l.vars.size > 1
          return [
            <tr key={l.id} className={varias ? 'clicavel' : ''} onClick={() => varias && alternar(l.id)}>
              <td><b>{l.nome}</b>{varias && <small className="suave"> {abertos.has(l.id) ? '▾' : '▸'} {l.vars.size} variações</small>}</td>
              <td className="suave">{l.categoria_id ? nomeCat.get(l.categoria_id) : ''}</td>
              <td className="num nowrap"><Qtd kg={l.kg} un={l.un} /></td>
              <td className="largo-barra"><Barra v={l.total} max={max} /></td>
              <td className="num nowrap"><b>{brl(l.total)}</b></td>
              <td className="num suave">{pct(l.total, total)}</td>
            </tr>,
            ...(varias && abertos.has(l.id) ? [...l.vars.values()].sort((a, b) => b.total - a.total).map((x) => (
              <tr key={l.id + x.nome} className="sub-linha">
                <td>{x.nome}</td><td /><td className="num nowrap"><Qtd kg={x.kg} un={x.un} /></td><td /><td className="num nowrap">{brl(x.total)}</td><td />
              </tr>
            )) : []),
          ]
        })}
        {!vis.length && <tr><td colSpan={6} className="suave vazio-tab">Nenhuma venda no período.</td></tr>}
      </tbody>
      {vis.length > 0 && <tfoot><tr><td colSpan={4}><b>Total</b></td><td className="num nowrap"><b>{brl(total)}</b></td><td /></tr></tfoot>}
    </table>
  </>
}

function PorCliente({ vendas, arquivo }: { vendas: VendaRel[]; arquivo: string }) {
  const linhas = useMemo(() => {
    const m = new Map<string, { nome: string; n: number; total: number; ultima: string }>()
    for (const v of vendas) {
      const k = v.cliente_id ?? (v.cliente_nome ? `nome:${v.cliente_nome}` : 'sem')
      const c = m.get(k) ?? { nome: v.cliente_nome || 'Sem cliente (balcão)', n: 0, total: 0, ultima: v.criada_em }
      if (sinal(v) > 0) c.n++
      c.total += sinal(v) * v.total
      if (v.criada_em > c.ultima) c.ultima = v.criada_em
      m.set(k, c)
    }
    return [...m.values()].sort((a, b) => b.total - a.total)
  }, [vendas])
  const total = linhas.reduce((t, l) => t + l.total, 0)
  const max = Math.max(0, ...linhas.map((l) => l.total))
  return <>
    <div className="adm-filtros"><span className="espaco" />
      <button className="adm-botao secundario" onClick={() => baixarCsv(arquivo, ['Cliente', 'Compras', 'Total R$', 'Ticket médio R$'], linhas.map((l) => [l.nome, l.n, +l.total.toFixed(2), l.n ? +(l.total / l.n).toFixed(2) : 0]))}>Baixar planilha</button>
    </div>
    <table className="adm-lista">
      <thead><tr><th>Cliente</th><th className="num">Compras</th><th /><th className="num">Total</th><th className="num">Ticket médio</th><th className="num">%</th></tr></thead>
      <tbody>
        {linhas.map((l) => (
          <tr key={l.nome + l.ultima}>
            <td><b>{l.nome}</b></td><td className="num">{l.n}</td><td className="largo-barra"><Barra v={l.total} max={max} /></td>
            <td className="num nowrap"><b>{brl(l.total)}</b></td><td className="num nowrap suave">{l.n ? brl(l.total / l.n) : ''}</td><td className="num suave">{pct(l.total, total)}</td>
          </tr>
        ))}
        {!linhas.length && <tr><td colSpan={6} className="suave vazio-tab">Nenhuma venda no período.</td></tr>}
      </tbody>
    </table>
  </>
}

function PorFuncionario({ vendas }: { vendas: VendaRel[] }) {
  const agrupar = (chave: (v: VendaRel) => string) => {
    const m = new Map<string, { n: number; total: number }>()
    for (const v of vendas) {
      const k = chave(v)
      const x = m.get(k) ?? { n: 0, total: 0 }
      if (sinal(v) > 0) x.n++
      x.total += sinal(v) * v.total
      m.set(k, x)
    }
    return [...m].sort((a, b) => b[1].total - a[1].total)
  }
  const func = agrupar((v) => v.funcionario_nome || 'Sem funcionário')
  const pdv = agrupar((v) => `PDV ${v.dispositivo_id}`)
  const total = func.reduce((t, [, x]) => t + x.total, 0)
  const tabela = (titulo: string, linhas: [string, { n: number; total: number }][]) => {
    const max = Math.max(0, ...linhas.map(([, x]) => x.total))
    return <div>
      <h3>{titulo}</h3>
      <table className="adm-lista compacta">
        <thead><tr><th /><th className="num">Vendas</th><th /><th className="num">Total</th><th className="num">Ticket médio</th><th className="num">%</th></tr></thead>
        <tbody>
          {linhas.map(([k, x]) => (
            <tr key={k}><td><b>{k}</b></td><td className="num">{x.n}</td><td className="largo-barra"><Barra v={x.total} max={max} /></td><td className="num nowrap">{brl(x.total)}</td><td className="num nowrap suave">{x.n ? brl(x.total / x.n) : ''}</td><td className="num suave">{pct(x.total, total)}</td></tr>
          ))}
          {!linhas.length && <tr><td colSpan={6} className="suave">Nenhuma venda no período.</td></tr>}
        </tbody>
      </table>
    </div>
  }
  return <div className="rel-colunas">{tabela('Por funcionário', func)}{tabela('Por celular (PDV)', pdv)}</div>
}
