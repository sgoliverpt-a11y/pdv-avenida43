// PDV no celular: conta da loja → qual celular → quem está vendendo → vendas.
// Mantém o catálogo atualizado, sobe as vendas pendentes e roda a fila de impressão.
import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { dbLocal, lerParametro } from '../lib/db-local'
import { iniciarFilaAutomatica } from '../lib/fila'
import { baixarCatalogo, baixarVendas, enviarPendentes } from '../lib/sincronizar'
import type { Dispositivo, Funcionario } from '../lib/tipos'
import { dataHora } from '../lib/util'
import { aoMudarInstalar, ehIphone, instalar, jaInstalado, podeInstalar } from '../lib/instalar'
import { EscolherDispositivo, EscolherFuncionario, LoginLoja } from './Entrada'
import { Vendas } from './Vendas'
import { Recibos } from './Recibos'
import { Fiados } from './Fiados'
import { Impressoras } from './Impressoras'
import { aoMudarConexao, impressorasParaReconectar, mensagemErro, reconectar, type Funcao } from '../lib/impressora'
import { processarFila } from '../lib/fila'
import './pdv.css'

// Tema escolhido neste celular (claro é o padrão, como o Loyverse)
type Tema = 'claro' | 'escuro'
const lerTema = (): Tema => { try { return localStorage.getItem('tema') === 'escuro' ? 'escuro' : 'claro' } catch { return 'claro' } }

type Tela = 'vendas' | 'recibos' | 'fiados' | 'impressoras'
const CHAVE_FUNC = 'funcionario'
// Fica logado neste celular até alguém tocar em Trocar funcionário ou Sair
const lerFunc = (): Funcionario | null => { try { return JSON.parse(localStorage.getItem(CHAVE_FUNC) || 'null') } catch { return null } }

