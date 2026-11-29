// Telas de entrada: conta da loja, escolha do PDV e funcionário com PIN
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { dbLocal, gravarParametro } from '../lib/db-local'
import type { Dispositivo, Funcionario } from '../lib/tipos'
import { sha256 } from '../lib/util'

export function LoginLoja({ onEntrou }: { onEntrou: () => void }) {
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
    else onEntrou()
  }

  return (
    <main className="entrada">
      <img src="/logo-192.png" alt="" width="96" height="96" />
      <h1>PDV Avenida 43</h1>
      <p className="suave">Entre com a conta da loja. É feito uma vez em cada celular.</p>
      <form onSubmit={entrar} className="form">
        <label>E-mail<input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label>Senha<input type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} required /></label>
        {erro && <p className="erro">{erro}</p>}
        <button className="botao" disabled={carregando}>{carregando ? 'Entrando…' : 'Entrar'}</button>
      </form>
    </main>
  )
}

export function EscolherDispositivo({ onEscolheu }: { onEscolheu: (d: Dispositivo) => void }) {
  const [lista, setLista] = useState<Dispositivo[]>([])
  useEffect(() => { void dbLocal.dispositivos.orderBy('id').toArray().then(setLista) }, [])
  async function escolher(d: Dispositivo) {
    await gravarParametro('dispositivo_id', d.id)
    onEscolheu(d)
  }
  return (
    <main className="entrada">
      <h1>Qual é este celular?</h1>
      <p className="suave">O número aparece no recibo e na numeração das vendas (ex.: 2-0015).</p>
      <div className="grade-botoes">
        {lista.map((d) => <button key={d.id} className="botao" onClick={() => escolher(d)}>{d.nome}</button>)}
      </div>
      {!lista.length && <p className="erro">Nenhum PDV cadastrado. Confira a conexão com a internet.</p>}
    </main>
  )
}

export function EscolherFuncionario({ onEntrou }: { onEntrou: (f: Funcionario) => void }) {
  const [lista, setLista] = useState<Funcionario[]>([])
  const [sel, setSel] = useState<Funcionario | null>(null)
  const [pin, setPin] = useState('')
  const [primeiro, setPrimeiro] = useState('') // ao criar PIN: guarda a 1ª digitação
  const [erro, setErro] = useState('')

  useEffect(() => { void dbLocal.funcionarios.toArray().then((l) => setLista(l.filter((f) => f.ativo).sort((a, b) => a.nome.localeCompare(b.nome)))) }, [])

  const criando = sel && !sel.pin_hash

  async function digito(d: string) {
    setErro('')
    const novo = (pin + d).slice(0, 4)
    setPin(novo)
    if (novo.length < 4 || !sel) return
    if (!criando) {
      if ((await sha256(novo)) === sel.pin_hash) onEntrou(sel)
      else { setErro('PIN incorreto'); setPin('') }
      return
    }
    if (!primeiro) { setPrimeiro(novo); setPin(''); return }
    if (primeiro !== novo) { setErro('Os PINs não conferem. Comece de novo.'); setPrimeiro(''); setPin(''); return }
    const hash = await sha256(novo)
    const { error } = await supabase.from('funcionarios').update({ pin_hash: hash }).eq('id', sel.id)
    if (error) { setErro('Para criar o PIN é preciso internet. ' + error.message); setPrimeiro(''); setPin(''); return }
    await dbLocal.funcionarios.update(sel.id, { pin_hash: hash })
    onEntrou({ ...sel, pin_hash: hash })
  }

  if (!sel) return (
    <main className="entrada">
      <h1>Quem está vendendo?</h1>
      <div className="grade-botoes">
        {lista.map((f) => <button key={f.id} className="botao secundario" onClick={() => { setSel(f); setPin(''); setPrimeiro('') }}>{f.nome}</button>)}
      </div>
      {!lista.length && <p className="erro">Nenhum funcionário cadastrado ainda.</p>}
    </main>
  )

  return (
    <main className="entrada">
      <h1>{sel.nome}</h1>
      <p className="suave">{criando ? (primeiro ? 'Repita o novo PIN' : 'Crie um PIN de 4 números') : 'Digite seu PIN'}</p>
      <div className="pin">{[0, 1, 2, 3].map((i) => <span key={i} className={i < pin.length ? 'cheio' : ''} />)}</div>
      {erro && <p className="erro">{erro}</p>}
      <div className="teclado">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => <button key={d} onClick={() => digito(d)}>{d}</button>)}
        <button onClick={() => setSel(null)}>Voltar</button>
        <button onClick={() => digito('0')}>0</button>
        <button onClick={() => setPin(pin.slice(0, -1))}>⌫</button>
      </div>
    </main>
  )
}
