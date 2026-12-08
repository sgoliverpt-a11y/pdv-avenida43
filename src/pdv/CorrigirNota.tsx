// Corrigir nota no celular: mudar quantidade/preço, tirar ou incluir item, ou excluir a nota.
// Precisa de internet: o servidor acerta o fiado e o estoque e guarda quem fez e o motivo.
import { useEffect, useMemo, useState } from 'react'
import { dbLocal } from '../lib/db-local'
import {
  carregarNota, excluirNota, resumoMudancas, salvarNota, totalLinha,
  type LinhaNota, type Nota, type ProdutoEscolha,
} from '../lib/corrigir-nota'
import type { Funcionario } from '../lib/tipos'
import { brl, dataHora, lerNumero, numeroVenda, semAcento } from '../lib/util'

const num = (v: number, peso: boolean) => (peso ? v.toFixed(3) : String(+v.toFixed(3))).replace('.', ',')

async function produtosLocais(): Promise<ProdutoEscolha[]> {
  const [prods, vars] = await Promise.all([dbLocal.produtos.toArray(), dbLocal.variantes.toArray()])
  const nome = new Map(prods.filter((p) => p.ativo).map((p) => [p.id, p.nome]))
  return vars.filter((v) => v.ativo && nome.has(v.produto_id)).map((v) => {
    const descricao = [nome.get(v.produto_id), [v.opcao1_valor, v.opcao2_valor, v.opcao3_valor].filter(Boolean).join(' / ')].filter(Boolean).join(' ')
    return { variante_id: v.id, descricao, vendido_por: v.vendido_por, preco: v.preco, busca: semAcento(descricao) }
  }).sort((a, b) => a.descricao.localeCompare(b.descricao, 'pt-BR'))
}

