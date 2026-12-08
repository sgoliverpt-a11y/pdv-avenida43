// Painel de um recibo: itens, pagamentos, envio pelo WhatsApp e cancelamento (devolve o estoque).
import { Fragment, useCallback, useEffect, useState } from 'react'
import { brl, dataHora, numeroVenda, qtd } from '../lib/util'
import { cancelarVenda, itensRecibo, type ReciboItem, type ReciboResumo } from './vendas'
import { EnviarWhatsapp } from './EnviarWhatsapp'
import { CorrigirNota } from './CorrigirNota'

export function ReciboDetalhe({ recibo: r, onFechar, onMudou, onCliente }: {
  recibo: ReciboResumo; onFechar: () => void; onMudou: (msg: string) => void; onCliente?: (id: string) => void
}) {
  const [itens, setItens] = useState<ReciboItem[] | null>(null)
  const [erro, setErro] = useState('')
  const [cancelando, setCancelando] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [corrigindo, setCorrigindo] = useState(false)
  const fecharCorrecao = useCallback(() => setCorrigindo(false), [])

  useEffect(() => {
    let vivo = true
    itensRecibo(r.id).then((i) => vivo && setItens(i)).catch((e: Error) => vivo && setErro(e.message))
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onFechar() }
    window.addEventListener('keydown', esc)
    return () => { vivo = false; window.removeEventListener('keydown', esc) }
  }, [r.id, onFechar])

  async function cancelar() {
    if (!motivo.trim()) { setErro('Escreva o motivo do cancelamento.'); return }
    setSalvando(true); setErro('')
    try { await cancelarVenda(r.id, motivo.trim()); onMudou(`Venda ${numeroVenda(r.dispositivo_id, r.numero_local)} cancelada. O estoque foi devolvido.`) }
    catch (e) { setErro((e as Error).message) }
    setSalvando(false)
  }

  const num = numeroVenda(r.dispositivo_id, r.numero_local)
  return (
    <div className="adm-modal" onMouseDown={(e) => { if (e.target === e.currentTarget) onFechar() }}>
      <div className="adm-painel">
        <header>
          <div>
            <h2>{r.tipo === 'reembolso' ? 'Devolução' : 'Venda'} {num} {r.status === 'cancelada' && <span className="selo-alerta">cancelada</span>}</h2>
            <p className="suave pequeno sem-margem">{dataHora(r.criada_em)} · PDV {r.dispositivo_id} · {r.funcionario_nome ?? 'sem funcionário'} · nº geral {r.numero}</p>
          </div>
          <button type="button" className="adm-fechar" onClick={onFechar} aria-label="Fechar">✕</button>
        </header>
        <div className="adm-painel-corpo">
          <p className="cliente-recibo">
            Cliente: {r.cliente_id && onCliente
              ? <button className="adm-link" onClick={() => onCliente(r.cliente_id!)}><b>{r.cliente_nome}</b></button>
              : <b>{r.cliente_nome || 'Sem cliente'}</b>}
          </p>
          {itens == null && !erro ? <p className="suave">Carregando itens…</p> : itens && (
            <table className="adm-lista compacta">
              <thead><tr><th>Item</th><th className="num">Qtd</th><th className="num">Preço</th><th className="num">Total</th></tr></thead>
              <tbody>
                {itens.map((i) => (
                  <tr key={i.linha}>
                    <td>{i.descricao}</td>
                    <td className="num nowrap">{qtd(i.quantidade, i.vendido_por === 'peso')}{i.vendido_por === 'peso' ? ' kg' : ''}</td>
                    <td className="num nowrap">{brl(i.preco_unitario)}</td>
                    <td className="num nowrap">{brl(i.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <dl className="totais">
            {r.desconto > 0 && <><dt>Subtotal</dt><dd>{brl(r.subtotal)}</dd><dt>Desconto</dt><dd>-{brl(r.desconto)}</dd></>}
            <dt className="forte">Total</dt><dd className="forte">{brl(r.total)}</dd>
            {r.pagamentos.map((p, k) => <Fragment key={k}><dt>{p.forma_nome}</dt><dd>{brl(p.valor)}{p.troco > 0 && <small className="suave"> (troco {brl(p.troco)})</small>}</dd></Fragment>)}
          </dl>
          {r.observacao && <p className="suave">Obs.: {r.observacao}</p>}
          {erro && <p className="adm-erro">{erro}</p>}

          {itens && !cancelando && <EnviarWhatsapp recibo={r} itens={itens} />}

          {r.status === 'concluida' && r.tipo === 'venda' && (
            cancelando ? (
              <div className="mov-form">
                <p><b>Cancelar esta venda?</b> Ela sai dos relatórios e do fiado, e os itens voltam para o estoque.</p>
                <label>Motivo<input autoFocus value={motivo} placeholder="Ex.: lançada em dobro" onChange={(e) => setMotivo(e.target.value)} /></label>
                <div className="linha-botoes">
                  <button className="adm-botao secundario" onClick={() => setCancelando(false)}>Voltar</button>
                  <button className="adm-botao perigo" disabled={salvando} onClick={() => void cancelar()}>{salvando ? 'Cancelando…' : 'Cancelar venda'}</button>
                </div>
              </div>
            ) : <div className="linha-botoes">
                <button className="adm-link" onClick={() => setCorrigindo(true)}>Editar itens da nota…</button>
                <button className="adm-link perigo" onClick={() => setCancelando(true)}>Cancelar esta venda…</button>
              </div>
          )}
        </div>
      </div>
      {corrigindo && <CorrigirNota vendaId={r.id} onFechar={fecharCorrecao} onMudou={(msg) => { setCorrigindo(false); onMudou(msg) }} />}
    </div>
  )
}
