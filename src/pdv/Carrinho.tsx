// Ticket aberto: itens, cliente, editar ou tirar item, limpar e cobrar
import type { Cliente, ItemCarrinho } from '../lib/tipos'
import { brl, qtd } from '../lib/util'

export function Carrinho({ itens, cliente, onFechar, onEditar, onRemover, onCliente, onLimpar, onCobrar }: {
  itens: ItemCarrinho[]
  cliente: Cliente | null
  onFechar: () => void
  onEditar: (i: ItemCarrinho) => void
  onRemover: (linha: number) => void
  onCliente: () => void
  onLimpar: () => void
  onCobrar: () => void
}) {
  const total = itens.reduce((s, i) => s + i.total, 0)
  return (
    <div className="modal" onClick={onFechar}>
      <div className="folha alta" onClick={(e) => e.stopPropagation()}>
        <div className="folha-topo">
          <button className="icone escuro" onClick={onFechar} aria-label="Fechar">✕</button>
          <h2>Ticket</h2>
          <button className="botao pequeno secundario" disabled={!itens.length && !cliente}
            onClick={() => { if (confirm('Limpar o ticket?')) onLimpar() }}>Limpar</button>
        </div>
        <button className="linha-cliente" onClick={onCliente}>
          {cliente ? <>Cliente: <b>{cliente.nome}</b></> : '＋ Adicionar cliente'}
        </button>
        <ul className="itens">
          {itens.map((i) => (
            <li key={i.linha}>
              <button className="item" onClick={() => onEditar(i)}>
                <span>{i.descricao}<small>{qtd(i.quantidade, i.vendido_por === 'peso')} x {brl(i.preco_unitario)}</small></span>
                <b>{brl(i.total)}</b>
              </button>
              <button className="icone escuro" onClick={() => onRemover(i.linha)} aria-label="Remover">🗑</button>
            </li>
          ))}
          {!itens.length && <li className="vazio">Nenhum item no ticket.</li>}
        </ul>
        <div className="rodape-folha">
          <div className="total-geral"><span>Total</span><b>{brl(total)}</b></div>
          <button className="botao" disabled={!itens.length} onClick={onCobrar}>COBRAR {brl(total)}</button>
        </div>
      </div>
    </div>
  )
}
