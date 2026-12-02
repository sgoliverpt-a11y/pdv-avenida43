// Tickets em aberto (de qualquer celular): abrir, excluir, juntar vários num só,
// ou escolher o destino ao mover itens.
import { useEffect, useState } from 'react'
import { apagarTicket, juntarTickets, listarTickets, sincronizarTickets } from '../lib/tickets'
import { tirarDoTablet } from '../lib/atendimento'
import type { TicketAberto } from '../lib/tipos'
import { brl, dataHora } from '../lib/util'

export function TicketsAbertos({ titulo = 'Tickets abertos', escolher = false, ignorar, onAbrir, onNovo, onFechar }: {
  titulo?: string
  escolher?: boolean // só escolher um destino (mover itens)
  ignorar?: string // ticket atual, que não pode ser destino
  onAbrir: (t: TicketAberto) => void
  onNovo?: () => void
  onFechar: () => void
}) {
  const [lista, setLista] = useState<TicketAberto[]>([])
  const [juntando, setJuntando] = useState(false)
  const [sel, setSel] = useState<string[]>([])

  const recarregar = () => listarTickets().then((l) => setLista(l.filter((t) => t.id !== ignorar)))
  useEffect(() => {
    void recarregar()
    void sincronizarTickets().then(recarregar).catch(() => {})
  }, [])

  async function excluir(t: TicketAberto) {
    if (!confirm(`Excluir o ticket "${t.nome}" (${brl(t.total)})?`)) return
    await apagarTicket(t.id)
    tirarDoTablet(t.id)
    await recarregar()
  }

  async function juntar() {
    const escolhidos = sel.map((id) => lista.find((t) => t.id === id)!).filter(Boolean)
    if (escolhidos.length < 2) return
    const [alvo, ...outros] = escolhidos
    if (!confirm(`Juntar ${escolhidos.length} tickets em "${alvo.nome}"?`)) return
    await juntarTickets(alvo, outros)
    setJuntando(false); setSel([])
    await recarregar()
  }

  const marcar = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))

  return (
    <div className="modal" onClick={onFechar}>
      <div className="folha alta" onClick={(e) => e.stopPropagation()}>
        <div className="folha-topo">
          <button className="icone escuro" onClick={juntando ? () => { setJuntando(false); setSel([]) } : onFechar} aria-label="Fechar">✕</button>
          <h2>{juntando ? 'Escolha os tickets' : titulo}</h2>
          {escolher ? <span />
            : juntando ? <button className="botao pequeno" disabled={sel.length < 2} onClick={juntar}>Juntar {sel.length || ''}</button>
              : <button className="botao pequeno secundario" disabled={lista.length < 2} onClick={() => setJuntando(true)}>Juntar</button>}
        </div>
        {juntando && <p className="suave dica">O primeiro marcado fica com o nome e recebe os itens dos outros.</p>}
        {escolher && onNovo && <button className="linha-cliente" onClick={onNovo}>＋ Novo ticket</button>}
        <ul className="itens">
          {lista.map((t) => (
            <li key={t.id}>
              {juntando && <input type="checkbox" className="marca" checked={sel.includes(t.id)} onChange={() => marcar(t.id)} />}
              <button className="item" onClick={() => (juntando ? marcar(t.id) : onAbrir(t))}>
                <span>{juntando && sel[0] === t.id ? '★ ' : ''}{t.nome}<small>{t.itens.length} {t.itens.length === 1 ? 'item' : 'itens'} · {dataHora(t.atualizado_em)}{t.dispositivo_id ? ` · PDV ${t.dispositivo_id}` : ''}{t.funcionario_nome ? ` · ${t.funcionario_nome}` : ''}</small></span>
                <b>{brl(t.total)}</b>
              </button>
              {!juntando && !escolher && <button className="icone escuro" onClick={() => excluir(t)} aria-label="Excluir ticket">🗑</button>}
            </li>
          ))}
          {!lista.length && <li className="vazio">{escolher ? 'Nenhum outro ticket em aberto.' : 'Nenhum ticket em aberto.'}</li>}
        </ul>
      </div>
    </div>
  )
}

export function SalvarTicket({ sugestao, titulo = 'Salvar ticket', onSalvar, onFechar }: { sugestao: string; titulo?: string; onSalvar: (nome: string) => void; onFechar: () => void }) {
  const [nome, setNome] = useState(sugestao)
  return (
    <div className="modal" onClick={onFechar}>
      <div className="folha" onClick={(e) => e.stopPropagation()}>
        <div className="folha-topo">
          <button className="icone escuro" onClick={onFechar} aria-label="Fechar">✕</button>
          <h2>{titulo}</h2>
          <button className="botao pequeno" disabled={!nome.trim()} onClick={() => onSalvar(nome.trim())}>Salvar</button>
        </div>
        <div className="form">
          <label>Nome do ticket<input autoFocus value={nome} onChange={(e) => setNome(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && nome.trim() && onSalvar(nome.trim())} /></label>
          <p className="suave">Fica em aberto nos 4 celulares até ser cobrado.</p>
        </div>
      </div>
    </div>
  )
}
