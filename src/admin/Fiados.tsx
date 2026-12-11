// Fiados: quem deve e quanto, extrato por dia com os itens, pagamentos, texto pronto para o WhatsApp e extrato em PDF.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { brl, dataHora, lerNumero, qtd, semAcento } from '../lib/util'
import { CorrigirNota } from './CorrigirNota'
import { EnviarExtratoPdf } from './EnviarExtratoPdf'
import { apagarPagamento, carregarFormas, carregarSaldos, extrato, porDia, registrarPagamento, type CompraAdm, type FormaAdm, type PagamentoAdm, type SaldoAdm } from './fiados'

type Periodo = 'tudo' | 'mes' | '30' | '7'
const PERIODOS: [Periodo, string][] = [['tudo', 'Tudo'], ['mes', 'Este mês'], ['30', '30 dias'], ['7', '7 dias']]
function inicio(p: Periodo) {
  if (p === 'tudo') return null
  const d = new Date()
  if (p === 'mes') return new Date(d.getFullYear(), d.getMonth(), 1).toISOString()
  d.setDate(d.getDate() - Number(p)); d.setHours(0, 0, 0, 0)
  return d.toISOString()
}

export function Fiados() {
  const [saldos, setSaldos] = useState<SaldoAdm[] | null>(null)
  const [formas, setFormas] = useState<FormaAdm[]>([])
  const [erro, setErro] = useState('')
  const [busca, setBusca] = useState('')
  const [todos, setTodos] = useState(false)
  const [aberto, setAberto] = useState<SaldoAdm | null>(null)
  const [aviso, setAviso] = useState('')

  const carregar = useCallback(async () => {
    try {
      const [s, f] = await Promise.all([carregarSaldos(), carregarFormas()])
      setSaldos(s); setFormas(f); setErro('')
      return s
    } catch (e) { setErro((e as Error).message); return null }
  }, [])
  useEffect(() => { void carregar() }, [carregar])

  const devendo = (saldos ?? []).filter((s) => s.saldo > 0.004)
  const total = devendo.reduce((t, s) => t + s.saldo, 0)
  const visiveis = useMemo(() => {
    const b = semAcento(busca.trim())
    return (saldos ?? []).filter((s) => (todos || s.saldo > 0.004) && (!b || semAcento(s.nome).includes(b)))
  }, [saldos, busca, todos])

  function mostrar(msg: string) { setAviso(msg); window.setTimeout(() => setAviso((a) => (a === msg ? '' : a)), 4000) }

  return (
    <section>
      <header className="adm-topo">
        <div>
          <h1>Fiados</h1>
          <p className="suave">{devendo.length} {devendo.length === 1 ? 'cliente devendo' : 'clientes devendo'} · <b className={total > 0 ? 'txt-alerta' : ''}>{brl(total)}</b> a receber</p>
        </div>
      </header>

      <div className="adm-filtros" style={{ marginTop: 16 }}>
        <input type="search" className="busca-larga" placeholder="Buscar cliente" value={busca} onChange={(e) => setBusca(e.target.value)} autoFocus />
        <div className="adm-abas">
          <button className={!todos ? 'ativo' : ''} onClick={() => setTodos(false)}>Devendo</button>
          <button className={todos ? 'ativo' : ''} onClick={() => setTodos(true)}>Todos que já usaram fiado</button>
        </div>
      </div>

      {erro && <p className="adm-erro">Não foi possível carregar os fiados: {erro}</p>}
      {saldos == null && !erro ? <p className="suave">Carregando…</p> : (
        <table className="adm-lista">
          <thead><tr><th>Cliente</th><th className="num">Comprou no fiado</th><th className="num">Já pagou</th><th className="num">Devendo</th><th>Última compra</th><th>Último pagamento</th></tr></thead>
          <tbody>
            {visiveis.map((s) => (
              <tr key={s.cliente_id} className="clicavel" onClick={() => setAberto(s)}>
                <td><b>{s.nome}</b></td>
                <td className="num nowrap suave">{brl(s.comprado)}</td>
                <td className="num nowrap suave">{brl(s.pago)}</td>
                <td className="num nowrap"><b className={s.saldo > 0.004 ? 'txt-alerta' : ''}>{brl(s.saldo)}</b></td>
                <td className="nowrap suave">{s.ultima_compra ? dataHora(s.ultima_compra) : ''}</td>
                <td className="nowrap suave">{s.ultimo_pagamento ? dataHora(s.ultimo_pagamento) : ''}</td>
              </tr>
            ))}
            {!visiveis.length && <tr><td colSpan={6} className="suave vazio-tab">{todos ? 'Ninguém usou fiado ainda.' : 'Ninguém devendo. 🎉'}</td></tr>}
          </tbody>
        </table>
      )}

      {aberto && <ExtratoFiado key={aberto.cliente_id} saldo={aberto} formas={formas} onFechar={() => setAberto(null)}
        onMudou={async (msg) => { const s = await carregar(); if (s) setAberto(s.find((x) => x.cliente_id === aberto.cliente_id) ?? aberto); mostrar(msg) }} />}
      {aviso && <div className="adm-aviso" role="status">{aviso}</div>}
    </section>
  )
}

