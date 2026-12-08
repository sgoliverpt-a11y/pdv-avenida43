// Corrigir uma nota lançada errado: mudar quantidade/preço, tirar ou incluir itens, ou excluir a nota.
// O servidor acerta o fiado e o estoque e guarda quem fez e o motivo (venda_alteracoes).
import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { brl, dataHora, lerNumero, numeroVenda, semAcento } from '../lib/util'
import {
  alteracoesNota, carregarNota, excluirNota, resumoMudancas, salvarNota, totalLinha,
  type Alteracao, type LinhaNota, type Nota, type ProdutoEscolha,
} from '../lib/corrigir-nota'

const BACK_OFFICE = { id: null, nome: 'Back office' }
const num = (v: number, peso: boolean) => (peso ? v.toFixed(3) : String(+v.toFixed(3))).replace('.', ',')

async function carregarProdutos(): Promise<ProdutoEscolha[]> {
  const [p, v] = await Promise.all([
    supabase.from('produtos').select('id, nome, ativo'),
    supabase.from('variantes').select('id, produto_id, opcao1_valor, opcao2_valor, opcao3_valor, preco, vendido_por, ativo, ordem').order('ordem'),
  ])
  if (p.error || v.error) return []
  const prods = new Map(p.data.filter((x) => x.ativo).map((x) => [x.id, x.nome as string]))
  return v.data.filter((x) => x.ativo && prods.has(x.produto_id)).map((x) => {
    const descricao = [prods.get(x.produto_id), [x.opcao1_valor, x.opcao2_valor, x.opcao3_valor].filter(Boolean).join(' / ')].filter(Boolean).join(' ')
    return { variante_id: x.id, descricao, vendido_por: x.vendido_por, preco: x.preco == null ? null : Number(x.preco), busca: semAcento(descricao) }
  }).sort((a, b) => a.descricao.localeCompare(b.descricao, 'pt-BR'))
}

type Campos = Record<string, { q: string; p: string }>

