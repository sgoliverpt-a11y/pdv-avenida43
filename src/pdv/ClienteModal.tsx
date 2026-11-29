// Busca o cliente pelo nome (no celular, sem internet) ou cadastra um novo
import { useEffect, useState } from 'react'
import { dbLocal } from '../lib/db-local'
import type { Cliente } from '../lib/tipos'
import { novoId, semAcento } from '../lib/util'

export function ClienteModal({ atual, onEscolher, onFechar }: {
  atual: Cliente | null
  onEscolher: (c: Cliente | null) => void
  onFechar: () => void
}) {
  const [busca, setBusca] = useState('')
  const [lista, setLista] = useState<Cliente[]>([])
  const [novo, setNovo] = useState(false)
  const [nome, setNome] = useState('')
  const [telefone, setTelefone] = useState('')

  useEffect(() => {
    const termo = semAcento(busca.trim())
    void dbLocal.clientes.toArray().then((t) =>
      setLista(t.filter((c) => !termo || c.busca.includes(termo)).sort((a, b) => a.nome.localeCompare(b.nome)).slice(0, 60)))
  }, [busca])

  async function salvar() {
    const n = nome.trim()
    if (!n) return
    const c: Cliente = { id: novoId(), nome: n, telefone: telefone.trim() || null, busca: semAcento(n), pendente: 1 }
    await dbLocal.clientes.put(c)
    onEscolher(c)
  }

  return (
    <div className="modal" onClick={onFechar}>
      <div className="folha alta" onClick={(e) => e.stopPropagation()}>
        <div className="folha-topo">
          <button className="icone escuro" onClick={onFechar} aria-label="Fechar">✕</button>
          <h2>{novo ? 'Novo cliente' : 'Cliente'}</h2>
          {novo
            ? <button className="botao pequeno" disabled={!nome.trim()} onClick={salvar}>Salvar</button>
            : <button className="botao pequeno" onClick={() => { setNovo(true); setNome(busca) }}>＋ Novo</button>}
        </div>
        {novo ? (
          <div className="form">
            <label>Nome<input autoFocus value={nome} onChange={(e) => setNome(e.target.value)} /></label>
            <label>Telefone (opcional)<input inputMode="tel" value={telefone} onChange={(e) => setTelefone(e.target.value)} /></label>
            <button className="botao secundario" onClick={() => setNovo(false)}>Voltar para a busca</button>
          </div>
        ) : (
          <>
            <div className="form"><input autoFocus placeholder="Buscar pelo nome" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
            {atual && <button className="linha-cliente remover" onClick={() => onEscolher(null)}>Tirar {atual.nome} do ticket</button>}
            <ul className="itens">
              {lista.map((c) => (
                <li key={c.id}><button className={c.id === atual?.id ? 'item ativo' : 'item'} onClick={() => onEscolher(c)}>
                  <span>{c.nome}{c.telefone && <small>{c.telefone}</small>}</span>
                </button></li>
              ))}
              {!lista.length && <li className="vazio">Nenhum cliente com esse nome. Toque em ＋ Novo.</li>}
            </ul>
          </>
        )}
      </div>
    </div>
  )
}