export function Pdv() {
  const [fase, setFase] = useState<'carregando' | 'login' | 'catalogo' | 'dispositivo' | 'pronto'>('carregando')
  const [erro, setErro] = useState('')
  const [dispositivo, setDispositivo] = useState<Dispositivo | null>(null)
  const [funcionario, setFuncionario] = useState<Funcionario | null>(lerFunc)
  const [tela, setTela] = useState<Tela>('vendas')
  const [menu, setMenu] = useState(false)
  const [pendentes, setPendentes] = useState(0)
  const [catalogoEm, setCatalogoEm] = useState<string | null>(null)
  const [online, setOnline] = useState(navigator.onLine)
  const [tema, setTema] = useState<Tema>(lerTema)
  useEffect(() => {
    const raiz = document.documentElement
    raiz.dataset.tema = tema
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', tema === 'escuro' ? '#1b5e20' : '#4caf50')
    try { localStorage.setItem('tema', tema) } catch { /* sem armazenamento */ }
    return () => { delete raiz.dataset.tema }
  }, [tema])
  const [, setInstalavel] = useState(podeInstalar()) // só para redesenhar quando o Chrome avisar
  const [ajudaInstalar, setAjudaInstalar] = useState(false)
  // Impressoras que o Chrome esqueceu ao fechar o app: um toque reconecta
  const [semImpressora, setSemImpressora] = useState<Funcao[]>([])
  const [erroImp, setErroImp] = useState('')
  useEffect(() => {
    const ver = () => { void impressorasParaReconectar().then(setSemImpressora) }
    ver()
    return aoMudarConexao(ver)
  }, [])
  async function conectarImpressora() {
    const f = semImpressora[0]
    if (!f) return
    setErroImp('')
    try {
      await reconectar(f)
      const faltam = await impressorasParaReconectar()
      setSemImpressora(faltam)
      if (!faltam.length) void processarFila()
    } catch (e) {
      if ((e as Error).name !== 'NotFoundError') setErroImp(mensagemErro(e))
      else setErroImp('Impressora não encontrada. Ela está ligada?')
    }
  }
  useEffect(() => aoMudarInstalar(() => setInstalavel(podeInstalar())), [])

  async function instalarApp() {
    setMenu(false)
    if (!(await instalar())) setAjudaInstalar(true)
  }

  const iniciar = useCallback(async () => {
    setErro('')
    const { data } = await supabase.auth.getSession()
    if (!data.session) { setFase('login'); return }
    const dispId = await lerParametro<number>('dispositivo_id')
    const temCatalogo = !!(await lerParametro<string>('catalogo_em'))
    if (!temCatalogo) {
      setFase('catalogo')
      try { await baixarCatalogo(dispId) } catch (e) { setErro('Não consegui baixar o catálogo: ' + (e as Error).message); return }
    } else {
      void baixarCatalogo(dispId).then(() => lerParametro<string>('catalogo_em').then((v) => setCatalogoEm(v ?? null))).catch(() => {})
    }
    setCatalogoEm((await lerParametro<string>('catalogo_em')) ?? null)
    const d = dispId ? await dbLocal.dispositivos.get(dispId) : undefined
    if (!d) { setFase('dispositivo'); return }
    setDispositivo(d)
    setFase('pronto')
  }, [])

  useEffect(() => { void iniciar() }, [iniciar])

  // Sobe vendas pendentes e roda a fila de impressão enquanto o app está aberto
  useEffect(() => {
    if (fase !== 'pronto') return
    const contar = () => { void dbLocal.vendas.where('sincronizada').equals(0).count().then(setPendentes) }
    // Sobe as vendas deste celular e traz as dos outros PDVs (para Recibos e reimpressão)
    let voltas = 0
    const subir = () => { void enviarPendentes().catch(() => {}).finally(() => { contar(); if (voltas++ % 4 === 0) void baixarVendas({ dias: 3 }).catch(() => {}) }) }
    subir()
    const t = setInterval(subir, 30000)
    const on = () => { setOnline(true); subir() }
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    const pararFila = iniciarFilaAutomatica()
    return () => { clearInterval(t); window.removeEventListener('online', on); window.removeEventListener('offline', off); pararFila() }
  }, [fase])

  useEffect(() => { if (menu) void dbLocal.vendas.where('sincronizada').equals(0).count().then(setPendentes) }, [menu])

  function entrouFuncionario(f: Funcionario) {
    try { localStorage.setItem(CHAVE_FUNC, JSON.stringify(f)) } catch { /* sem armazenamento */ }
    setFuncionario(f)
  }

  function trocarFuncionario() {
    try { localStorage.removeItem(CHAVE_FUNC) } catch { /* sem armazenamento */ }
    setFuncionario(null); setMenu(false); setTela('vendas')
  }

  async function atualizarCatalogo() {
    setMenu(false)
    try { await baixarCatalogo(dispositivo?.id); setCatalogoEm((await lerParametro<string>('catalogo_em')) ?? null); location.reload() }
    catch (e) { alert('Sem internet ou erro: ' + (e as Error).message) }
  }

  async function sair() {
    if (pendentes && !confirm(`Há ${pendentes} venda(s) ainda não enviadas. Sair mesmo assim? Elas continuam salvas no celular.`)) return
    if (!pendentes && !confirm('Sair da conta da loja neste celular?')) return
    await supabase.auth.signOut()
    trocarFuncionario()
    setFase('login')
  }

  if (fase === 'carregando') return <main className="entrada"><p className="suave">Abrindo…</p></main>
  if (fase === 'login') return <LoginLoja onEntrou={() => void iniciar()} />
  if (fase === 'catalogo') return (
    <main className="entrada">
      <img src="/logo-192.png" alt="" width="96" height="96" />
      {erro ? <><p className="erro">{erro}</p><button className="botao" onClick={() => void iniciar()}>Tentar de novo</button></>
        : <p className="suave">Baixando produtos e clientes para vender sem internet…</p>}
    </main>
  )
  if (fase === 'dispositivo') return <EscolherDispositivo onEscolheu={(d) => { setDispositivo(d); setFase('pronto') }} />
  if (!funcionario) return <EscolherFuncionario onEntrou={entrouFuncionario} />

  const ir = (t: Tela) => { setTela(t); setMenu(false) }
  return (
    <>
      {tela === 'vendas' && <Vendas funcionario={funcionario} onMenu={() => setMenu(true)} />}
      {tela === 'recibos' && <Recibos onVoltar={() => setTela('vendas')} />}
      {tela === 'fiados' && <Fiados funcionario={funcionario} onVoltar={() => setTela('vendas')} />}
      {tela === 'impressoras' && <Impressoras onVoltar={() => setTela('vendas')} />}
      {semImpressora.length > 0 && (
        <div className="aviso-impressora">
          <button className="botao" onClick={conectarImpressora}>
            🖨 Conectar impressora de {semImpressora[0] === 'recibo' ? 'Recibo' : 'Separação'}
          </button>
          {erroImp && <small>{erroImp}</small>}
        </div>
      )}
      {ajudaInstalar && (
        <div className="modal" onClick={() => setAjudaInstalar(false)}>
          <div className="folha" onClick={(e) => e.stopPropagation()}>
            <div className="folha-topo">
              <button className="icone escuro" onClick={() => setAjudaInstalar(false)} aria-label="Fechar">✕</button>
              <h2>Instalar o app</h2><span />
            </div>
            <div className="form">
              {ehIphone() ? (
                <ol className="passos">
                  <li>Abra este link no <b>Safari</b>.</li>
                  <li>Toque no botão <b>Compartilhar</b> (quadrado com seta para cima).</li>
                  <li>Escolha <b>Adicionar à Tela de Início</b> e toque em <b>Adicionar</b>.</li>
                </ol>
              ) : (
                <ol className="passos">
                  <li>Abra este link no <b>Chrome</b>.</li>
                  <li>Toque nos <b>três pontinhos ⋮</b> no canto de cima.</li>
                  <li>Escolha <b>Instalar app</b> (ou <b>Adicionar à tela inicial</b>) e confirme.</li>
                </ol>
              )}
              <p className="suave">O ícone do PDV 43 aparece junto dos outros apps e abre em tela cheia.</p>
            </div>
          </div>
        </div>
      )}
      {menu && (
        <div className="modal lateral" onClick={() => setMenu(false)}>
          <nav className="menu" onClick={(e) => e.stopPropagation()}>
            <div className="menu-topo">
              <img src="/logo-192.png" alt="" width="48" height="48" />
              <div><b>{funcionario.nome}</b><small>{dispositivo?.nome} · {online ? 'online' : 'sem internet'}</small></div>
            </div>
            <button onClick={() => ir('vendas')}>🛒 Vendas</button>
            <button onClick={() => ir('recibos')}>🧾 Recibos</button>
            <button onClick={() => ir('fiados')}>📒 Fiados</button>
            <button onClick={() => ir('impressoras')}>🖨 Impressoras</button>
            {!jaInstalado() && <button onClick={instalarApp}>📲 Instalar app no celular</button>}
            <button onClick={() => { setTema(tema === 'escuro' ? 'claro' : 'escuro'); setMenu(false) }}>{tema === 'escuro' ? '☀️ Modo claro' : '🌙 Modo escuro'}</button>
            <button onClick={atualizarCatalogo}>⟳ Atualizar produtos</button>
            <button onClick={trocarFuncionario}>👤 Trocar funcionário</button>
            <button onClick={sair}>⎋ Sair da conta da loja</button>
            <p className="suave menu-rodape">
              {pendentes ? `${pendentes} venda(s) aguardando internet` : 'Todas as vendas enviadas'}
              {catalogoEm && <><br />Produtos de {dataHora(catalogoEm)}</>}
            </p>
          </nav>
        </div>
      )}
    </>
  )
}
