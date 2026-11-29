// Edição de um produto: foto (arrastar, colar ou escolher arquivo), nome, categoria, preços e variações.
import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { VendidoPor } from '../lib/tipos'
import { lerNumero } from '../lib/util'
import { imagemDe } from './foto'
import type { CategoriaAdm, ProdutoAdm, VarianteAdm } from './tipos'

interface Linha { id: string; nova: boolean; opcao1_valor: string; preco: string; vendido_por: VendidoPor; ativo: boolean }

const precoTexto = (v: number | null) => (v == null ? '' : v.toFixed(2).replace('.', ','))

export function ProdutoEditor({ produto, variantes, categorias, enviandoFoto, onFoto, onTirarFoto, onFechar, onSalvo }: {
  produto: ProdutoAdm | null
  variantes: VarianteAdm[]
  categorias: CategoriaAdm[]
  enviandoFoto: boolean
  onFoto: (f: File) => void
  onTirarFoto: () => void
  onFechar: () => void
  onSalvo: (p: ProdutoAdm, msg: string) => Promise<void>
}) {
  const novo = !produto
  const [nome, setNome] = useState(produto?.nome ?? '')
  const [categoriaId, setCategoriaId] = useState(produto?.categoria_id ?? '')
  const [vendidoPor, setVendidoPor] = useState<VendidoPor>(produto?.vendido_por ?? 'peso')
  const [ativo, setAtivo] = useState(produto?.ativo ?? true)
  const [opcaoNome, setOpcaoNome] = useState(produto?.opcao1_nome ?? '')
  const [linhas, setLinhas] = useState<Linha[]>(() => variantes.length
    ? variantes.map((v) => ({ id: v.id, nova: false, opcao1_valor: v.opcao1_valor ?? '', preco: precoTexto(v.preco), vendido_por: v.vendido_por, ativo: v.ativo }))
    : [{ id: crypto.randomUUID(), nova: true, opcao1_valor: '', preco: '', vendido_por: 'peso', ativo: true }])
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [sobre, setSobre] = useState(false)
  const arquivo = useRef<HTMLInputElement>(null)

  // Ctrl+V com uma imagem copiada (do Google Imagens, WhatsApp Web, print...) troca a foto
  useEffect(() => {
    if (novo) return
    const colar = (e: ClipboardEvent) => { const f = imagemDe(e.clipboardData); if (f) { e.preventDefault(); onFoto(f) } }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onFechar() }
    window.addEventListener('paste', colar)
    window.addEventListener('keydown', esc)
    return () => { window.removeEventListener('paste', colar); window.removeEventListener('keydown', esc) }
  }, [novo, onFoto, onFechar])

  const varias = linhas.length > 1 || !!opcaoNome.trim()
  const mudarLinha = (id: string, m: Partial<Linha>) => setLinhas((l) => l.map((x) => (x.id === id ? { ...x, ...m } : x)))

  async function salvar(ev: React.FormEvent) {
    ev.preventDefault()
    setErro('')
    if (!nome.trim()) { setErro('Dê um nome ao produto.'); return }
    const precos = linhas.map((l) => (l.preco.trim() ? lerNumero(l.preco) : null))
    if (precos.some((p, i) => linhas[i].preco.trim() && (p == null || p < 0))) { setErro('Confira os preços (ex.: 7,99).'); return }
    if (varias && linhas.some((l) => !l.opcao1_valor.trim())) { setErro('Dê um nome a cada variação (ex.: Kg, Caixa, Saco 25 kg).'); return }

    setSalvando(true)
    const dados = {
      nome: nome.trim(), categoria_id: categoriaId || null, vendido_por: vendidoPor, ativo,
      opcao1_nome: varias ? (opcaoNome.trim() || 'Opção') : null,
    }
    const r = novo
      ? await supabase.from('produtos').insert(dados).select('id, nome, categoria_id, descricao, vendido_por, imagem_url, ativo, opcao1_nome').single()
      : await supabase.from('produtos').update(dados).eq('id', produto.id).select('id, nome, categoria_id, descricao, vendido_por, imagem_url, ativo, opcao1_nome').single()
    if (r.error) { setSalvando(false); setErro(r.error.message); return }
    const salvo = r.data as ProdutoAdm

    const { error } = await supabase.from('variantes').upsert(linhas.map((l, i) => ({
      id: l.id, produto_id: salvo.id, opcao1_valor: varias ? l.opcao1_valor.trim() : null,
      preco: precos[i], vendido_por: varias ? l.vendido_por : vendidoPor, ativo: l.ativo, ordem: i,
    })))
    setSalvando(false)
    if (error) { setErro(`Produto salvo, mas os preços não: ${error.message}`); return }
    await onSalvo(salvo, novo ? `${salvo.nome} criado. Agora coloque a foto.` : `${salvo.nome} salvo.`)
  }

  return (
    <div className="adm-modal" onMouseDown={(e) => { if (e.target === e.currentTarget) onFechar() }}>
      <form className="adm-painel" onSubmit={salvar}>
        <header>
          <h2>{novo ? 'Novo produto' : produto.nome}</h2>
          <button type="button" className="adm-fechar" onClick={onFechar} aria-label="Fechar">✕</button>
        </header>

        <div className="adm-painel-corpo">
          {!novo && (
            <div className={`adm-foto${sobre ? ' sobre' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setSobre(true) }}
              onDragLeave={() => setSobre(false)}
              onDrop={(e) => { e.preventDefault(); setSobre(false); const f = imagemDe(e.dataTransfer); if (f) onFoto(f) }}>
              <div className="quadro">
                {produto.imagem_url ? <img src={produto.imagem_url} alt="" /> : <span className="sem-foto">Sem foto</span>}
                {enviandoFoto && <span className="enviando">Enviando…</span>}
              </div>
              <div className="acoes-foto">
                <p>Arraste uma imagem aqui, cole com <kbd>Ctrl</kbd>+<kbd>V</kbd> ou</p>
                <button type="button" className="adm-botao secundario" onClick={() => arquivo.current?.click()}>Escolher arquivo</button>
                {produto.imagem_url && <button type="button" className="adm-link perigo" onClick={onTirarFoto}>Tirar a foto</button>}
                <small className="suave">A foto é cortada em quadrado no centro, como aparece no celular.</small>
                <input ref={arquivo} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onFoto(f); e.target.value = '' }} />
              </div>
            </div>
          )}

          <div className="adm-campos">
            <label className="largo">Nome<input value={nome} onChange={(e) => setNome(e.target.value)} autoFocus={novo} /></label>
            <label>Categoria
              <select value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)}>
                <option value="">Sem categoria</option>
                {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </label>
            <label>Vendido por
              <select value={vendidoPor} onChange={(e) => setVendidoPor(e.target.value as VendidoPor)}>
                <option value="peso">Peso (kg)</option>
                <option value="unidade">Unidade</option>
              </select>
            </label>
            <label className="adm-check"><input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} /> Aparece no PDV</label>
          </div>

          <h3>{varias ? 'Variações e preços' : 'Preço'}</h3>
          {varias && <label className="adm-opcao">Nome da opção<input value={opcaoNome} placeholder="Ex.: Volume" onChange={(e) => setOpcaoNome(e.target.value)} /></label>}
          <table className="adm-tabela">
            <thead>
              <tr>
                {varias && <th>Variação</th>}
                <th>Preço (R$)</th>
                {varias && <th>Vendido por</th>}
                {varias && <th>Ativa</th>}
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.id} className={l.ativo ? '' : 'inativo'}>
                  {varias && <td><input value={l.opcao1_valor} placeholder="Ex.: Caixa" onChange={(e) => mudarLinha(l.id, { opcao1_valor: e.target.value })} /></td>}
                  <td><input inputMode="decimal" value={l.preco} placeholder="na hora" onChange={(e) => mudarLinha(l.id, { preco: e.target.value })} /></td>
                  {varias && <td>
                    <select value={l.vendido_por} onChange={(e) => mudarLinha(l.id, { vendido_por: e.target.value as VendidoPor })}>
                      <option value="peso">kg</option><option value="unidade">unidade</option>
                    </select>
                  </td>}
                  {varias && <td className="centro">
                    {l.nova
                      ? <button type="button" className="adm-link perigo" onClick={() => setLinhas((x) => x.filter((y) => y.id !== l.id))}>Tirar</button>
                      : <input type="checkbox" checked={l.ativo} onChange={(e) => mudarLinha(l.id, { ativo: e.target.checked })} />}
                  </td>}
                </tr>
              ))}
            </tbody>
          </table>
          <button type="button" className="adm-link" onClick={() => setLinhas((l) => [...l, { id: crypto.randomUUID(), nova: true, opcao1_valor: '', preco: '', vendido_por: vendidoPor, ativo: true }])}>
            + Adicionar variação
          </button>
          <p className="suave pequeno">Preço vazio = o funcionário digita o preço na hora da venda. Preço por kg quando vendido por peso.</p>
        </div>

        <footer>
          {erro && <p className="adm-erro">{erro}</p>}
          <button type="button" className="adm-botao secundario" onClick={onFechar}>Fechar</button>
          <button className="adm-botao" disabled={salvando}>{salvando ? 'Salvando…' : novo ? 'Criar produto' : 'Salvar'}</button>
        </footer>
      </form>
    </div>
  )
}
