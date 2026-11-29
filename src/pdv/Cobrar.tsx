// Cobrança: forma de pagamento, valor recebido e troco (dinheiro), depois imprime
import { useEffect, useState } from 'react'
import { dbLocal } from '../lib/db-local'
import type { Cliente, FormaPagamento, Funcionario, ItemCarrinho, VendaLocal } from '../lib/tipos'
import { arred2, brl, lerNumero, numeroVenda } from '../lib/util'
import { finalizarVenda, imprimirVenda } from '../lib/venda'
import { ClienteModal } from './ClienteModal'

export function Cobrar({ itens, cliente, funcionario, onCliente, onVoltar, onConcluida }: {
  itens: ItemCarrinho[]
  cliente: Cliente | null
  funcionario: Funcionario
  onCliente: (c: Cliente | null) => void
  onVoltar: () => void
  onConcluida: () => void
}) {
  const total = arred2(itens.reduce((s, i) => s + i.total, 0))
  const [formas, setFormas] = useState<FormaPagamento[]>([])
  const [forma, setForma] = useState<FormaPagamento | null>(null)
  const [recebido, setRecebido] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const [feita, setFeita] = useState<VendaLocal | null>(null)
  const [escolhendo, setEscolhendo] = useState(false)

  useEffect(() => { void dbLocal.formas.toArray().then((l) => setFormas(l.sort((a, b) => a.ordem - b.ordem))) }, [])

  const dinheiro = forma?.tipo === 'dinheiro'
  const r = dinheiro ? lerNumero(recebido) ?? total : total
  const troco = arred2(Math.max(0, r - total))
  const fiado = forma?.tipo === 'fiado'
  const pode = !!forma && !salvando && (!dinheiro || r >= total) && (!fiado || !!cliente)

  async function confirmar() {
    if (!forma || !pode) return
    setSalvando(true); setErro('')
    try {
      const v = await finalizarVenda({
        itens, cliente, funcionario,
        pagamento: { forma_pagamento_id: forma.id, forma_nome: forma.nome, valor: dinheiro ? r : total, troco },
      })
      setFeita(v)
    } catch (e) {
      setErro('Não foi possível salvar a venda: ' + (e as Error).message)
    } finally {
      setSalvando(false)
    }
  }

  if (feita) return (
    <main className="concluida">
      <div className="check">✓</div>
      <h1>Venda {numeroVenda(feita.dispositivo_id, feita.numero_local)}</h1>
      <p className="grande">{brl(feita.total)}</p>
      {feita.pagamentos[0].troco > 0 && <p className="troco">Troco: <b>{brl(feita.pagamentos[0].troco)}</b></p>}
      <p className="suave">{feita.sincronizada ? 'Enviada para o sistema.' : 'Salva no celular. Sobe sozinha quando voltar a internet.'}</p>
      <div className="grade-botoes">
        <button className="botao secundario" onClick={() => imprimirVenda(feita, { separacao: false, segundaVia: true })}>Imprimir recibo de novo</button>
        <button className="botao secundario" onClick={() => imprimirVenda(feita, { recibo: false, separacao: true })}>Imprimir separação de novo</button>
        <button className="botao" onClick={onConcluida}>Nova venda</button>
      </div>
    </main>
  )

  return (
    <div className="pdv">
      <header className="barra">
        <button className="icone" onClick={onVoltar} aria-label="Voltar">←</button>
        <span className="titulo">Cobrar</span>
        <span />
      </header>
      <div className="cobranca">
        <p className="grande centro">{brl(total)}</p>
        <button className="linha-cliente" onClick={() => setEscolhendo(true)}>{cliente ? <>Cliente: <b>{cliente.nome}</b></> : '＋ Adicionar cliente'}</button>
        <div className="formas">
          {formas.map((f) => (
            <button key={f.id} className={f.id === forma?.id ? 'forma ativa' : 'forma'} onClick={() => { setForma(f); setRecebido('') }}>{f.nome}</button>
          ))}
        </div>
        {dinheiro && (
          <div className="form">
            <label>Valor recebido (R$)
              <input inputMode="decimal" autoFocus placeholder={brl(total)} value={recebido} onChange={(e) => setRecebido(e.target.value)} />
            </label>
            <div className="sugestoes">
              {[...new Set([total, Math.ceil(total / 10) * 10, Math.ceil(total / 50) * 50, Math.ceil(total / 100) * 100])].map((s) => (
                <button key={s} className="chip" onClick={() => setRecebido(String(s).replace('.', ','))}>{brl(s)}</button>
              ))}
            </div>
            <p className="troco">Troco: <b>{brl(troco)}</b></p>
            {r < total && <p className="erro">O valor recebido é menor que o total.</p>}
          </div>
        )}
        {fiado && (cliente
          ? <p className="aviso centro">Fica anotado no fiado de <b>{cliente.nome}</b>.</p>
          : <div className="form"><p className="erro">Para vender fiado escolha o cliente.</p>
              <button className="botao secundario" onClick={() => setEscolhendo(true)}>Escolher cliente</button></div>)}
        {erro && <p className="erro">{erro}</p>}
        <button className="botao grande" disabled={!pode} onClick={confirmar}>{salvando ? 'Salvando…' : fiado ? 'Anotar no fiado' : 'Concluir venda'}</button>
      </div>
      {escolhendo && <ClienteModal atual={cliente} onEscolher={(c) => { onCliente(c); setEscolhendo(false) }} onFechar={() => setEscolhendo(false)} />}
    </div>
  )
}
