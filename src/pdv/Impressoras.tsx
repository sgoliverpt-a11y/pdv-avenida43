// Escolher as Kapbom (recibo e separação), imprimir teste e ver a fila
import { useEffect, useState } from 'react'
import { aoMudarFila, pendentesNaFila, processarFila } from '../lib/fila'
import { Esc } from '../lib/escpos'
import { lerParametro } from '../lib/db-local'
import { logo } from '../lib/recibo'
import type { Config } from '../lib/tipos'
import { bluetoothDisponivel, definirModoSeguro, prepararImpressora, desconectar, enviar, codigoImpressora, escolherImpressora, impressoraSalva, mensagemErro, modoSeguro, salvarImpressoraApk, type Funcao } from '../lib/impressora'
import { nativa, noApk, NOME_MEIO, ordenarAparelhos, type AparelhoBluetooth } from '../lib/impressora-nativa'

const LINK_APK = 'https://github.com/sgoliverpt-a11y/pdv-avenida43/releases/latest/download/pdv-avenida43.apk'
const NOMES: Record<Funcao, string> = { recibo: 'Recibo', separacao: 'Separação' }

export function Impressoras({ onVoltar }: { onVoltar: () => void }) {
  const [salvas, setSalvas] = useState({ recibo: impressoraSalva('recibo'), separacao: impressoraSalva('separacao') })
  const [pendentes, setPendentes] = useState(0)
  const [msg, setMsg] = useState('')
  const [seguro, setSeguro] = useState(modoSeguro())
  const [escolhendo, setEscolhendo] = useState<Funcao | null>(null) // APK: lista de impressoras aberta

  useEffect(() => {
    const atualizar = () => { void pendentesNaFila().then(setPendentes) }
    atualizar()
    return aoMudarFila(atualizar)
  }, [])

  async function escolher(f: Funcao) {
    setMsg('')
    if (noApk()) { setEscolhendo(f); return }
    try {
      const nome = await escolherImpressora(f)
      void desconectar(f)
      setSalvas((s) => ({ ...s, [f]: impressoraSalva(f) }))
      setMsg(`${NOMES[f]}: ${nome} configurada.`)
    } catch (e) { setMsg('Não conectou: ' + mensagemErro(e)) }
  }

  async function testar(f: Funcao) {
    setMsg('')
    try {
      const meio = await prepararImpressora(f) // primeiro, enquanto o toque ainda vale
      const e = new Esc().centro()
      const l = f === 'recibo' ? await logo(await lerParametro<Config>('config')) : null
      if (l) e.imagem(l.bits, l.larguraBytes, l.altura).ln()
      const b = e.negrito(true).ln('TESTE ' + NOMES[f].toUpperCase()).negrito(false)
        .ln('PDV Avenida 43').ln('Codigo ' + codigoImpressora(impressoraSalva(f)?.id ?? '')).ln(new Date().toLocaleString('pt-BR')).avanca(3).corte().bytes()
      const t0 = performance.now()
      await enviar(f, b)
      setMsg(`Teste enviado em ${((performance.now() - t0) / 1000).toFixed(1)} s${meio ? ' por ' + NOME_MEIO[meio as 'classico' | 'ble'] : ''}.`)
    } catch (e) { setMsg('Falhou: ' + mensagemErro(e)) } finally { void desconectar(f) }
  }

  if (escolhendo) return (
    <ListaApk
      funcao={escolhendo}
      onVoltar={() => setEscolhendo(null)}
      onEscolher={(a) => {
        salvarImpressoraApk(escolhendo, a.endereco, a.nome)
        setSalvas((s) => ({ ...s, [escolhendo]: impressoraSalva(escolhendo) }))
        setMsg(`${NOMES[escolhendo]}: ${a.nome} (código ${codigoImpressora(a.endereco)}) configurada. Toque em Teste.`)
        setEscolhendo(null)
      }}
    />
  )

  if (!bluetoothDisponivel()) return (
    <div className="pdv">
      <header className="barra"><button className="icone" onClick={onVoltar} aria-label="Voltar">←</button><span className="titulo">Impressoras</span><span /></header>
      <div className="cobranca"><p className="erro">Este navegador não tem Bluetooth. Use o Chrome no Android.</p>
        <p className="suave">As impressões deste celular vão para a fila e saem pelos outros celulares.</p></div>
    </div>
  )

  return (
    <div className="pdv">
      <header className="barra"><button className="icone" onClick={onVoltar} aria-label="Voltar">←</button><span className="titulo">Impressoras</span><span /></header>
      <div className="cobranca">
        {(['recibo', 'separacao'] as Funcao[]).map((f) => (
          <section key={f} className="cartao">
            <h3>{NOMES[f]}</h3>
            <p className="suave">{salvas[f] ? `${salvas[f]!.nome} · código ${codigoImpressora(salvas[f]!.id)}` : 'Nenhuma neste celular'}</p>
            <div className="grade-botoes dupla">
              <button className="botao secundario" onClick={() => escolher(f)}>{salvas[f] ? 'Trocar' : 'Escolher'}</button>
              <button className="botao" disabled={!salvas[f]} onClick={() => testar(f)}>Teste</button>
            </div>
          </section>
        ))}
        {salvas.recibo && salvas.separacao && salvas.recibo.id === salvas.separacao.id && (
          <p className="aviso">Recibo e Separação estão na mesma impressora. Se forem duas, toque em Trocar e escolha a outra (o código muda).</p>
        )}
        {msg && <p className="aviso">{msg}</p>}
        <section className="cartao">
          <h3>Fila de impressão</h3>
          <p className="suave">{pendentes ? `${pendentes} aguardando` : 'Nada aguardando'}</p>
          <button className="botao secundario" onClick={() => processarFila()}>Imprimir agora</button>
        </section>
        <section className="cartao">
          <h3>Velocidade</h3>
          <label style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <input type="checkbox" style={{ width: 22, height: 22, margin: 0 }} checked={seguro} onChange={(e) => { definirModoSeguro(e.target.checked); setSeguro(e.target.checked) }} />
            Impressão segura (mais lenta)
          </label>
          <p className="suave">Ligue só se o recibo sair cortado ou com riscos. Vale só para este celular.</p>
        </section>
        <p className="suave">Dica: o celular conecta, imprime e solta a impressora. Assim os 4 celulares usam as mesmas impressoras.</p>
        {noApk() && <p className="suave">App instalado: a impressora fica lembrada e conecta sozinha, não precisa escolher de novo.</p>}
        {!noApk() && /Android/i.test(navigator.userAgent) && (
          <p className="suave">Cansou de reconectar? <a href={LINK_APK}>Baixe o app do PDV</a>: nele a impressora conecta sozinha.</p>
        )}
      </div>
    </div>
  )
}