export function CorrigirNota({ vendaId, onFechar, onMudou }: { vendaId: string; onFechar: () => void; onMudou: (msg: string) => void }) {
  const [nota, setNota] = useState<Nota | null>(null)
  const [itens, setItens] = useState<LinhaNota[]>([])
  const [campos, setCampos] = useState<Campos>({})
  const [historico, setHistorico] = useState<Alteracao[]>([])
  const [produtos, setProdutos] = useState<ProdutoEscolha[]>([])
  const [busca, setBusca] = useState('')
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [confirmar, setConfirmar] = useState<'salvar' | 'excluir' | null>(null)

  useEffect(() => {
    let vivo = true
    carregarNota(vendaId).then((n) => {
      if (!vivo) return
      setNota(n); setItens(n.itens)
      setCampos(Object.fromEntries(n.itens.map((i) => [i.chave, { q: num(i.quantidade, i.vendido_por === 'peso'), p: i.preco_unitario.toFixed(2).replace('.', ',') }])))
    }).catch((e: Error) => vivo && setErro(e.message))
    void alteracoesNota(vendaId).then((h) => vivo && setHistorico(h))
    void carregarProdutos().then((p) => vivo && setProdutos(p))
    // Esc fecha só este painel, não o de trás
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onFechar() } }
    window.addEventListener('keydown', esc, true)
    return () => { vivo = false; window.removeEventListener('keydown', esc, true) }
  }, [vendaId, onFechar])

  // Itens com os valores digitados aplicados
  const editados = useMemo(() => itens.map((i) => {
    const c = campos[i.chave]
    return { ...i, quantidade: lerNumero(c?.q ?? '') ?? NaN, preco_unitario: lerNumero(c?.p ?? '') ?? NaN }
  }), [itens, campos])
  const invalido = editados.find((i) => !(i.quantidade > 0) || !(i.preco_unitario >= 0))
  const novoTotal = editados.reduce((t, i) => t + (invalido ? 0 : totalLinha(i)), 0)
  const mudancas = nota && !invalido ? resumoMudancas(nota.itens, editados) : []
  const achados = useMemo(() => {
    const b = semAcento(busca.trim())
    return b.length < 2 ? [] : produtos.filter((p) => p.busca.includes(b)).slice(0, 8)
  }, [busca, produtos])

  function mudar(chave: string, campo: 'q' | 'p', valor: string) {
    setCampos((c) => ({ ...c, [chave]: { ...c[chave], [campo]: valor } })); setConfirmar(null)
  }
  function tirar(chave: string) { setItens((l) => l.filter((i) => i.chave !== chave)); setConfirmar(null) }
  function incluir(p: ProdutoEscolha) {
    const chave = 'novo-' + crypto.randomUUID()
    setItens((l) => [...l, { chave, variante_id: p.variante_id, descricao: p.descricao, vendido_por: p.vendido_por, quantidade: 1, preco_unitario: p.preco ?? 0, desconto: 0 }])
    setCampos((c) => ({ ...c, [chave]: { q: '', p: (p.preco ?? 0).toFixed(2).replace('.', ',') } }))
    setBusca(''); setConfirmar(null)
  }

  function pedir(acao: 'salvar' | 'excluir') {
    setErro('')
    if (!motivo.trim()) { setErro('Escreva o motivo da correção (fica no histórico).'); return }
    if (acao === 'salvar') {
      if (!editados.length) { setErro('A nota ficou sem itens. Para apagar tudo, use Excluir nota.'); return }
      if (invalido) { setErro(`Confira a quantidade e o preço de ${invalido.descricao}.`); return }
      if (!mudancas.length) { setErro('Nada foi alterado.'); return }
    }
    setConfirmar(acao)
  }

  async function executar() {
    if (!nota) return
    setSalvando(true); setErro('')
    const n = numeroVenda(nota.dispositivo_id, nota.numero_local)
    try {
      if (confirmar === 'excluir') {
        await excluirNota(nota.id, motivo.trim(), BACK_OFFICE)
        onMudou(`Nota ${n} excluída. Saiu do fiado e os itens voltaram ao estoque.`)
      } else {
        const t = await salvarNota(nota.id, editados, motivo.trim(), BACK_OFFICE)
        onMudou(`Nota ${n} corrigida. Novo total ${brl(t)}; fiado e estoque acertados.`)
      }
    } catch (e) { setErro((e as Error).message); setSalvando(false) }
  }

  const n = nota ? numeroVenda(nota.dispositivo_id, nota.numero_local) : ''
  const podeMexer = nota?.status === 'concluida' && nota.tipo === 'venda'
  return (
    <div className="adm-modal" onMouseDown={(e) => { if (e.target === e.currentTarget) onFechar() }}>
      <div className="adm-painel">
        <header>
          <div>
            <h2>Corrigir nota {n}</h2>
            {nota && <p className="suave pequeno sem-margem">{nota.cliente_nome || 'Sem cliente'} · {dataHora(nota.criada_em)} · total atual {brl(nota.total)}</p>}
          </div>
          <button type="button" className="adm-fechar" onClick={onFechar} aria-label="Fechar">✕</button>
        </header>
        <div className="adm-painel-corpo">
          {!nota ? <p className={erro ? 'adm-erro' : 'suave'}>{erro || 'Carregando…'}</p> : !podeMexer ? (
            <p className="adm-erro">Esta nota {nota.status === 'cancelada' ? 'já foi excluída' : 'é uma devolução'} e não pode ser corrigida.</p>
          ) : <>
            <table className="adm-lista compacta corrigir">
              <thead><tr><th>Item</th><th className="num">Qtd</th><th className="num">Preço</th><th className="num">Total</th><th /></tr></thead>
              <tbody>
                {editados.map((i) => {
                  const peso = i.vendido_por === 'peso'
                  const c = campos[i.chave]
                  return (
                    <tr key={i.chave}>
                      <td>{i.descricao}</td>
                      <td className="num nowrap"><input className="campo-num" inputMode="decimal" value={c.q} placeholder={peso ? '0,000' : '0'} autoFocus={i.chave.startsWith('novo-')}
                        onChange={(e) => mudar(i.chave, 'q', e.target.value)} /> {peso ? 'kg' : 'un'}</td>
                      <td className="num nowrap">R$ <input className="campo-num" inputMode="decimal" value={c.p} onChange={(e) => mudar(i.chave, 'p', e.target.value)} /></td>
                      <td className="num nowrap">{i.quantidade > 0 && i.preco_unitario >= 0 ? brl(totalLinha(i)) : '—'}</td>
                      <td className="num"><button className="adm-link perigo" title="Tirar este item da nota" onClick={() => tirar(i.chave)}>tirar</button></td>
                    </tr>
                  )
                })}
                {!editados.length && <tr><td colSpan={5} className="suave vazio-tab">Nenhum item. Inclua um produto ou exclua a nota.</td></tr>}
              </tbody>
            </table>

            <div className="incluir-produto">
              <input type="search" placeholder="Incluir produto que faltou (digite o nome)" value={busca} onChange={(e) => setBusca(e.target.value)} />
              {achados.length > 0 && (
                <ul>{achados.map((p) => (
                  <li key={p.variante_id}><button onClick={() => incluir(p)}>{p.descricao} <small className="suave">{p.preco != null ? brl(p.preco) + (p.vendido_por === 'peso' ? '/kg' : '') : 'sem preço'}</small></button></li>
                ))}</ul>
              )}
            </div>

            <dl className="totais">
              <dt>Total antes</dt><dd>{brl(nota.total)}</dd>
              <dt className="forte">Total corrigido</dt><dd className="forte">{invalido ? '—' : brl(novoTotal)}</dd>
            </dl>

            <div className="mov-form">
              <label>Motivo da correção<input value={motivo} placeholder="Ex.: pesou errado, cliente errado, lançou em dobro" onChange={(e) => { setMotivo(e.target.value); setConfirmar(null) }} /></label>
              {erro && <p className="adm-erro">{erro}</p>}
              {confirmar === 'salvar' && (
                <div className="confirmar-nota">
                  <p><b>Salvar a correção?</b> O fiado do cliente passa de {brl(nota.total)} para {brl(novoTotal)} nesta nota e o estoque é acertado.</p>
                  <ul>{mudancas.map((m, k) => <li key={k}>{m}</li>)}</ul>
                </div>
              )}
              {confirmar === 'excluir' && (
                <p className="confirmar-nota"><b>Excluir a nota {n}?</b> Ela sai do fiado e dos relatórios ({brl(nota.total)}) e todos os itens voltam para o estoque. Fica registrada como excluída no histórico.</p>
              )}
              <div className="linha-botoes">
                {confirmar ? <>
                  <button className="adm-botao secundario" disabled={salvando} onClick={() => setConfirmar(null)}>Voltar</button>
                  <button className={`adm-botao${confirmar === 'excluir' ? ' perigo' : ''}`} disabled={salvando} onClick={() => void executar()}>
                    {salvando ? 'Salvando…' : confirmar === 'excluir' ? 'Sim, excluir nota' : 'Sim, salvar correção'}</button>
                </> : <>
                  <button className="adm-botao" onClick={() => pedir('salvar')}>Salvar correção</button>
                  <button className="adm-botao perigo" onClick={() => pedir('excluir')}>Excluir nota</button>
                </>}
              </div>
            </div>
          </>}

          {historico.length > 0 && <>
            <h3>Histórico de correções</h3>
            <table className="adm-lista compacta">
              <tbody>{historico.map((h) => (
                <tr key={h.id}>
                  <td className="nowrap">{dataHora(h.criado_em)}</td>
                  <td>{h.acao === 'exclusao' ? 'Excluída' : `Editada: ${brl(Number(h.antes?.total ?? 0))} → ${brl(Number(h.depois?.total ?? 0))}`}
                    {h.motivo && <small className="suave"> · {h.motivo}</small>}<small className="suave"> · {h.funcionario_nome ?? ''}</small></td>
                </tr>
              ))}</tbody>
            </table>
          </>}
        </div>
      </div>
    </div>
  )
}

