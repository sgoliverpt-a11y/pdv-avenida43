// Se uma tela do back office quebrar, mostra o erro e um botão para recarregar, em vez de página em branco.
import { Component, type ReactNode } from 'react'

export class Falha extends Component<{ children: ReactNode }, { erro: Error | null }> {
  state = { erro: null as Error | null }
  static getDerivedStateFromError(erro: Error) { return { erro } }
  componentDidCatch(erro: Error) { console.error('[back office]', erro) }
  render() {
    if (!this.state.erro) return this.props.children
    return (
      <div className="adm-cartao adm-falha">
        <h2>Esta tela deu erro</h2>
        <p className="suave">Recarregue a página. Se continuar, mande um print desta mensagem.</p>
        <pre>{this.state.erro.message}</pre>
        <button className="adm-botao" onClick={() => location.reload()}>Recarregar</button>
      </div>
    )
  }
}
