// Vendas de todos os celulares (PDVs): achar pelo nome do cliente ou número e reimprimir (2ª via)
import { useEffect, useState } from 'react'
import { dbLocal } from '../lib/db-local'
import type { VendaLocal } from '../lib/tipos'
import { brl, dataHora, numeroVenda, qtd, semAcento } from '../lib/util'
import { imprimirVenda } from '../lib/venda'
import { baixarVendas } from '../lib/sincronizar'

export function Recibos({ onVoltar }: { onVoltar: () => void }) {
  const [busca, setBusca] = useState('')
  const [lista, setLista] = useState<VendaLocal[]>([])
  const [aberta, setAberta] = useState<VendaLocal | null>(null)
  const [aviso, setAviso] = useState('')
  const [carregando, setCarregando] = useState(false)
  const [versao, setVersao] = useState(0) // muda quando chegam vendas do sistema

  // Ao abrir: traz as vendas recentes de todos os PDVs
  useEffect(() => {
    setCarregando(true)
    baixarVendas().then(() => setVersao((n) => n + 1)).catch(() => {}).finally(() => setCarregando(false))
  }, [])

  // Buscando um cliente: procura também as vendas mais antigas dele no sistema
  useEffect(() => {
    const t = busca.trim()
    if (t.length < 3 || /^\d/.test(t)) return
    const id = setTimeout(() => { void baixarVendas({ cliente: t }).then((n) => n && setVersao((v) => v + 1)).catch(() => {}) }, 500)
    return () => clearTimeout(id)
  }, [busca])

  useEffect(() => {
    const termo = semAcento(busca.trim())
    void dbLocal.vendas.orderBy('criada_em').reverse().toArray().then((t) =>
      setLista(t.filter((v) => !termo || v.busca.includes(termo) || numeroVenda(v.dispositivo_id, v.numero_local).includes(termo)).slice(0, 150)))
  }, [busca, versao])

  async function reimprimir(v: VendaLocal, o: { recibo?: boolean; separacao?: boolean }) {
    await imprimirVenda(v, { ...o, segundaVia: o.recibo })
    setAviso('Enviado para a impressora.')
    setTimeout(() => setAviso(''), 2500)
  }

  return (
    <div className="pdv">
      <header className="barra">
        <button className="icone" onClick={aberta ? () => setAberta(null) : onVoltar} aria-label="Voltar">←</button>
        <span className="titulo">{aberta ? `Venda ${numeroVenda(aberta.dispositivo_id, aberta.numero_local)}` : 'Recibos'}</span>
        <span />
      </header>
      {aviso && <div className="faixa-cliente">{aviso}</div>}
      {aberta ? (
        <div className="cobranca">
          <p className="suave">{dataHora(aberta.criada_em)} · PDV {aberta.dispositivo_id} · {aberta.funcionario_nome}</p>
          {aberta.cliente_nome && <p>Cliente: <b>{aberta.cliente_nome}</b></p>}
          <ul className="itens">
            {aberta.itens.map((i) => (
              <li key={i.linha}><div className="item"><span>{i.descricao}<small>{qtd(i.quantidade, i.vendido_por === 'peso')} x {brl(i.preco_unitario)}</small></span><b>{brl(i.total)}</b></div></li>
            ))}
          </ul>
          <div className="total-geral"><span>Total</span><b>{brl(aberta.total)}</b></div>
          {aberta.pagamentos.map((p, k) => <p key={k} className="suave">{p.forma_nome}: {brl(p.valor)}{p.troco > 0 && ` · troco ${brl(p.troco)}`}</p>)}
          {aberta.cancelada && <p className="erro">Venda cancelada.</p>}
          <p className={aberta.sincronizada ? 'suave' : 'aviso'}>{aberta.sincronizada ? 'Enviada para o sistema.' : 'Ainda não enviada (sem internet).' + (aberta.erro ? ' ' + aberta.erro : '')}</p>
          <div className="grade-botoes">
            <button className="botao" onClick={() => reimprimir(aberta, { recibo: true, separacao: false })}>Reimprimir recibo</button>
            <button className="botao secundario" onClick={() => reimprimir(aberta, { recibo: false, separacao: true })}>Reimprimir separação</button>
          </div>
        </div>
      ) : (
        <>
          {carregando && <div className="faixa-cliente">Atualizando com as vendas de todos os PDVs…</div>}
          <div className="filtros"><input placeholder="Buscar pelo cliente ou número" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
          <ul className="itens lista">
            {lista.map((v) => (
              <li key={v.id}>
                <button className="item" onClick={() => setAberta(v)}>
                  <span>{v.cliente_nome || 'Sem cliente'}<small>{numeroVenda(v.dispositivo_id, v.numero_local)} · PDV {v.dispositivo_id} · {dataHora(v.criada_em)}{!v.sincronizada && ' · pendente'}{v.cancelada && ' · CANCELADA'}</small></span>
                  <b className={v.cancelada ? 'riscado' : ''}>{brl(v.total)}</b>
                </button>
              </li>
            ))}
            {!lista.length && <li className="vazio">{carregando ? 'Buscando as vendas de todos os PDVs…' : 'Nenhuma venda encontrada.'}</li>}
          </ul>
        </>
      )}
    </div>
  )
}