export function CorrigirNota({ vendaId, funcionario, onVoltar, onMudou }: {
  vendaId: string; funcionario: Funcionario; onVoltar: () => void; onMudou: (msg: string) => void
}) {
  const [nota, setNota] = useState<Nota | null>(null)
  const [itens, setItens] = useState<LinhaNota[]>([])
  const [campos, setCampos] = useState<Record<string, { q: string; p: string }>>({})
  const [produtos, setProdutos] = useState<ProdutoEscolha[]>([])
  const [busca, setBusca] = useState('')
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [confirmar, setConfirmar] = useState<'salvar' | 'excluir' | null>(null)

  useEffect(() => {
    carregarNota(vendaId).then((n) => {
      setNota(n); setItens(n.itens)
      setCampos(Object.fromEntries(n.itens.map((i) => [i.chave, { q: num(i.quantidade, i.vendido_por === 'peso'), p: i.preco_unitario.toFixed(2).replace('.', ',') }])))
    }).catch((e: Error) => setErro(e.message))
    void produtosLocais().then(setProdutos)
  }, [vendaId])

  const editados = useMemo(() => itens.map((i) => {
    const c = campos[i.chave]
    return { ...i, quantidade: lerNumero(c?.q ?? '') ?? NaN, preco_unitario: lerNumero(c?.p ?? '') ?? NaN }
  }), [itens, campos])
  const invalido = editados.find((i) => !(i.quantidade > 0) || !(i.preco_unitario >= 0))
  const novoTotal = invalido ? 0 : editados.reduce((t, i) => t + totalLinha(i), 0)
  const mudancas = nota && !invalido ? resumoMudancas(nota.itens, editados) : []
  const achados = useMemo(() => {
    const b = semAcento(busca.trim())
    return b.length < 2 ? [] : produtos.filter((p) => p.busca.includes(b)).slice(0, 6)
  }, [busca, produtos])

  function mudar(chave: string, campo: 'q' | 'p', valor: string) { setCampos((c) => ({ ...c, [chave]: { ...c[chave], [campo]: valor } })); setConfirmar(null) }
  function tirar(chave: string) { setItens((l) => l.filter((i) => i.chave !== chave)); setConfirmar(null) }
  function incluir(p: ProdutoEscolha) {
    const chave = 'novo-' + crypto.randomUUID()
    setItens((l) => [...l, { chave, variante_id: p.variante_id, descricao: p.descricao, vendido_por: p.vendido_por, quantidade: 1, preco_unitario: p.preco ?? 0, desconto: 0 }])
    setCampos((c) => ({ ...c, [chave]: { q: '', p: (p.preco ?? 0).toFixed(2).replace('.', ',') } }))
    setBusca(''); setConfirmar(null)
  }
  function pedir(acao: 'salvar' | 'excluir') {
    setErro('')
    if (!motivo.trim()) { setErro('Escreva o motivo da correção.'); return }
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
    const func = { id: funcionario.id, nome: funcionario.nome }
    try {
      if (confirmar === 'excluir') { await excluirNota(nota.id, motivo.trim(), func); onMudou(`Nota ${n} excluída.`) }
      else { const t = await salvarNota(nota.id, editados, motivo.trim(), func); onMudou(`Nota ${n} corrigida: ${brl(t)}.`) }
    } catch (e) { setErro((e as Error).message); setSalvando(false) }
  }

  const n = nota ? numeroVenda(nota.dispositivo_id, nota.numero_local) : ''
  return (
    <div className="pdv">
      <header className="barra">
        <button className="icone" onClick={onVoltar} aria-label="Voltar">←</button>
        <span className="titulo">Corrigir nota {n}</span>
        <span />
      </header>
      <div className="cobranca">
        {!nota ? <p className={erro ? 'erro centro' : 'suave centro'}>{erro || 'Carregando…'}</p>
          : nota.status !== 'concluida' ? <p className="erro centro">Esta nota já foi excluída.</p> : <>
          <p className="suave">{nota.cliente_nome || 'Sem cliente'} · {dataHora(nota.criada_em)}</p>
          <section className="cartao">
            {editados.map((i) => {
              const peso = i.vendido_por === 'peso'
              const c = campos[i.chave]
              return (
                <div key={i.chave} className="linha-nota">
                  <div className="total-geral"><b>{i.descricao}</b><button className="link-perigo" onClick={() => tirar(i.chave)}>tirar</button></div>
                  <div className="linha-nota-campos">
                    <label>{peso ? 'Kg' : 'Qtd'}<input inputMode="decimal" value={c.q} placeholder={peso ? '0,000' : '0'} onChange={(e) => mudar(i.chave, 'q', e.target.value)} /></label>
                    <label>Preço R$<input inputMode="decimal" value={c.p} onChange={(e) => mudar(i.chave, 'p', e.target.value)} /></label>
                    <span className="linha-nota-total">{i.quantidade > 0 && i.preco_unitario >= 0 ? brl(totalLinha(i)) : '—'}</span>
                  </div>
                </div>
              )
            })}
            {!editados.length && <p className="suave">Nenhum item.</p>}
          </section>
          <input placeholder="Incluir produto que faltou" value={busca} onChange={(e) => setBusca(e.target.value)} />
          {achados.length > 0 && (
            <ul className="itens lista">{achados.map((p) => (
              <li key={p.variante_id}><button className="item" onClick={() => incluir(p)}><span>{p.descricao}</span><small>{p.preco != null ? brl(p.preco) : ''}</small></button></li>
            ))}</ul>
          )}
          <div className="total-geral"><span>Total antes</span><span>{brl(nota.total)}</span></div>
          <div className="total-geral grande-total"><span>Total corrigido</span><b>{invalido ? '—' : brl(novoTotal)}</b></div>
          <input placeholder="Motivo (ex.: pesou errado)" value={motivo} onChange={(e) => { setMotivo(e.target.value); setConfirmar(null) }} />
          {erro && <p className="erro">{erro}</p>}
          {confirmar === 'salvar' && <div className="cartao aviso-nota"><b>Salvar a correção?</b><span>O fiado desta nota passa de {brl(nota.total)} para {brl(novoTotal)} e o estoque é acertado.</span>{mudancas.map((m, k) => <small key={k}>• {m}</small>)}</div>}
          {confirmar === 'excluir' && <div className="cartao aviso-nota"><b>Excluir a nota {n}?</b><span>Sai do fiado ({brl(nota.total)}) e os itens voltam para o estoque.</span></div>}
          <div className="grade-botoes dupla">
            {confirmar ? <>
              <button className="botao secundario" disabled={salvando} onClick={() => setConfirmar(null)}>Voltar</button>
              <button className={confirmar === 'excluir' ? 'botao perigo' : 'botao'} disabled={salvando} onClick={executar}>{salvando ? 'Salvando…' : confirmar === 'excluir' ? 'Sim, excluir' : 'Sim, salvar'}</button>
            </> : <>
              <button className="botao perigo" onClick={() => pedir('excluir')}>Excluir nota</button>
              <button className="botao" onClick={() => pedir('salvar')}>Salvar correção</button>
            </>}
          </div>
        </>}
      </div>
    </div>
  )
}
