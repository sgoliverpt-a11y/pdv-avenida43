// Escolha da variação, quantidade (kg com 3 casas ou unidades) e preço
import { useState } from 'react'
import type { ItemCarrinho, Produto, Variante } from '../lib/tipos'
import { arred2, brl, lerNumero } from '../lib/util'
import { teclarQuantidade, teclarValor, type Tecla } from '../lib/teclado'
import { Mostrador, Teclado } from './Teclado'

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

  // Campo que o teclado está preenchendo; a primeira tecla depois de escolher o campo substitui o valor
  const [campo, setCampo] = useState<'qtd' | 'preco'>('qtd')
  const [substituir, setSubstituir] = useState(true)

  const porPeso = variante?.vendido_por === 'peso'
  const q = lerNumero(quantidade)
  const p = lerNumero(preco)
  const valido = !!variante && q != null && q > 0 && p != null && p >= 0 && (porPeso || Number.isInteger(q) || q % 0.5 === 0)
  const total = valido ? arred2(q! * p!) : 0

  function escolher(v: Variante) {
    setVariante(v)
    setPreco(v.preco != null ? String(v.preco).replace('.', ',') : '')
    if (v.vendido_por === 'unidade' && !quantidade) setQuantidade('1')
    setCampo('qtd'); setSubstituir(true)
  }

  function escolherCampo(c: 'qtd' | 'preco') { setCampo(c); setSubstituir(true) }

  function teclar(t: Tecla) {
    if (campo === 'qtd') setQuantidade(teclarQuantidade(quantidade, t, substituir, porPeso ? 3 : 1))
    else setPreco(teclarValor(preco, t, substituir))
    setSubstituir(false)
  }

  // Botão OK: adiciona; se ainda falta o preço, passa para ele
  const falta = campo === 'qtd' && q != null && q > 0 && !valido
  function ok() {
    if (valido) adicionar()
    else if (falta) escolherCampo('preco')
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
          <span />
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
          <div className="entrada-item">
            <div className="mostradores">
              <Mostrador rotulo={porPeso ? 'Peso (kg)' : 'Quantidade'} ativo={campo === 'qtd'} onClick={() => escolherCampo('qtd')}
                vazio={!quantidade} texto={quantidade || (porPeso ? '0,000' : '0')} />
              <Mostrador rotulo={'Preço ' + (porPeso ? 'do kg' : 'unitário')} ativo={campo === 'preco'} onClick={() => escolherCampo('preco')}
                vazio={!preco} texto={brl(p ?? 0)} />
            </div>
            <Teclado onTecla={teclar} virgula={campo === 'qtd'} onOk={ok} />
            <button className="botao grande" disabled={!valido && !falta} onClick={ok}>
              {valido ? `${editando ? 'Salvar' : 'Adicionar'} · ${brl(total)}` : falta ? 'Preço ›' : editando ? 'Salvar' : 'Adicionar'}
            </button>
          </div>
        )}
        {!variante && <p className="suave centro">Escolha uma opção acima.</p>}
      </div>
    </div>
  )
}