function ExtratoFiado({ saldo, formas, onFechar, onMudou }: { saldo: SaldoAdm; formas: FormaAdm[]; onFechar: () => void; onMudou: (msg: string) => Promise<void> }) {
  const [periodo, setPeriodo] = useState<Periodo>('tudo')
  const [dados, setDados] = useState<{ compras: CompraAdm[]; pagamentos: PagamentoAdm[] } | null>(null)
  const [erro, setErro] = useState('')
  const [valor, setValor] = useState('')
  const [formaId, setFormaId] = useState<number | ''>('')
  const [obs, setObs] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [versao, setVersao] = useState(0)
  const [copiado, setCopiado] = useState(false)
  const [confirmar, setConfirmar] = useState<string | null>(null)
  const [corrigindo, setCorrigindo] = useState<string | null>(null)
  const formasReceber = formas.filter((f) => f.tipo !== 'fiado')
  const idsFiado = useMemo(() => formas.filter((f) => f.tipo === 'fiado').map((f) => f.id), [formas])

  useEffect(() => {
    if (!idsFiado.length) return
    let vivo = true
    extrato(saldo.cliente_id, inicio(periodo), idsFiado).then((d) => vivo && setDados(d)).catch((e: Error) => vivo && setErro(e.message))
    return () => { vivo = false }
  }, [saldo.cliente_id, periodo, idsFiado, versao])
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onFechar() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onFechar])

  async function receber(ev: React.FormEvent) {
    ev.preventDefault()
    const v = lerNumero(valor)
    const forma = formasReceber.find((f) => f.id === formaId)
    if (!v || v <= 0) { setErro('Digite o valor pago (ex.: 50,00).'); return }
    if (!forma) { setErro('Escolha como o cliente pagou.'); return }
    setSalvando(true); setErro('')
    try {
      await registrarPagamento(saldo.cliente_id, v, forma, obs.trim() || null)
      setValor(''); setObs(''); setVersao((x) => x + 1)
      await onMudou(`Pagamento de ${brl(v)} de ${saldo.nome} registrado.`)
    } catch (e) { setErro((e as Error).message) }
    setSalvando(false)
  }

  async function apagar(p: PagamentoAdm) {
    setSalvando(true); setErro('')
    try { await apagarPagamento(p.id); setVersao((x) => x + 1); await onMudou(`Pagamento de ${brl(p.valor)} apagado.`) }
    catch (e) { setErro((e as Error).message) }
    setSalvando(false)
  }

  const fecharCorrecao = useCallback(() => setCorrigindo(null), [])
  const grupos = dados ? porDia(dados.compras) : []
  const totalCompras = dados?.compras.reduce((t, c) => t + c.valor, 0) ?? 0

  function textoWhatsapp() {
    const linhas = [`*Avenida 43 – extrato fiado*`, `Cliente: ${saldo.nome}`, '']
    for (const g of grupos) {
      linhas.push(`*${g.dia}* – ${brl(g.total)}`)
      for (const c of g.compras) for (const i of c.itens) linhas.push(`• ${i.descricao}: ${qtd(i.quantidade, i.vendido_por === 'peso')}${i.vendido_por === 'peso' ? ' kg' : ''} x ${brl(i.preco_unitario)} = ${brl(i.total)}`)
    }
    if (dados?.pagamentos.length) {
      linhas.push('', '*Pagamentos*')
      for (const p of dados.pagamentos) linhas.push(`• ${new Date(p.criado_em).toLocaleDateString('pt-BR')} ${p.forma_nome}: -${brl(p.valor)}`)
    }
    linhas.push('', `*Total devendo: ${brl(saldo.saldo)}*`)
    return linhas.join('\n')
  }
  async function copiar() {
    try { await navigator.clipboard.writeText(textoWhatsapp()); setCopiado(true); window.setTimeout(() => setCopiado(false), 2500) }
    catch { setErro('Não deu para copiar. Selecione o texto manualmente.') }
  }

  return (
    <div className="adm-modal" onMouseDown={(e) => { if (e.target === e.currentTarget) onFechar() }}>
      <div className="adm-painel">
        <header>
          <div>
            <h2>{saldo.nome}</h2>
            <p className={`saldo-grande${saldo.saldo > 0.004 ? ' txt-alerta' : ''}`}>{brl(saldo.saldo)} <small className="suave">devendo</small></p>
          </div>
          <button type="button" className="adm-fechar" onClick={onFechar} aria-label="Fechar">✕</button>
        </header>
        <div className="adm-painel-corpo">
          <form className="mov-form" onSubmit={receber}>
            <b>Registrar pagamento</b>
            <div className="mov-linha">
              <label>Valor (R$)<input inputMode="decimal" value={valor} placeholder={saldo.saldo > 0 ? saldo.saldo.toFixed(2).replace('.', ',') : '0,00'} onChange={(e) => setValor(e.target.value)} /></label>
              <label>Forma
                <select value={formaId} onChange={(e) => setFormaId(e.target.value ? Number(e.target.value) : '')}>
                  <option value="">Escolha…</option>
                  {formasReceber.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
                </select>
              </label>
              <label>Observação<input value={obs} placeholder="opcional" onChange={(e) => setObs(e.target.value)} /></label>
            </div>
            {saldo.saldo > 0.004 && <button type="button" className="adm-link" onClick={() => setValor(saldo.saldo.toFixed(2).replace('.', ','))}>Pagou tudo ({brl(saldo.saldo)})</button>}
            {erro && <p className="adm-erro">{erro}</p>}
            <button className="adm-botao" disabled={salvando}>{salvando ? 'Salvando…' : 'Registrar pagamento'}</button>
          </form>

          <div className="extrato-topo">
            <h3>Extrato</h3>
            <div className="adm-abas">
              {PERIODOS.map(([p, n]) => <button key={p} className={periodo === p ? 'ativo' : ''} onClick={() => setPeriodo(p)}>{n}</button>)}
            </div>
            <button className="adm-botao secundario" disabled={!dados} onClick={() => void copiar()}>{copiado ? 'Copiado ✓' : 'Copiar para WhatsApp'}</button>
          </div>

          <EnviarExtratoPdf saldo={saldo} desde={inicio(periodo)} dados={dados} />

          {dados == null ? <p className="suave">Carregando…</p> : <>
            {!grupos.length && <p className="suave">Nenhuma compra no fiado neste período.</p>}
            {grupos.map((g) => (
              <div key={g.dia} className="dia-fiado">
                <div className="dia-cab"><b>{g.dia}</b><b>{brl(g.total)}</b></div>
                {g.compras.map((c) => (
                  <div key={c.id}>
                    {c.itens.map((i, k) => (
                      <div key={k} className="dia-item">
                        <span>{i.descricao} <small className="suave">{qtd(i.quantidade, i.vendido_por === 'peso')}{i.vendido_por === 'peso' ? ' kg' : ''} x {brl(i.preco_unitario)}{k === 0 ? ` · nº ${c.numero}` : ''}</small></span>
                        <span>{brl(i.total)}</span>
                      </div>
                    ))}
                    <div className="compra-acoes"><button className="adm-link" title="Editar itens ou excluir esta nota" onClick={() => setCorrigindo(c.id)}>Editar ou excluir nota {c.numero}</button></div>
                  </div>
                ))}
              </div>
            ))}
            {grupos.length > 0 && <div className="dia-cab total"><span>Total das compras</span><b>{brl(totalCompras)}</b></div>}

            {dados.pagamentos.length > 0 && <>
              <h3>Pagamentos</h3>
              <table className="adm-lista compacta">
                <tbody>
                  {dados.pagamentos.map((p) => (
                    <tr key={p.id}>
                      <td className="nowrap">{dataHora(p.criado_em)}</td>
                      <td>{p.forma_nome}{p.observacao && <small className="suave"> · {p.observacao}</small>}<small className="suave"> · {p.funcionario_nome}</small></td>
                      <td className="num nowrap pos">-{brl(p.valor)}</td>
                      <td className="num">{confirmar === p.id
                        ? <button className="adm-link perigo" disabled={salvando} onClick={() => void apagar(p)}>confirmar?</button>
                        : <button className="adm-link perigo" title="Apagar pagamento lançado errado" onClick={() => setConfirmar(p.id)}>apagar</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>}
          </>}
        </div>
      </div>
      {corrigindo && <CorrigirNota vendaId={corrigindo} onFechar={fecharCorrecao}
        onMudou={(msg) => { setCorrigindo(null); setVersao((x) => x + 1); void onMudou(msg) }} />}
    </div>
  )
}
