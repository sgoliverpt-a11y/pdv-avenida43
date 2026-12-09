// Fiados: quem está devendo, extrato por dia, imprimir e receber pagamento
import { useEffect, useRef, useState } from 'react'
import { dbLocal } from '../lib/db-local'
import { extratoFiado, imprimirExtrato, porDia, receberFiado, saldosFiado, type Extrato, type SaldoFiado } from '../lib/fiado'
import type { FormaPagamento, Funcionario } from '../lib/tipos'
import { brl, dataHora, lerNumero, qtd, semAcento } from '../lib/util'
import { mostrarValor, teclarValor, valorTeclado } from '../lib/teclado'
import { Mostrador, Teclado } from './Teclado'
import { CorrigirNota } from './CorrigirNota'

type Periodo = 'tudo' | 'mes' | '30' | '7'
const inicio = (p: Periodo) => {
  if (p === 'tudo') return null
  const d = new Date()
  if (p === 'mes') return new Date(d.getFullYear(), d.getMonth(), 1).toISOString()
  d.setDate(d.getDate() - Number(p)); d.setHours(0, 0, 0, 0)
  return d.toISOString()
}

const CACHE = 'fiados-saldos'
const LIMITE_MS = 10000

/** Se o servidor não responder em 10 s, desiste e tenta de novo (antes ficava esperando para sempre) */
const comLimite = <T,>(p: Promise<T>) => Promise.race([
  p, new Promise<never>((_, nao) => setTimeout(() => nao(new Error('demorou')), LIMITE_MS)),
])