/** APK: lista das impressoras Bluetooth (pareadas primeiro; "Procurar" acha as que estão por perto) */
function ListaApk({ funcao, onVoltar, onEscolher }: { funcao: Funcao; onVoltar: () => void; onEscolher: (a: AparelhoBluetooth) => void }) {
  const [lista, setLista] = useState<AparelhoBluetooth[]>([])
  const [procurando, setProcurando] = useState(false)
  const [msg, setMsg] = useState('')

  async function carregar(procurar: boolean) {
    setMsg('')
    if (procurar) setProcurando(true)
    try {
      const r = procurar ? await nativa.buscar({ segundos: 6 }) : await nativa.listar()
      setLista(ordenarAparelhos(r.aparelhos))
      if (!r.aparelhos.length) setMsg(procurar ? 'Nenhuma achada. Veja se a impressora está ligada e perto.' : 'Nenhuma pareada. Toque em Procurar impressoras.')
    } catch (e) { setMsg(mensagemErro(e)) } finally { setProcurando(false) }
  }

  useEffect(() => { void carregar(false) }, [])

  const tipo = (a: AparelhoBluetooth) => ({ classico: 'clássico', ble: 'BLE', duplo: 'clássico e BLE', desconhecido: '' })[a.tipo]
  return (
    <div className="pdv">
      <header className="barra"><button className="icone" onClick={onVoltar} aria-label="Voltar">←</button><span className="titulo">Impressora de {NOMES[funcao]}</span><span /></header>
      <div className="cobranca">
        <p className="suave">Toque na impressora. O código (fim do endereço) diferencia impressoras com o mesmo nome; ele também sai impresso no Teste.</p>
        {lista.map((a) => (
          <button key={a.endereco} className="botao secundario" style={{ textAlign: 'left', marginBottom: 8 }} onClick={() => onEscolher(a)}>
            {a.nome} · código {codigoImpressora(a.endereco)}
            <span className="suave" style={{ display: 'block', fontSize: '0.85em' }}>{[a.pareado ? 'pareada' : 'não pareada', tipo(a)].filter(Boolean).join(' · ')}</span>
          </button>
        ))}
        {msg && <p className="aviso">{msg}</p>}
        <button className="botao" disabled={procurando} onClick={() => carregar(true)}>{procurando ? 'Procurando…' : 'Procurar impressoras'}</button>
      </div>
    </div>
  )
}
