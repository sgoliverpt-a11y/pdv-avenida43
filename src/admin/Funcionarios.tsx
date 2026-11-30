// Funcionários: os nomes que aparecem em "Quem está vendendo?" nos celulares.
// A loja usa um PIN único (1234) para todos; aqui só se cadastra, renomeia e ativa/desativa.
import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { brl, dataHora } from '../lib/util'
import { todasAsPaginas } from './paginar'

interface Func { id: string; nome: string; papel: string; ativo: boolean; vendas30: number; total30: number; ultima: string | null }

async function carregar(): Promise<Func[]> {
  const desde = new Date(Date.now() - 30 * 864e5).toISOString()
  const [f, v] = await Promise.all([
    supabase.from('funcionarios').select('id, nome, papel, ativo').order('nome'),
    todasAsPaginas<{ funcionario_id: string | null; total: number; criada_em: string }>((a, b) => supabase.from('vendas')
      .select('funcionario_id, total, criada_em').eq('status', 'concluida').eq('tipo', 'venda').gte('criada_em', desde).order('id').range(a, b)),
  ])
  if (f.error) throw new Error(f.error.message)
  const st = new Map<string, { n: number; t: number; u: string | null }>()
  for (const x of v) {
    if (!x.funcionario_id) continue
    const s = st.get(x.funcionario_id) ?? { n: 0, t: 0, u: null }
    s.n++; s.t += Number(x.total); if (!s.u || x.criada_em > s.u) s.u = x.criada_em
    st.set(x.funcionario_id, s)
  }
  return f.data.map((x) => ({ ...x, vendas30: st.get(x.id)?.n ?? 0, total30: st.get(x.id)?.t ?? 0, ultima: st.get(x.id)?.u ?? null }))
}

export function Funcionarios() {
  const [lista, setLista] = useState<Func[] | null>(null)
  const [erro, setErro] = useState('')
  const [editando, setEditando] = useState<string | null>(null)  // id ou 'novo'
  const [nome, setNome] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [aviso, setAviso] = useState('')

  const recarregar = useCallback(async () => {
    try { setLista(await carregar()); setErro('') } catch (e) { setErro((e as Error).message) }
  }, [])
  useEffect(() => { void recarregar() }, [recarregar])
  function mostrar(msg: string) { setAviso(msg); window.setTimeout(() => setAviso((a) => (a === msg ? '' : a)), 3500) }

  async function salvar(ev: React.FormEvent) {
    ev.preventDefault()
    const n = nome.trim()
    if (!n) { setErro('Digite o nome.'); return }
    if (lista?.some((f) => f.id !== editando && f.nome.toLowerCase() === n.toLowerCase())) { setErro(`Já existe ${n}.`); return }
    setSalvando(true); setErro('')
    const r = editando === 'novo'
      ? await supabase.from('funcionarios').insert({ nome: n })
      : await supabase.from('funcionarios').update({ nome: n }).eq('id', editando!)
    setSalvando(false)
    if (r.error) { setErro(r.error.message); return }
    setEditando(null); setNome('')
    await recarregar(); mostrar(editando === 'novo' ? `${n} cadastrado.` : `${n} salvo.`)
  }

  async function alternar(f: Func) {
    const { error } = await supabase.from('funcionarios').update({ ativo: !f.ativo }).eq('id', f.id)
    if (error) { setErro(error.message); return }
    await recarregar(); mostrar(f.ativo ? `${f.nome} não aparece mais nos celulares.` : `${f.nome} voltou a aparecer nos celulares.`)
  }

  return (
    <section>
      <header className="adm-topo">
        <div>
          <h1>Funcionários</h1>
          <p className="suave">Nomes que aparecem em "Quem está vendendo?" nos celulares. O PIN é o mesmo para todos (1234).</p>
        </div>
        <button className="adm-botao" onClick={() => { setEditando('novo'); setNome(''); setErro('') }}>+ Novo funcionário</button>
      </header>

      {editando === 'novo' && (
        <form className="mov-form linha-form" onSubmit={salvar}>
          <label>Nome<input autoFocus value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Maria" /></label>
          <button className="adm-botao" disabled={salvando}>Cadastrar</button>
          <button type="button" className="adm-botao secundario" onClick={() => setEditando(null)}>Cancelar</button>
        </form>
      )}
      {erro && <p className="adm-erro">{erro}</p>}
      {lista == null && !erro ? <p className="suave">Carregando…</p> : (
        <table className="adm-lista" style={{ marginTop: 16 }}>
          <thead><tr><th>Nome</th><th className="num">Vendas (30 dias)</th><th className="num">Total (30 dias)</th><th>Última venda</th><th>Situação</th><th /></tr></thead>
          <tbody>
            {(lista ?? []).map((f) => (
              <tr key={f.id} className={f.ativo ? '' : 'riscado'}>
                <td>{editando === f.id ? (
                  <form className="linha-form" onSubmit={salvar}>
                    <input autoFocus value={nome} onChange={(e) => setNome(e.target.value)} />
                    <button className="adm-botao" disabled={salvando}>Salvar</button>
                    <button type="button" className="adm-link" onClick={() => setEditando(null)}>cancelar</button>
                  </form>
                ) : <b>{f.nome}</b>}</td>
                <td className="num">{f.vendas30 || ''}</td>
                <td className="num nowrap">{f.total30 ? brl(f.total30) : ''}</td>
                <td className="suave nowrap">{f.ultima ? dataHora(f.ultima) : ''}</td>
                <td>{f.ativo ? <span className="tipo-mov t-entrada">ativo</span> : <span className="tipo-mov">desativado</span>}</td>
                <td className="num nowrap">
                  {editando !== f.id && <button className="adm-link" onClick={() => { setEditando(f.id); setNome(f.nome); setErro('') }}>renomear</button>}
                  {' · '}
                  <button className={`adm-link${f.ativo ? ' perigo' : ''}`} onClick={() => void alternar(f)}>{f.ativo ? 'desativar' : 'ativar'}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="suave pequeno">Desativar tira o nome dos celulares, mas as vendas antigas continuam com o nome dele. Os celulares pegam a mudança na próxima atualização do catálogo.</p>
      {aviso && <div className="adm-aviso" role="status">{aviso}</div>}
    </section>
  )
}
