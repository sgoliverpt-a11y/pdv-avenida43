// Tela de vendas no layout do Loyverse que a equipe já conhece:
// barra verde, botões TICKET e COBRAR, filtro de categoria, busca e grade de fotos.
import { useEffect, useMemo, useState } from 'react'
import { dbLocal } from '../lib/db-local'
import type { Categoria, Cliente, Funcionario, ItemCarrinho, Produto, TicketAberto, Variante } from '../lib/tipos'
import { arred2, brl, novoId, semAcento } from '../lib/util'
import { ItemModal } from './ItemModal'
import { Carrinho } from './Carrinho'
import { ClienteModal } from './ClienteModal'
import { Cobrar } from './Cobrar'
import { SalvarTicket, TicketsAbertos } from './TicketsAbertos'
import { apagarTicket, listarTickets, salvarTicket, sincronizarTickets } from '../lib/tickets'

interface Estado { itens: ItemCarrinho[]; cliente: Cliente | null; ticket?: { id: string; nome: string } }
const CHAVE = 'carrinho'
const lerCarrinho = (): Estado => { try { return JSON.parse(localStorage.getItem(CHAVE) || '') } catch { return { itens: [], cliente: null } } }

export function Vendas({ funcionario, onMenu }: { funcionario: Funcionario; onMenu: () => void }) {
  const [categorias, setCategorias] = useState<Categoria[]>([])
  const [produtos, setProdutos] = useState<Produto[]>([])
  const [variantes, setVariantes] = useState<Variante[]>([])
  const [categoria, setCategoria] = useState('')
  const [busca, setBusca] = useState('')
  const [buscando, setBuscando] = useState(false)
  const [estado, setEstado] = useState<Estado>(lerCarrinho)
  const [produtoAberto, setProdutoAberto] = useState<Produto | null>(null)
  const [editando, setEditando] = useState<ItemCarrinho | null>(null)
  const [tela, setTela] = useState<'grade' | 'carrinho' | 'cliente' | 'cobrar' | 'tickets' | 'salvar'>('grade')
  const [abertos, setAbertos] = useState(0)

  useEffect(() => {
    void (async () => {
      setCategorias((await dbLocal.categorias.toArray()).sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome)))
      setProdutos((await dbLocal.produtos.toArray()).filter((p) => p.ativo).sort((a, b) => a.nome.localeCompare(b.nome)))
      setVariantes((await dbLocal.variantes.toArray()).filter((v) => v.ativo).sort((a, b) => a.ordem - b.ordem))
    })()
  }, [])

  useEffect(() => {
    const contar = () => { void listarTickets().then((l) => setAbertos(l.length)) }
    contar()
    void sincronizarTickets().then(contar).catch(() => {})
    const t = setInterval(() => { void sincronizarTickets().then(contar).catch(() => {}) }, 20000)
    return () => clearInterval(t)
  }, [tela])

  useEffect(() => { try { localStorage.setItem(CHAVE, JSON.stringify(estado)) } catch { /* sem armazenamento */ } }, [estado])

  const variantesDe = useMemo(() => {
    const m = new Map<string, Variante[]>()
    for (const v of variantes) m.set(v.produto_id, [...(m.get(v.produto_id) ?? []), v])
    return m
  }, [variantes])

  const visiveis = produtos.filter((p) =>
    (variantesDe.get(p.id)?.length ?? 0) > 0 &&
    (!categoria || p.categoria_id === categoria) &&
    (!busca || p.busca.includes(semAcento(busca))))

  const total = estado.itens.reduce((s, i) => s + i.total, 0)

  function adicionar(item: ItemCarrinho) {
    setEstado((e) => {
      const itens = editando ? e.itens.map((i) => (i.linha === editando.linha ? { ...item, linha: i.linha } : i))
        : [...e.itens, { ...item, linha: (e.itens.at(-1)?.linha ?? 0) + 1 }]
      return { ...e, itens }
    })
    setProdutoAberto(null); setEditando(null)
  }

  const limpar = () => { setEstado({ itens: [], cliente: null }); setTela('grade') }

  async function guardar(nome: string) {
    await salvarTicket({ id: estado.ticket?.id ?? novoId(), nome, cliente: estado.cliente, itens: estado.itens,
      total: arred2(total), funcionario_nome: funcionario.nome })
    limpar()
  }

  function abrirTicket(t: TicketAberto) {
    setEstado({ itens: t.itens, cliente: t.cliente, ticket: { id: t.id, nome: t.nome } })
    setTela('grade')
  }

  const concluida = () => { if (estado.ticket) void apagarTicket(estado.ticket.id); limpar() }

  if (tela === 'cobrar') return (
    <Cobrar itens={estado.itens} cliente={estado.cliente} funcionario={funcionario}
      onCliente={(c) => setEstado((e) => ({ ...e, cliente: c }))}
      onVoltar={() => setTela('carrinho')} onConcluida={concluida} />
  )

  return (
    <div className="pdv">
      <header className="barra">
        <button className="icone" onClick={onMenu} aria-label="Menu">☰</button>
        <button className="titulo" onClick={() => setTela('carrinho')}>{estado.ticket?.nome ?? 'Ticket'} <span className="contador">{estado.itens.length}</span></button>
        <button className="icone" onClick={() => setTela('cliente')} aria-label="Cliente">{estado.cliente ? '👤' : '＋👤'}</button>
      </header>
      {estado.cliente && <div className="faixa-cliente" onClick={() => setTela('cliente')}>Cliente: <b>{estado.cliente.nome}</b></div>}
      <div className="acoes">
        {estado.itens.length
          ? <button onClick={() => setTela('salvar')}>SALVAR<small>{estado.itens.length} {estado.itens.length === 1 ? 'item' : 'itens'}</small></button>
          : <button onClick={() => setTela('tickets')}>TICKETS ABERTOS<small>{abertos}</small></button>}
        <button className="cobrar" disabled={!estado.itens.length} onClick={() => setTela('cobrar')}>COBRAR<small>{brl(total)}</small></button>
      </div>
      <div className="filtros">
        {buscando ? (
          <input autoFocus placeholder="Buscar produto" value={busca} onChange={(e) => setBusca(e.target.value)} />
        ) : (
          <select value={categoria} onChange={(e) => setCategoria(e.target.value)}>
            <option value="">Todos os itens</option>
            {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        )}
        <button className="icone escuro" onClick={() => { setBuscando(!buscando); setBusca('') }} aria-label="Buscar">{buscando ? '✕' : '🔍'}</button>
      </div>
      <div className="grade">
        {visiveis.map((p) => (
          <button key={p.id} className="produto" onClick={() => setProdutoAberto(p)}>
            {p.imagem_url ? <img src={p.imagem_url} alt="" loading="lazy" /> : <span className="sem-foto">{p.nome.slice(0, 2)}</span>}
            <span className="nome">{p.nome}</span>
          </button>
        ))}
        {!visiveis.length && <p className="vazio">Nenhum produto encontrado.</p>}
      </div>

      {(produtoAberto || editando) && (
        <ItemModal
          produto={produtoAberto ?? produtos.find((p) => p.id === editando!.produto_id)!}
          variantes={variantesDe.get(produtoAberto?.id ?? editando!.produto_id) ?? []}
          editando={editando}
          onAdicionar={adicionar}
          onFechar={() => { setProdutoAberto(null); setEditando(null) }} />
      )}
      {tela === 'carrinho' && (
        <Carrinho itens={estado.itens} cliente={estado.cliente}
          onFechar={() => setTela('grade')}
          onEditar={(i) => setEditando(i)}
          onRemover={(linha) => setEstado((e) => ({ ...e, itens: e.itens.filter((i) => i.linha !== linha) }))}
          onCliente={() => setTela('cliente')}
          onLimpar={() => { if (estado.ticket) void apagarTicket(estado.ticket.id); limpar() }}
          onCobrar={() => setTela('cobrar')} />
      )}
      {tela === 'tickets' && <TicketsAbertos onAbrir={abrirTicket} onFechar={() => setTela('grade')} />}
      {tela === 'salvar' && (
        <SalvarTicket sugestao={estado.ticket?.nome ?? estado.cliente?.nome ?? 'Ticket ' + new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
          onSalvar={guardar} onFechar={() => setTela('grade')} />
      )}
      {tela === 'cliente' && (
        <ClienteModal atual={estado.cliente}
          onEscolher={(c) => { setEstado((e) => ({ ...e, cliente: c })); setTela('grade') }}
          onFechar={() => setTela('grade')} />
      )}
    </div>
  )
}
