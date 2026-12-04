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
import { acrescentarItens, apagarTicket, listarTickets, salvarTicket, sincronizarTickets } from '../lib/tickets'
import { imprimirSeparacaoTicket } from '../lib/venda'
import { comUid, jaPublicado, tirarDoTablet, publicarAtendimento, useSeparados, type StatusAtendimento } from '../lib/atendimento'

// atendimento: id do carrinho na tela de separação do tablet (o mesmo do ticket, quando houver)
interface Estado { itens: ItemCarrinho[]; cliente: Cliente | null; ticket?: { id: string; nome: string }; atendimento?: string }
const CHAVE = 'carrinho'
const lerCarrinho = (): Estado => {
  try { const e = JSON.parse(localStorage.getItem(CHAVE) || '') as Estado; return { ...e, itens: comUid(e.itens) } }
  catch { return { itens: [], cliente: null } }
}
const idAtendimento = (e: Estado) => e.ticket?.id ?? e.atendimento
const nomeAtendimento = (e: Estado) => e.cliente?.nome ?? e.ticket?.nome ?? 'Balcão'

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
  const [tela, setTela] = useState<'grade' | 'carrinho' | 'cliente' | 'cobrar' | 'tickets' | 'salvar' | 'mover' | 'mover-novo'>('grade')
  const [movendo, setMovendo] = useState<number[]>([])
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

  // Tela de separação: cada mudança no carrinho vai para o tablet
  useEffect(() => {
    const id = idAtendimento(estado)
    if (!id || (!estado.itens.length && !jaPublicado(id))) return
    publicarAtendimento({ id, nome: nomeAtendimento(estado), status: 'aberto', funcionario_nome: funcionario.nome, itens: estado.itens })
  }, [estado, funcionario.nome])
  const separados = useSeparados(idAtendimento(estado))

  /** Fecha o atendimento no tablet (salvo, cobrado ou cancelado) */
  function fecharAtendimento(status: StatusAtendimento, e: Estado = estado, id = idAtendimento(e)) {
    if (!id || (!e.itens.length && !jaPublicado(id))) return
    publicarAtendimento({ id, nome: nomeAtendimento(e), status, funcionario_nome: funcionario.nome, itens: e.itens }, true)
  }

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
      const itens = editando ? e.itens.map((i) => (i.linha === editando.linha ? { ...item, linha: i.linha, uid: i.uid ?? novoId() } : i))
        : [...e.itens, { ...item, linha: (e.itens.at(-1)?.linha ?? 0) + 1, uid: novoId() }]
      return { ...e, itens, atendimento: e.ticket ? e.atendimento : e.atendimento ?? novoId() }
    })
    setProdutoAberto(null); setEditando(null)
  }

  const limpar = () => { setEstado({ itens: [], cliente: null }); setTela('grade') }

  async function guardar(nome: string) {
    const id = idAtendimento(estado) ?? novoId()
    fecharAtendimento('salvo', estado, id)
    const novos = estado.itens.filter((i) => !i.separado)
    await salvarTicket({ id, nome, cliente: estado.cliente, itens: estado.itens.map((i) => ({ ...i, separado: true as const })),
      total: arred2(total), funcionario_nome: funcionario.nome })
    limpar()
    // Separação dos itens novos, sem recibo. Se a impressora falhar, o ticket já está salvo.
    imprimirSeparacaoTicket({ id, nome, cliente_nome: estado.cliente?.nome ?? null, acrescimo: novos.length < estado.itens.length }, novos)
      .catch((e) => console.warn('Separação do ticket não foi para a fila', e))
  }

  /** Tira os itens marcados deste ticket e manda para outro (ou um novo) */
  async function moverPara(destino: TicketAberto | string) {
    const indo = estado.itens.filter((i) => movendo.includes(i.linha))
    const ficam = estado.itens.filter((i) => !movendo.includes(i.linha)).map((i, k) => ({ ...i, linha: k + 1 }))
    if (typeof destino === 'string') {
      await salvarTicket({ id: novoId(), nome: destino, cliente: null, itens: indo.map((i, k) => ({ ...i, linha: k + 1 })),
        total: arred2(indo.reduce((s, i) => s + i.total, 0)), funcionario_nome: funcionario.nome })
    } else {
      await acrescentarItens(destino, indo)
    }
    if (estado.ticket) {
      if (ficam.length) await salvarTicket({ id: estado.ticket.id, nome: estado.ticket.nome, cliente: estado.cliente, itens: ficam,
        total: arred2(ficam.reduce((s, i) => s + i.total, 0)), funcionario_nome: funcionario.nome })
      else await apagarTicket(estado.ticket.id)
    }
    setMovendo([])
    if (!ficam.length) fecharAtendimento('salvo', { ...estado, itens: [] })
    if (ficam.length) { setEstado((e) => ({ ...e, itens: ficam })); setTela('carrinho') } else limpar()
  }

  function abrirTicket(t: TicketAberto) {
    setEstado({ itens: comUid(t.itens), cliente: t.cliente, ticket: { id: t.id, nome: t.nome } })
    setTela('grade')
  }

  const concluida = () => { if (estado.ticket) void apagarTicket(estado.ticket.id); limpar() }

  if (tela === 'cobrar') return (
    <Cobrar itens={estado.itens} cliente={estado.cliente} funcionario={funcionario}
      onCliente={(c) => setEstado((e) => ({ ...e, cliente: c }))}
      onVoltar={() => setTela('carrinho')} onConcluida={concluida} onCobrada={() => fecharAtendimento('cobrado')} />
  )

  return (
    <div className="pdv">
      <div className="topo-fixo">
      <header className="barra">
        <button className="icone" onClick={onMenu} aria-label="Menu">☰</button>
        <button className="titulo" onClick={() => setTela('carrinho')}>{estado.ticket?.nome ?? 'Ticket'} <span className="contador">{estado.itens.length}</span></button>
        <button className="icone" onClick={() => setTela('cliente')} aria-label="Cliente">{estado.cliente ? '👤' : '＋👤'}</button>
      </header>
      {estado.cliente && <div className="faixa-cliente" onClick={() => setTela('cliente')}>Cliente: <b>{estado.cliente.nome}</b></div>}
      <div className="acoes">
        {estado.itens.length
          ? <button onClick={() => (estado.ticket ? void guardar(estado.ticket.nome) : setTela('salvar'))}>SALVAR<small>{estado.itens.length} {estado.itens.length === 1 ? 'item' : 'itens'}</small></button>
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
        <Carrinho nome={estado.ticket?.nome ?? null} salvo={!!estado.ticket} itens={estado.itens} cliente={estado.cliente}
          onMover={(linhas) => { setMovendo(linhas); setTela('mover') }}
          onFechar={() => setTela('grade')}
          onEditar={(i) => setEditando(i)}
          onRemover={(linha) => setEstado((e) => ({ ...e, itens: e.itens.filter((i) => i.linha !== linha) }))}
          onCliente={() => setTela('cliente')}
          separados={separados}
          onLimpar={() => { tirarDoTablet(idAtendimento(estado)); if (estado.ticket) void apagarTicket(estado.ticket.id); limpar() }}
          onCobrar={() => setTela('cobrar')} />
      )}
      {tela === 'tickets' && <TicketsAbertos onAbrir={abrirTicket} onFechar={() => setTela('grade')} />}
      {tela === 'mover' && (
        <TicketsAbertos titulo={`Mover ${movendo.length} ${movendo.length === 1 ? 'item' : 'itens'} para`} escolher ignorar={estado.ticket?.id}
          onAbrir={(t) => void moverPara(t)} onNovo={() => setTela('mover-novo')} onFechar={() => setTela('carrinho')} />
      )}
      {tela === 'mover-novo' && (
        <SalvarTicket titulo="Novo ticket" sugestao={'Ticket ' + new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
          onSalvar={(n) => void moverPara(n)} onFechar={() => setTela('carrinho')} />
      )}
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
