// Painel de um item do estoque: lançar movimento, configurar mínimo e ver o histórico do item.
import { useCallback, useEffect, useState } from 'react'
import { brl, lerNumero, qtd } from '../lib/util'
import { baixo, carregarMovimentos, fmtQtd, lancarContagem, lancarMovimento, salvarConfigEstoque, unidade, type ItemEstoque, type Movimento } from './estoque'
import { TabelaMovimentos } from './Historico'

type Acao = 'entrada' | 'perda' | 'reembolso' | 'contagem'
const ACOES: { id: Acao; nome: string; ajuda: string }[] = [
  { id: 'entrada', nome: 'Entrada', ajuda: 'Mercadoria que chegou (compra, Ceasa, fornecedor).' },
  { id: 'perda', nome: 'Perda / saída', ajuda: 'Estragou, quebra, consumo da casa. Sai do estoque.' },
  { id: 'reembolso', nome: 'Devolução', ajuda: 'Cliente devolveu e o produto volta para o estoque.' },
  { id: 'contagem', nome: 'Contagem', ajuda: 'Informe quanto tem de verdade; o sistema lança a diferença.' },
]

export function EstoqueItem({ item, onFechar, onMudou }: { item: ItemEstoque; onFechar: () => void; onMudou: (msg: string) => Promise<void> }) {
  const porPeso = item.vendido_por === 'peso'
  const un = unidade(porPeso)
  const [acao, setAcao] = useState<Acao>('entrada')
  const [quantidade, setQuantidade] = useState('')
  const [fator, setFator] = useState(1)          // 1 = kg/un; senão, um volume (Caixa = 15 kg)
  const [custo, setCusto] = useState('')
  const [obs, setObs] = useState('')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [minimo, setMinimo] = useState(item.estoque_minimo == null ? '' : String(item.estoque_minimo).replace('.', ','))
  const [controla, setControla] = useState(item.controla_estoque)
  const [movs, setMovs] = useState<Movimento[] | null>(null)

  const carregarHist = useCallback(async () => {
    try { setMovs(await carregarMovimentos({ varianteId: item.id, limite: 100 })) } catch { setMovs([]) }
  }, [item.id])
  useEffect(() => { void carregarHist() }, [carregarHist])
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onFechar() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onFechar])

  const n = lerNumero(quantidade)
  const total = n == null ? null : n * (acao === 'contagem' ? 1 : fator)
  const volumeNome = item.volumes.find((v) => v.fator === fator)?.nome

  async function lancar(ev: React.FormEvent) {
    ev.preventDefault()
    setErro('')
    if (total == null || total < 0 || (acao !== 'contagem' && total === 0)) { setErro('Digite uma quantidade válida (ex.: 12,5).'); return }
    const c = custo.trim() ? lerNumero(custo) : null
    if (custo.trim() && (c == null || c < 0)) { setErro('Confira o custo.'); return }
    const nota = [fator !== 1 && acao !== 'contagem' ? `${qtd(n!, false)} × ${volumeNome}` : null, obs.trim() || null].filter(Boolean).join(' · ') || null
    setSalvando(true)
    try {
      if (acao === 'contagem') await lancarContagem(item.id, total, nota)
      else await lancarMovimento({
        variante_id: item.id, tipo: acao, quantidade: acao === 'perda' ? -total : total,
        // custo por kg/un: se digitou o custo do volume, divide pelo peso dele
        custo_unitario: c == null ? null : Math.round((c / (fator || 1)) * 100) / 100, observacao: nota,
      })
      setQuantidade(''); setCusto(''); setObs('')
      await onMudou(acao === 'contagem' ? `Contagem de ${item.nome} salva.` : `${ACOES.find((a) => a.id === acao)!.nome} de ${fmtQtd(total, porPeso)} em ${item.nome}.`)
      await carregarHist()
    } catch (e) { setErro((e as Error).message) }
    setSalvando(false)
  }

  async function salvarConfig() {
    const m = minimo.trim() ? lerNumero(minimo) : null
    if (minimo.trim() && (m == null || m < 0)) { setErro('Confira o estoque mínimo.'); return }
    try {
      await salvarConfigEstoque(item.id, { estoque_minimo: m, controla_estoque: controla })
      await onMudou(`Configuração de ${item.nome} salva.`)
    } catch (e) { setErro((e as Error).message) }
  }

  const configMudou = controla !== item.controla_estoque ||
    (minimo.trim() ? lerNumero(minimo) : null) !== item.estoque_minimo

  return (
    <div className="adm-modal" onMouseDown={(e) => { if (e.target === e.currentTarget) onFechar() }}>
      <div className="adm-painel">
        <header>
          <div className="painel-titulo">
            {item.imagem_url && <img src={item.imagem_url} alt="" />}
            <div>
              <h2>{item.produto}{item.variacao && <span className="suave"> · {item.variacao}</span>}</h2>
              <p className={`saldo-grande${baixo(item) || item.estoque_atual <= 0 ? ' txt-alerta' : ''}`}>
                {item.controla_estoque ? fmtQtd(item.estoque_atual, porPeso) : 'Não controla estoque'}
                {baixo(item) && <span className="selo-alerta">estoque baixo</span>}
              </p>
            </div>
          </div>
          <button type="button" className="adm-fechar" onClick={onFechar} aria-label="Fechar">✕</button>
        </header>

        <div className="adm-painel-corpo">
          {item.controla_estoque && (
            <form className="mov-form" onSubmit={lancar}>
              <div className="adm-abas largas">
                {ACOES.map((a) => <button type="button" key={a.id} className={acao === a.id ? 'ativo' : ''} onClick={() => { setAcao(a.id); setErro('') }}>{a.nome}</button>)}
              </div>
              <p className="suave pequeno">{ACOES.find((a) => a.id === acao)!.ajuda}</p>
              <div className="mov-linha">
                <label>{acao === 'contagem' ? 'Quantidade contada' : 'Quantidade'}
                  <span className="campo-qtd">
                    <input inputMode="decimal" autoFocus value={quantidade} placeholder="0" onChange={(e) => setQuantidade(e.target.value)} />
                    {acao === 'contagem' || !item.volumes.length ? <small>{un}</small> : (
                      <select value={fator} onChange={(e) => setFator(Number(e.target.value))}>
                        <option value={1}>{un}</option>
                        {item.volumes.map((v) => <option key={v.nome + v.fator} value={v.fator}>{v.nome} ({qtd(v.fator, porPeso)} {un})</option>)}
                      </select>
                    )}
                  </span>
                </label>
                {acao === 'entrada' && (
                  <label>Custo {fator !== 1 ? `por ${volumeNome}` : `por ${un}`} (opcional)
                    <input inputMode="decimal" value={custo} placeholder="R$" onChange={(e) => setCusto(e.target.value)} />
                  </label>
                )}
              </div>
              <label>Observação (opcional)<input value={obs} placeholder={acao === 'entrada' ? 'Ex.: Ceasa, fornecedor' : 'Ex.: estragou'} onChange={(e) => setObs(e.target.value)} /></label>
              {total != null && total > 0 && fator !== 1 && acao !== 'contagem' && <p className="suave pequeno">= {fmtQtd(total, porPeso)}</p>}
              {acao === 'contagem' && total != null && <p className="suave pequeno">Diferença: {total - item.estoque_atual >= 0 ? '+' : ''}{fmtQtd(total - item.estoque_atual, porPeso)}</p>}
              {erro && <p className="adm-erro">{erro}</p>}
              <button className="adm-botao" disabled={salvando}>{salvando ? 'Salvando…' : `Lançar ${ACOES.find((a) => a.id === acao)!.nome.toLowerCase()}`}</button>
            </form>
          )}

          <h3>Alerta e controle</h3>
          <div className="mov-linha">
            <label>Avisar quando ficar abaixo de
              <span className="campo-qtd"><input inputMode="decimal" value={minimo} placeholder="sem alerta" onChange={(e) => setMinimo(e.target.value)} /><small>{un}</small></span>
            </label>
            <label className="adm-check"><input type="checkbox" checked={controla} onChange={(e) => setControla(e.target.checked)} /> Controlar o estoque deste item</label>
          </div>
          {configMudou && <button type="button" className="adm-botao secundario" onClick={() => void salvarConfig()}>Salvar alerta e controle</button>}
          {item.volumes.length > 0 && (
            <p className="suave pequeno">Volumes que baixam deste item: {item.volumes.map((v) => `${v.nome} = ${fmtQtd(v.fator, porPeso)}`).join(' · ')}</p>
          )}
          {item.custo != null && <p className="suave pequeno">Custo cadastrado: {brl(item.custo)} por {un}</p>}

          <h3>Histórico</h3>
          {movs == null ? <p className="suave">Carregando…</p> : <TabelaMovimentos movs={movs} porPeso={porPeso} />}
        </div>
      </div>
    </div>
  )
}
