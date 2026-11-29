// Produtos e fotos: a grade como o PDV mostra, com filtro "Sem foto" para completar as que faltam.
// Arrastar uma imagem em cima do quadro já troca a foto; clicar abre a edição.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { brl, semAcento } from '../lib/util'
import { apagarFotoAntiga, enviarFoto, imagemDe } from './foto'
import { ProdutoEditor } from './ProdutoEditor'
import type { CategoriaAdm, ProdutoAdm, VarianteAdm } from './tipos'

type Filtro = 'ativos' | 'sem-foto' | 'inativos' | 'todos'

export function Produtos() {
  const [categorias, setCategorias] = useState<CategoriaAdm[]>([])
  const [produtos, setProdutos] = useState<ProdutoAdm[]>([])
  const [variantes, setVariantes] = useState<VarianteAdm[]>([])
  const [erro, setErro] = useState('')
  const [carregando, setCarregando] = useState(true)
  const [busca, setBusca] = useState('')
  const [categoria, setCategoria] = useState('')
  const [filtro, setFiltro] = useState<Filtro>('ativos')
  const [aberto, setAberto] = useState<ProdutoAdm | 'novo' | null>(null)
  const [enviando, setEnviando] = useState<Set<string>>(new Set())
  const [aviso, setAviso] = useState('')
  const [versao, setVersao] = useState(0) // remonta o editor depois de salvar

  const carregar = useCallback(async () => {
    const [c, p, v] = await Promise.all([
      supabase.from('categorias').select('id, nome, ordem').order('ordem').order('nome'),
      supabase.from('produtos').select('id, nome, categoria_id, descricao, vendido_por, imagem_url, ativo, opcao1_nome').order('nome'),
      supabase.from('variantes').select('id, produto_id, opcao1_valor, sku, preco, vendido_por, ativo, ordem').order('ordem'),
    ])
    const e = [c, p, v].find((r) => r.error)?.error
    if (e) { setErro(e.message); setCarregando(false); return }
    setCategorias(c.data!)
    setProdutos(p.data! as ProdutoAdm[])
    setVariantes(v.data!.map((x) => ({ ...x, preco: x.preco == null ? null : Number(x.preco) })) as VarianteAdm[])
    setErro(''); setCarregando(false)
  }, [])
  useEffect(() => { void carregar() }, [carregar])

  const variantesDe = useMemo(() => {
    const m = new Map<string, VarianteAdm[]>()
    for (const v of variantes) m.set(v.produto_id, [...(m.get(v.produto_id) ?? []), v])
    return m
  }, [variantes])
  const nomeCategoria = useMemo(() => new Map(categorias.map((c) => [c.id, c.nome])), [categorias])

  const semFoto = produtos.filter((p) => p.ativo && !p.imagem_url).length
  const inativos = produtos.filter((p) => !p.ativo).length
  const visiveis = useMemo(() => {
    const b = semAcento(busca.trim())
    return produtos.filter((p) =>
      (filtro === 'todos' || (filtro === 'inativos' ? !p.ativo : p.ativo && (filtro === 'ativos' || !p.imagem_url))) &&
      (!categoria || p.categoria_id === categoria) &&
      (!b || semAcento(p.nome).includes(b)))
  }, [produtos, busca, categoria, filtro])

  function mostrar(msg: string) { setAviso(msg); window.setTimeout(() => setAviso((a) => (a === msg ? '' : a)), 3500) }

  async function trocarFoto(p: ProdutoAdm, arquivo: Blob) {
    setEnviando((s) => new Set(s).add(p.id))
    try {
      const url = await enviarFoto(p.id, arquivo)
      const { error } = await supabase.from('produtos').update({ imagem_url: url }).eq('id', p.id)
      if (error) throw new Error(error.message)
      await apagarFotoAntiga(p.imagem_url)
      setProdutos((l) => l.map((x) => (x.id === p.id ? { ...x, imagem_url: url } : x)))
      setAberto((a) => (a && a !== 'novo' && a.id === p.id ? { ...a, imagem_url: url } : a))
      mostrar(`Foto de ${p.nome} salva.`)
    } catch (e) {
      mostrar(`Não salvou a foto de ${p.nome}: ${(e as Error).message}`)
    } finally {
      setEnviando((s) => { const n = new Set(s); n.delete(p.id); return n })
    }
  }

  async function tirarFoto(p: ProdutoAdm) {
    const { error } = await supabase.from('produtos').update({ imagem_url: null }).eq('id', p.id)
    if (error) { mostrar(error.message); return }
    await apagarFotoAntiga(p.imagem_url)
    setProdutos((l) => l.map((x) => (x.id === p.id ? { ...x, imagem_url: null } : x)))
    setAberto((a) => (a && a !== 'novo' && a.id === p.id ? { ...a, imagem_url: null } : a))
  }

  function faixaPreco(id: string) {
    const ps = (variantesDe.get(id) ?? []).filter((v) => v.ativo && v.preco != null).map((v) => v.preco!)
    if (!ps.length) return 'preço na hora'
    const min = Math.min(...ps), max = Math.max(...ps)
    return min === max ? brl(min) : `${brl(min)} a ${brl(max)}`
  }

  return (
    <section>
      <header className="adm-topo">
        <div>
          <h1>Produtos e fotos</h1>
          <p className="suave">{produtos.filter((p) => p.ativo).length} produtos ativos · {semFoto ? `${semFoto} sem foto` : 'todos com foto'}</p>
        </div>
        <button className="adm-botao" onClick={() => setAberto('novo')}>+ Novo produto</button>
      </header>

      <p className="adm-dica">Para trocar uma foto, arraste a imagem do computador em cima do quadro do produto, ou clique no produto e cole com Ctrl+V. A foto aparece nos celulares na próxima atualização do catálogo.</p>

      <div className="adm-filtros">
        <input type="search" placeholder="Buscar produto" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <select value={categoria} onChange={(e) => setCategoria(e.target.value)}>
          <option value="">Todas as categorias</option>
          {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
        <div className="adm-abas" role="tablist">
          {([['ativos', 'Ativos'], ['sem-foto', `Sem foto (${semFoto})`], ['inativos', `Inativos (${inativos})`], ['todos', 'Todos']] as [Filtro, string][]).map(([f, nome]) => (
            <button key={f} role="tab" aria-selected={filtro === f} className={filtro === f ? 'ativo' : ''} onClick={() => setFiltro(f)}>{nome}</button>
          ))}
        </div>
      </div>

      {erro && <p className="adm-erro">Não foi possível carregar os produtos: {erro}</p>}
      {carregando && <p className="suave">Carregando…</p>}

      <div className="adm-grade">
        {visiveis.map((p) => (
          <CartaoProduto key={p.id} produto={p} enviando={enviando.has(p.id)}
            categoria={p.categoria_id ? nomeCategoria.get(p.categoria_id) : undefined}
            preco={faixaPreco(p.id)} variacoes={(variantesDe.get(p.id) ?? []).length}
            onAbrir={() => setAberto(p)} onSoltar={(f) => void trocarFoto(p, f)} />
        ))}
        {!carregando && !visiveis.length && <p className="suave">Nenhum produto neste filtro.</p>}
      </div>

      {aberto && (
        <ProdutoEditor
          key={`${aberto === 'novo' ? 'novo' : aberto.id}-${versao}`}
          produto={aberto === 'novo' ? null : aberto}
          variantes={aberto === 'novo' ? [] : variantesDe.get(aberto.id) ?? []}
          categorias={categorias}
          enviandoFoto={aberto !== 'novo' && enviando.has(aberto.id)}
          onFoto={(f) => aberto !== 'novo' && void trocarFoto(aberto, f)}
          onTirarFoto={() => aberto !== 'novo' && void tirarFoto(aberto)}
          onFechar={() => setAberto(null)}
          onSalvo={async (p, msg) => { await carregar(); setAberto(p); setVersao((x) => x + 1); mostrar(msg) }} />
      )}

      {aviso && <div className="adm-aviso" role="status">{aviso}</div>}
    </section>
  )
}

function CartaoProduto({ produto: p, categoria, preco, variacoes, enviando, onAbrir, onSoltar }: {
  produto: ProdutoAdm; categoria?: string; preco: string; variacoes: number; enviando: boolean
  onAbrir: () => void; onSoltar: (f: File) => void
}) {
  const [sobre, setSobre] = useState(false)
  return (
    <button className={`adm-produto${sobre ? ' sobre' : ''}${p.ativo ? '' : ' inativo'}`} onClick={onAbrir}
      onDragOver={(e) => { e.preventDefault(); setSobre(true) }}
      onDragLeave={() => setSobre(false)}
      onDrop={(e) => { e.preventDefault(); setSobre(false); const f = imagemDe(e.dataTransfer); if (f) onSoltar(f) }}>
      <span className="foto">
        {p.imagem_url ? <img src={p.imagem_url} alt="" loading="lazy" /> : <span className="sem-foto">Sem foto<small>arraste uma imagem aqui</small></span>}
        {enviando && <span className="enviando">Enviando…</span>}
      </span>
      <span className="info">
        <b>{p.nome}</b>
        <small>{[categoria, p.vendido_por === 'peso' ? 'por kg' : 'por unidade', variacoes > 1 ? `${variacoes} variações` : null].filter(Boolean).join(' · ')}</small>
        <small className="preco">{preco}</small>
      </span>
    </button>
  )
}
