// Lista dos tickets em aberto (de qualquer celular) para continuar a venda
import { useEffect, useState } from 'react'
import { listarTickets, sincronizarTickets } from '../lib/tickets'
import type { TicketAberto } from '../lib/tipos'
import { brl, dataHora } from '../lib/util'

export function TicketsAbertos({ onAbrir, onFechar }: { onAbrir: (t: TicketAberto) => void; onFechar: () => void }) {
  const [lista, setLista] = useState<TicketAberto[]>([])
  useEffect(() => {
    void listarTickets().then(setLista)
    void sincronizarTickets().then(listarTickets).then(setLista).catch(() => {})
  }, [])
  return (
    <div className="modal" onClick={onFechar}>
      <div className="folha alta" onClick={(e) => e.stopPropagation()}>
        <div className="folha-topo">
          <button className="icone escuro" onClick={onFechar} aria-label="Fechar">✕</button>
          <h2>Tickets abertos</h2>
          <span />
        </div>
        <ul className="itens">
          {lista.map((t) => (
            <li key={t.id}><button className="item" onClick={() => onAbrir(t)}>
              <span>{t.nome}<small>{t.itens.length} {t.itens.length === 1 ? 'item' : 'itens'} · {dataHora(t.atualizado_em)}{t.dispositivo_id ? ` · PDV ${t.dispositivo_id}` : ''}{t.funcionario_nome ? ` · ${t.funcionario_nome}` : ''}</small></span>
              <b>{brl(t.total)}</b>
            </button></li>
          ))}
          {!lista.length && <li className="vazio">Nenhum ticket em aberto.</li>}
        </ul>
      </div>
    </div>
  )
}

export function SalvarTicket({ sugestao, onSalvar, onFechar }: { sugestao: string; onSalvar: (nome: string) => void; onFechar: () => void }) {
  const [nome, setNome] = useState(sugestao)
  return (
    <div className="modal" onClick={onFechar}>
      <div className="folha" onClick={(e) => e.stopPropagation()}>
        <div className="folha-topo">
          <button className="icone escuro" onClick={onFechar} aria-label="Fechar">✕</button>
          <h2>Salvar ticket</h2>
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
