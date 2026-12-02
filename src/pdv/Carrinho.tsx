// Ticket: itens, cliente, editar ou tirar item, mover itens para outro ticket, limpar/excluir e cobrar
import { useState } from 'react'
import type { Cliente, ItemCarrinho } from '../lib/tipos'
import { situacao, type Marca } from '../lib/atendimento'
import { brl, qtd } from '../lib/util'

export function Carrinho({ nome, salvo, itens, cliente, separados = {}, onFechar, onEditar, onRemover, onCliente, onLimpar, onMover, onCobrar }: {
  nome: string | null // nome do ticket em aberto, se for um
  salvo: boolean
  itens: ItemCarrinho[]
  cliente: Cliente | null
  separados?: Record<string, Marca> // o que o tablet da separação já riscou
  onFechar: () => void
  onEditar: (i: ItemCarrinho) => void
  onRemover: (linha: number) => void
  onCliente: () => void
  onLimpar: () => void
  onMover: (linhas: number[]) => void
  onCobrar: () => void
}) {
  const [movendo, setMovendo] = useState(false)
  const [marcados, setMarcados] = useState<number[]>([])
  const total = itens.reduce((s, i) => s + i.total, 0)
  const marcar = (l: number) => setMarcados((m) => (m.includes(l) ? m.filter((x) => x !== l) : [...m, l]))

  function limparOuExcluir() {
    const msg = salvo ? `Excluir o ticket "${nome}"? Ele some dos tickets em aberto em todos os celulares.` : 'Limpar o ticket?'
    if (confirm(msg)) onLimpar()
  }

  return (
    <div className="modal" onClick={onFechar}>
      <div className="folha alta" onClick={(e) => e.stopPropagation()}>
        <div className="folha-topo">
          <button className="icone escuro" onClick={movendo ? () => { setMovendo(false); setMarcados([]) } : onFechar} aria-label="Fechar">✕</button>
          <h2>{movendo ? 'Escolha os itens' : nome ?? 'Ticket'}</h2>
          {movendo
            ? <button className="botao pequeno" disabled={!marcados.length} onClick={() => onMover(marcados)}>Mover {marcados.length || ''}</button>
            : <button className={salvo ? 'botao pequeno perigo' : 'botao pequeno secundario'} disabled={!itens.length && !cliente && !salvo}
                onClick={limparOuExcluir}>{salvo ? 'Excluir' : 'Limpar'}</button>}
        </div>
        {!movendo && (
          <button className="linha-cliente" onClick={onCliente}>
            {cliente ? <>Cliente: <b>{cliente.nome}</b></> : '＋ Adicionar cliente'}
          </button>
        )}
        <ul className="itens">
          {itens.map((i) => (
            <li key={i.linha}>
              {movendo && <input type="checkbox" className="marca" checked={marcados.includes(i.linha)} onChange={() => marcar(i.linha)} />}
              <button className="item" onClick={() => (movendo ? marcar(i.linha) : onEditar(i))}>
                <span>{i.descricao}<small>{qtd(i.quantidade, i.vendido_por === 'peso')} x {brl(i.preco_unitario)}
                  {i.uid && situacao({ ...i, uid: i.uid }, separados) === 'separado' && <em className="ja-separado"> · ✓ separado</em>}</small></span>
                <b>{brl(i.total)}</b>
              </button>
              {!movendo && <button className="icone escuro" onClick={() => onRemover(i.linha)} aria-label="Remover">🗑</button>}
            </li>
          ))}
          {!itens.length && <li className="vazio">Nenhum item no ticket.</li>}
        </ul>
        <div className="rodape-folha">
          {movendo ? (
            <button className="botao secundario" onClick={() => setMarcados(marcados.length === itens.length ? [] : itens.map((i) => i.linha))}>
              {marcados.length === itens.length ? 'Desmarcar todos' : 'Marcar todos'}
            </button>
          ) : (
            <>
              <div className="total-geral"><span>Total</span><b>{brl(total)}</b></div>
              <div className="grade-botoes dupla">
                <button className="botao secundario" disabled={!itens.length} onClick={() => setMovendo(true)}>Mover itens</button>
                <button className="botao" disabled={!itens.length} onClick={onCobrar}>COBRAR {brl(total)}</button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
