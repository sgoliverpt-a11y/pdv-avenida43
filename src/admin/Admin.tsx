// Back office no PC: entra com a mesma conta da loja usada nos celulares.
import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, NavLink, Route, Routes, useNavigate } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { supabase, supabaseConfigurado } from '../lib/supabase'
import { Produtos } from './Produtos'
import { Estoque } from './Estoque'
import { Recibos } from './Recibos'
import { Clientes } from './Clientes'
import './admin.css'

const MENU: { rota: string; nome: string; pronto?: boolean }[] = [
  { rota: 'produtos', nome: 'Produtos e fotos', pronto: true },
  { rota: 'estoque', nome: 'Estoque', pronto: true },
  { rota: 'clientes', nome: 'Clientes', pronto: true },
  { rota: 'recibos', nome: 'Recibos', pronto: true },
  { rota: 'fiados', nome: 'Fiados' },
  { rota: 'relatorios', nome: 'Relatórios' },
  { rota: 'funcionarios', nome: 'Funcionários' },
  { rota: 'configuracoes', nome: 'Configurações' },
]

export function Admin() {
  const [sessao, setSessao] = useState<Session | null | undefined>(undefined)
  const navegar = useNavigate()

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setSessao(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSessao(s))
    return () => data.subscription.unsubscribe()
  }, [])

  // Alerta de estoque baixo no menu (view estoque_baixo: saldo <= mínimo)
  const [nBaixo, setNBaixo] = useState(0)
  const contarBaixo = useCallback(async () => {
    const { count } = await supabase.from('estoque_baixo').select('variante_id', { count: 'exact', head: true })
    setNBaixo(count ?? 0)
  }, [])
  useEffect(() => { if (sessao) void contarBaixo() }, [sessao, contarBaixo])

  if (sessao === undefined) return <div className="adm-centro">Carregando…</div>
  if (!sessao) return <Login />

  return (
    <div className="adm">
      <aside className="adm-lado">
        <Link to="/admin" className="adm-marca">
          <img src="/logo-192.png" alt="" width="40" height="40" />
          <span><b>Avenida 43</b><small>Back office</small></span>
        </Link>
        <nav>
          {MENU.map((m) => m.pronto
            ? <NavLink key={m.rota} to={m.rota}>{m.nome}{m.rota === 'estoque' && nBaixo > 0 && <span className="selo-alerta" title="Itens com estoque baixo">{nBaixo}</span>}</NavLink>
            : <span key={m.rota} className="em-breve" title="Próxima etapa">{m.nome}<small>em breve</small></span>)}
        </nav>
        <div className="adm-conta">
          <small>{sessao.user.email}</small>
          <button className="adm-link" onClick={() => void supabase.auth.signOut()}>Sair</button>
        </div>
      </aside>
      <main className="adm-conteudo">
        <Routes>
          <Route index element={<Navigate to="produtos" replace />} />
          <Route path="produtos" element={<Produtos />} />
          <Route path="recibos" element={<Recibos onAbrirCliente={(id) => navegar(`/admin/clientes?abrir=${id}`)} />} />
          <Route path="clientes" element={<Clientes />} />
          <Route path="estoque" element={<Estoque onMudou={() => void contarBaixo()} />} />
          <Route path="*" element={<Navigate to="produtos" replace />} />
        </Routes>
      </main>
    </div>
  )
}

function Login() {
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState('')
  const [carregando, setCarregando] = useState(false)

  async function entrar(ev: React.FormEvent) {
    ev.preventDefault()
    setErro(''); setCarregando(true)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: senha })
    setCarregando(false)
    if (error) setErro(error.message === 'Invalid login credentials' ? 'E-mail ou senha incorretos.' : error.message)
  }

  return (
    <div className="adm-centro">
      <form className="adm-cartao adm-login" onSubmit={entrar}>
        <img src="/logo-192.png" alt="" width="72" height="72" />
        <h1>Back office</h1>
        <p className="suave">Entre com a mesma conta da loja usada nos celulares.</p>
        {!supabaseConfigurado && <p className="adm-erro">Supabase não configurado.</p>}
        <label>E-mail<input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label>Senha<input type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} required /></label>
        {erro && <p className="adm-erro">{erro}</p>}
        <button className="adm-botao" disabled={carregando}>{carregando ? 'Entrando…' : 'Entrar'}</button>
      </form>
    </div>
  )
}
