// Escolha da variação, quantidade (kg com 3 casas ou unidades) e preço
import { useState } from 'react'
import type { ItemCarrinho, Produto, Variante } from '../lib/tipos'
import { arred2, brl, lerNumero } from '../lib/util'

const nomeVariante = (v: Variante) => [v.opcao1_valor, v.opcao2_valor, v.opcao3_valor].filter(Boolean).join(' / ')

export function ItemModal({ produto, variantes, editando, onAdicionar, onFechar }: {
  produto: Produto
  variantes: Variante[]
  editando: ItemCarrinho | null
  onAdicionar: (i: ItemCarrinho) => void
  onFechar: () => void
}) {
  const inicial = editando ? variantes.find((v) => v.id === editando.variante_id) : variantes.length === 1 ? variantes[0] : undefined
  const [variante, setVariante] = useState<Variante | undefined>(inicial)
  const [quantidade, setQuantidade] = useState(editando ? String(editando.quantidade).replace('.', ',') : '')
  const [preco, setPreco] = useState(editando ? String(editando.preco_unitario).replace('.', ',') : inicial?.preco != null ? String(inicial.preco).replace('.', ',') : '')

  const porPeso = variante?.vendido_por === 'peso'
  const q = lerNumero(quantidade)
  const p = lerNumero(preco)
  const valido = !!variante && q != null && q > 0 && p != null && p >= 0 && (porPeso || Number.isInteger(q) || q % 0.5 === 0)
  const total = valido ? arred2(q! * p!) : 0

  function escolher(v: Variante) {
    setVariante(v)
    setPreco(v.preco != null ? String(v.preco).replace('.', ',') : '')
    if (v.vendido_por === 'unidade' && !quantidade) setQuantidade('1')
  }

  function adicionar() {
    if (!valido || !variante) return
    const desc = [produto.nome, nomeVariante(variante)].filter(Boolean).join(' ')
    onAdicionar({
      linha: editando?.linha ?? 0, variante_id: variante.id, produto_id: produto.id, descricao: desc,
      vendido_por: variante.vendido_por, quantidade: Math.round(q! * 1000) / 1000, preco_unitario: p!, total,
    })
  }

  return (
    <div className="modal" onClick={onFechar}>
      <div className="folha" onClick={(e) => e.stopPropagation()}>
        <div className="folha-topo">
          <button className="icone escuro" onClick={onFechar} aria-label="Fechar">✕</button>
          <h2>{produto.nome}</h2>
          <button className="botao pequeno" disabled={!valido} onClick={adicionar}>{editando ? 'Salvar' : 'Adicionar'}</button>
        </div>
        {variantes.length > 1 && (
          <div className="chips">
            {variantes.map((v) => (
              <button key={v.id} className={v.id === variante?.id ? 'chip ativo' : 'chip'} onClick={() => escolher(v)}>
                {nomeVariante(v) || produto.nome}
                <small>{v.preco != null ? brl(v.preco) + (v.vendido_por === 'peso' ? '/kg' : '') : 'preço na hora'}</small>
              </button>
            ))}
          </div>
        )}
        {variante && (
          <div className="form">
            <label>{porPeso ? 'Peso (kg)' : 'Quantidade'}
              <input inputMode="decimal" autoFocus placeholder={porPeso ? '0,000' : '1'} value={quantidade}
                onChange={(e) => setQuantidade(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && adicionar()} />
            </label>
            <label>Preço {porPeso ? 'do kg' : 'unitário'} (R$)
              <input inputMode="decimal" placeholder="0,00" value={preco} onChange={(e) => setPreco(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && adicionar()} />
            </label>
            <p className="total-item">Total: <b>{brl(total)}</b></p>
          </div>
        )}
        {!variante && <p className="suave centro">Escolha uma opção acima.</p>}
      </div>
    </div>
  )
}