export function Fiados({ funcionario, onVoltar }: { funcionario: Funcionario; onVoltar: () => void }) {
  // Começa com a última lista vista neste celular, para nunca abrir vazio enquanto carrega
  const [lista, setLista] = useState<SaldoFiado[]>(() => {
    try { return JSON.parse(localStorage.getItem(CACHE) || '[]') as SaldoFiado[] } catch { return [] }
  })
  const [carregando, setCarregando] = useState(true)
  const [busca, setBusca] = useState('')
  const [todos, setTodos] = useState(false)
  const [erro, setErro] = useState('')
  const [aberto, setAberto] = useState<SaldoFiado | null>(null)
  const [periodo, setPeriodo] = useState<Periodo>('tudo')
  const [extrato, setExtrato] = useState<Extrato | null>(null)
  const [formas, setFormas] = useState<FormaPagamento[]>([])
  const [recebendo, setRecebendo] = useState(false)
  const [valor, setValor] = useState('')
  const [substituir, setSubstituir] = useState(true)
  const [forma, setForma] = useState<FormaPagamento | null>(null)
  const [aviso, setAviso] = useState('')
  const [corrigindo, setCorrigindo] = useState<string | null>(null)

  const pedido = useRef(0)
  const novaTentativa = useRef<ReturnType<typeof setTimeout> | null>(null)
  const carregar = () => {
    const meu = ++pedido.current // só vale a resposta da leitura mais recente
    if (novaTentativa.current) { clearTimeout(novaTentativa.current); novaTentativa.current = null }
    setCarregando(true)
    comLimite(saldosFiado())
      .then((l) => {
        if (meu !== pedido.current) return
        setLista(l); setErro('')
        try { localStorage.setItem(CACHE, JSON.stringify(l)) } catch { /* sem espaço */ }
      })
      .catch((e) => {
        if (meu !== pedido.current) return
        setErro(!navigator.onLine ? 'Sem internet: mostrando a última lista. Os fiados precisam de internet para juntar os 4 celulares.'
          : (e as Error).message === 'demorou' ? 'O servidor demorou para responder. Tentando de novo…' : (e as Error).message)
        novaTentativa.current = setTimeout(carregar, 5000)
      })
      .finally(() => { if (meu === pedido.current) setCarregando(false) })
  }
  useEffect(() => () => { if (novaTentativa.current) clearTimeout(novaTentativa.current) }, [])
  // A lista se atualiza sozinha (vendas fiado feitas em outros celulares), sem precisar do ⟳
  useEffect(() => {
    if (aberto) return
    carregar()
    const t = setInterval(carregar, 30000)
    const voltar = () => { if (document.visibilityState === 'visible') carregar() }
    document.addEventListener('visibilitychange', voltar)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', voltar) }
  }, [aberto])
  useEffect(() => { void dbLocal.formas.toArray().then((l) => setFormas(l.filter((f) => f.tipo !== 'fiado').sort((a, b) => a.ordem - b.ordem))) }, [])
  const [versao, setVersao] = useState(0)
  useEffect(() => {
    if (!aberto) { setExtrato(null); return }
    setErro('')
    extratoFiado({ id: aberto.cliente_id, nome: aberto.nome }, inicio(periodo)).then(setExtrato).catch((e) => setErro((e as Error).message))
  }, [aberto, periodo, versao])

  async function receber() {
    const v = lerNumero(valor)
    if (!aberto || !forma || !v || v <= 0) return
    try {
      await receberFiado({ id: aberto.cliente_id, nome: aberto.nome }, v, forma, funcionario)
      setRecebendo(false); setValor(''); setForma(null)
      setAviso(`Pagamento de ${brl(v)} registrado.`)
      const novo = await extratoFiado({ id: aberto.cliente_id, nome: aberto.nome }, inicio(periodo))
      setExtrato(novo)
      carregar()
    } catch (e) { setErro('Não registrou: ' + (e as Error).message) }
  }

  async function imprimir() {
    if (!extrato) return
    await imprimirExtrato(extrato)
    setAviso('Extrato enviado para a impressora.')
  }

  const termo = semAcento(busca.trim())
  const visiveis = lista.filter((s) => (todos || s.saldo > 0.004) && (!termo || semAcento(s.nome).includes(termo)))
  const totalDevendo = lista.reduce((t, s) => t + Math.max(0, s.saldo), 0)

  if (corrigindo) return (
    <CorrigirNota vendaId={corrigindo} funcionario={funcionario} onVoltar={() => setCorrigindo(null)}
      onMudou={(msg) => { setCorrigindo(null); setAviso(msg); setVersao((v) => v + 1); carregar() }} />
  )

  return (
    <div className="pdv">
      <header className="barra">
        <button className="icone" onClick={aberto ? () => { setAberto(null); setAviso(''); setRecebendo(false) } : onVoltar} aria-label="Voltar">←</button>
        <span className="titulo">{aberto ? aberto.nome : 'Fiados'}</span>
        <button className="icone" onClick={aberto ? imprimir : carregar} aria-label={aberto ? 'Imprimir extrato' : 'Atualizar'}>{aberto ? '🖨' : '⟳'}</button>
      </header>
      {aviso && <div className="faixa-cliente">{aviso}</div>}
      {erro && <p className="erro centro">{erro}</p>}
      {!aberto ? (
        <>
          <div className="filtros">
            <input placeholder="Buscar cliente" value={busca} onChange={(e) => setBusca(e.target.value)} />
            <button className={todos ? 'chip ativo' : 'chip'} onClick={() => setTodos(!todos)}>{todos ? 'Todos' : 'Devendo'}</button>
          </div>
          <div className="total-geral faixa"><span>Total a receber</span><b>{brl(totalDevendo)}</b></div>
          <ul className="itens lista">
            {visiveis.map((s) => (
              <li key={s.cliente_id}><button className="item" onClick={() => { setAberto(s); setAviso('') }}>
                <span>{s.nome}<small>{s.ultima_compra ? 'Última compra ' + dataHora(s.ultima_compra) : 'Sem compras'}</small></span>
                <b className={s.saldo > 0 ? 'devendo' : ''}>{brl(s.saldo)}</b>
              </button></li>
            ))}
            {!visiveis.length && !erro && <li className="vazio">{carregando ? 'Carregando…' : 'Ninguém devendo.'}</li>}
          </ul>
        </>
      ) : (
        <div className="cobranca">
          <div className="chips">
            {([['tudo', 'Tudo'], ['mes', 'Este mês'], ['30', '30 dias'], ['7', '7 dias']] as [Periodo, string][]).map(([p, n]) => (
              <button key={p} className={p === periodo ? 'chip ativo' : 'chip'} onClick={() => setPeriodo(p)}>{n}</button>
            ))}
          </div>
          {!extrato ? <p className="suave centro">Carregando…</p> : (
            <>
              {porDia(extrato.compras).map((g) => (
                <section key={g.dia} className="cartao">
                  <div className="total-geral"><span>{g.dia}</span><b>{brl(g.total)}</b></div>
                  {g.compras.map((c) => (
                    <ul key={c.id} className="itens">
                      {c.itens.map((i, k) => (
                        <li key={k}><div className="item"><span>{i.descricao}<small>{qtd(i.quantidade, i.vendido_por === 'peso')} x {brl(i.preco_unitario)}{k === 0 && ` · #${c.numero}${c.pendente ? ' (não enviada)' : ''}`}</small></span><b>{brl(i.total)}</b></div></li>
                      ))}
                      {!c.pendente && <li><button className="link-nota" onClick={() => setCorrigindo(c.id)}>Editar ou excluir nota #{c.numero}</button></li>}
                    </ul>
                  ))}
                </section>
              ))}
              {!extrato.compras.length && <p className="suave centro">Nenhuma compra fiado no período.</p>}
              {!!extrato.pagamentos.length && (
                <section className="cartao">
                  <h3>Pagamentos</h3>
                  {extrato.pagamentos.map((p) => <div key={p.id} className="total-geral"><span>{dataHora(p.criado_em)} · {p.forma_nome}</span><b>-{brl(p.valor)}</b></div>)}
                </section>
              )}
              <div className="total-geral grande-total"><span>Total devendo</span><b className="devendo">{brl(extrato.saldo)}</b></div>
              {recebendo ? (
                <div className="form cartao">
                  <Mostrador rotulo="Valor pago" ativo vazio={!valor} texto={mostrarValor(valor)} />
                  <Teclado onTecla={(t) => { setValor(teclarValor(valor, t, substituir)); setSubstituir(false) }} />
                  <div className="formas">{formas.map((f) => <button key={f.id} className={f.id === forma?.id ? 'forma ativa' : 'forma'} onClick={() => setForma(f)}>{f.nome}</button>)}</div>
                  <div className="grade-botoes dupla">
                    <button className="botao secundario" onClick={() => setRecebendo(false)}>Cancelar</button>
                    <button className="botao" disabled={!forma || !(lerNumero(valor)! > 0)} onClick={receber}>Registrar</button>
                  </div>
                </div>
              ) : (
                <div className="grade-botoes dupla">
                  <button className="botao secundario" onClick={imprimir}>Imprimir extrato</button>
                  <button className="botao" disabled={extrato.saldo <= 0} onClick={() => { setRecebendo(true); setValor(valorTeclado(extrato.saldo)); setSubstituir(true) }}>Receber pagamento</button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
