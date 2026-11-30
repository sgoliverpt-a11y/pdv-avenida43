// Escolher as Kapbom (recibo e separação), imprimir teste e ver a fila
import { useEffect, useState } from 'react'
import { aoMudarFila, pendentesNaFila, processarFila } from '../lib/fila'
import { Esc } from '../lib/escpos'
import { lerParametro } from '../lib/db-local'
import { logo } from '../lib/recibo'
import type { Config } from '../lib/tipos'
import { bluetoothDisponivel, definirModoSeguro, prepararImpressora, desconectar, enviar, codigoImpressora, escolherImpressora, impressoraSalva, mensagemErro, modoSeguro, type Funcao } from '../lib/impressora'

const NOMES: Record<Funcao, string> = { recibo: 'Recibo', separacao: 'Separação' }

export function Impressoras({ onVoltar }: { onVoltar: () => void }) {
  const [salvas, setSalvas] = useState({ recibo: impressoraSalva('recibo'), separacao: impressoraSalva('separacao') })
  const [pendentes, setPendentes] = useState(0)
  const [msg, setMsg] = useState('')
  const [seguro, setSeguro] = useState(modoSeguro())

  useEffect(() => {
    const atualizar = () => { void pendentesNaFila().then(setPendentes) }
    atualizar()
    return aoMudarFila(atualizar)
  }, [])

  async function escolher(f: Funcao) {
    setMsg('')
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
      await prepararImpressora(f) // primeiro, enquanto o toque ainda vale
      const e = new Esc().centro()
      const l = f === 'recibo' ? await logo(await lerParametro<Config>('config')) : null
      if (l) e.imagem(l.bits, l.larguraBytes, l.altura).ln()
      const b = e.negrito(true).ln('TESTE ' + NOMES[f].toUpperCase()).negrito(false)
        .ln('PDV Avenida 43').ln('Codigo ' + codigoImpressora(impressoraSalva(f)?.id ?? '')).ln(new Date().toLocaleString('pt-BR')).avanca(3).corte().bytes()
      const t0 = performance.now()
      await enviar(f, b)
      setMsg(`Teste enviado em ${((performance.now() - t0) / 1000).toFixed(1)} s.`)
    } catch (e) { setMsg('Falhou: ' + mensagemErro(e)) } finally { void desconectar(f) }
  }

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
        <p className="suave">Dica: o celular conecta, imprime e solta a impressora. Assim os 4 celulares usam as mesmas Kapbom.</p>
      </div>
    </div>
  )
}
