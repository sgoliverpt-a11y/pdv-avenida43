// Cobrança: uma forma de pagamento ou pagamento dividido (ex.: parte em dinheiro, parte no cartão).
// Dinheiro calcula o troco; fiado exige cliente.
import { useEffect, useState } from 'react'
import { dbLocal } from '../lib/db-local'
import type { Cliente, FormaPagamento, Funcionario, ItemCarrinho, Pagamento, VendaLocal } from '../lib/tipos'
import { arred2, brl, lerNumero, numeroVenda } from '../lib/util'
import { finalizarVenda, imprimirVenda } from '../lib/venda'
import { ClienteModal } from './ClienteModal'
import { mostrarValor, teclarValor } from '../lib/teclado'
import { Mostrador, Teclado } from './Teclado'

const virgula = (v: number) => v.toFixed(2).replace('.', ',')

export function Cobrar({ itens, cliente, funcionario, onCliente, onVoltar, onConcluida, onCobrada }: {
  itens: ItemCarrinho[]
  cliente: Cliente | null
  funcionario: Funcionario
  onCliente: (c: Cliente | null) => void
  onVoltar: () => void
  onConcluida: () => void
  onCobrada?: () => void // venda registrada (avisa a tela de separação)
}) {
  const total = arred2(itens.reduce((s, i) => s + i.total, 0))
  const [formas, setFormas] = useState<FormaPagamento[]>([])
  const [forma, setForma] = useState<FormaPagamento | null>(null)
  const [recebido, setRecebido] = useState('')
  const [dividir, setDividir] = useState(false)
  const [partes, setPartes] = useState<Pagamento[]>([])
  const [valorParte, setValorParte] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const [feita, setFeita] = useState<VendaLocal | null>(null)
  const [escolhendo, setEscolhendo] = useState(false)
  // Primeira tecla substitui o valor sugerido (ex.: o "falta pagar" já preenchido)
  const [substituir, setSubstituir] = useState(true)

  useEffect(() => { void dbLocal.formas.toArray().then((l) => setFormas(l.sort((a, b) => a.ordem - b.ordem))) }, [])

  // Pagamento único
  const dinheiro = forma?.tipo === 'dinheiro'
  const r = dinheiro ? lerNumero(recebido) ?? total : total
  const troco = arred2(Math.max(0, r - total))
  const fiado = forma?.tipo === 'fiado'

  // Pagamento dividido
  const pago = arred2(partes.reduce((s, p) => s + p.valor - p.troco, 0))
  const restante = arred2(Math.max(0, total - pago))
  const temFiado = partes.some((p) => formas.find((f) => f.id === p.forma_pagamento_id)?.tipo === 'fiado')

  const pode = !salvando && (dividir
    ? restante === 0 && partes.length > 0 && (!temFiado || !!cliente)
    : !!forma && (!dinheiro || r >= total) && (!fiado || !!cliente))

  function adicionarParte(f: FormaPagamento) {
    setErro('')
    const v = lerNumero(valorParte) ?? restante
    if (!(v > 0) || restante <= 0) return
    if (f.tipo === 'fiado' && !cliente) { setErro('Para pôr uma parte no fiado escolha o cliente.'); setEscolhendo(true); return }
    if (v > restante && f.tipo !== 'dinheiro') { setErro(`Só falta ${brl(restante)}. Troco só no dinheiro.`); return }
    const t = f.tipo === 'dinheiro' ? arred2(Math.max(0, v - restante)) : 0
    const novas = [...partes, { forma_pagamento_id: f.id, forma_nome: f.nome, valor: arred2(v), troco: t }]
    setPartes(novas)
    const falta = arred2(Math.max(0, total - novas.reduce((s, p) => s + p.valor - p.troco, 0)))
    setValorParte(falta ? virgula(falta) : ''); setSubstituir(true)
  }

  async function confirmar() {
    if (!pode) return
    setSalvando(true); setErro('')
    try {
      const pagamentos = dividir ? partes
        : [{ forma_pagamento_id: forma!.id, forma_nome: forma!.nome, valor: dinheiro ? r : total, troco }]
      setFeita(await finalizarVenda({ itens, cliente, funcionario, pagamentos }))
      onCobrada?.()
    } catch (e) {
      setErro('Não foi possível salvar a venda: ' + (e as Error).message)
    } finally {
      setSalvando(false)
    }
  }

  if (feita) {
    const trocoFeita = feita.pagamentos.reduce((s, p) => s + p.troco, 0)
    return (
      <main className="concluida">
        <div className="check">✓</div>
        <h1>Venda {numeroVenda(feita.dispositivo_id, feita.numero_local)}</h1>
        <p className="grande">{brl(feita.total)}</p>
        {feita.pagamentos.length > 1 && feita.pagamentos.map((p, k) => <p key={k} className="suave">{p.forma_nome}: {brl(p.valor)}</p>)}
        {trocoFeita > 0 && <p className="troco">Troco: <b>{brl(trocoFeita)}</b></p>}
        <p className="suave">{feita.sincronizada ? 'Enviada para o sistema.' : 'Salva no celular. Sobe sozinha quando voltar a internet.'}</p>
        <div className="grade-botoes">
          <button className="botao secundario" onClick={() => imprimirVenda(feita, { separacao: false, segundaVia: true })}>Imprimir recibo de novo</button>
          <button className="botao secundario" onClick={() => imprimirVenda(feita, { recibo: false, separacao: true })}>Imprimir separação de novo</button>
          <button className="botao" onClick={onConcluida}>Nova venda</button>
        </div>
      </main>
    )
  }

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

        {dividir ? (
          <>
            <div className="total-geral"><span>Falta pagar</span><b className={restante ? 'devendo' : ''}>{brl(restante)}</b></div>
            {partes.map((p, k) => (
              <div key={k} className="cartao parte">
                <span>{p.forma_nome}: <b>{brl(p.valor)}</b>{p.troco > 0 && <small> · troco {brl(p.troco)}</small>}</span>
                <button className="icone escuro" aria-label="Tirar" onClick={() => { const n = partes.filter((_, i) => i !== k); setPartes(n); setValorParte(virgula(arred2(total - n.reduce((s, x) => s + x.valor - x.troco, 0)))); setSubstituir(true) }}>✕</button>
              </div>
            ))}
            {restante > 0 && (
              <div className="form">
                <Mostrador rotulo="Valor desta parte" ativo vazio={!valorParte} texto={mostrarValor(valorParte, restante)} />
                <Teclado onTecla={(t) => { setValorParte(teclarValor(valorParte, t, substituir)); setSubstituir(false) }} />
                <p className="suave">Digite o valor e toque na forma de pagamento.</p>
                <div className="formas">
                  {formas.map((f) => <button key={f.id} className="forma" onClick={() => adicionarParte(f)}>{f.nome}</button>)}
                </div>
              </div>
            )}
            <button className="botao secundario" onClick={() => { setDividir(false); setPartes([]) }}>Pagar com uma forma só</button>
          </>
        ) : (
          <>
            <div className="formas">
              {formas.map((f) => (
                <button key={f.id} className={f.id === forma?.id ? 'forma ativa' : 'forma'} onClick={() => { setForma(f); setRecebido(''); setSubstituir(true) }}>{f.nome}</button>
              ))}
            </div>
            <button className="botao secundario" onClick={() => { setDividir(true); setForma(null); setValorParte(virgula(total)); setSubstituir(true) }}>Dividir pagamento</button>
            {dinheiro && (
              <div className="form">
                <Mostrador rotulo="Valor recebido" ativo vazio={!recebido} texto={mostrarValor(recebido, total)} />
                <div className="sugestoes">
                  {[...new Set([total, Math.ceil(total / 10) * 10, Math.ceil(total / 50) * 50, Math.ceil(total / 100) * 100])].map((s) => (
                    <button key={s} className="chip" onClick={() => { setRecebido(virgula(s)); setSubstituir(true) }}>{brl(s)}</button>
                  ))}
                </div>
                <Teclado onTecla={(t) => { setRecebido(teclarValor(recebido, t, substituir)); setSubstituir(false) }} />
                <p className="troco">Troco: <b>{brl(troco)}</b></p>
                {r < total && <p className="erro">O valor recebido é menor que o total.</p>}
              </div>
            )}
            {fiado && (cliente
              ? <p className="aviso centro">Fica anotado no fiado de <b>{cliente.nome}</b>.</p>
              : <div className="form"><p className="erro">Para vender fiado escolha o cliente.</p>
                  <button className="botao secundario" onClick={() => setEscolhendo(true)}>Escolher cliente</button></div>)}
          </>
        )}
        {erro && <p className="erro">{erro}</p>}
        <button className="botao grande" disabled={!pode} onClick={confirmar}>{salvando ? 'Salvando…' : fiado && !dividir ? 'Anotar no fiado' : 'Concluir venda'}</button>
      </div>
      {escolhendo && <ClienteModal atual={cliente} onEscolher={(c) => { onCliente(c); setEscolhendo(false) }} onFechar={() => setEscolhendo(false)} />}
    </div>
  )
}
