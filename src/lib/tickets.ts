// Tickets em aberto: o carrinho fica guardado com um nome para terminar depois.
// Fica no celular e também no Supabase, para qualquer um dos 4 celulares abrir.
import { supabase } from './supabase'
import { dbLocal, lerParametro } from './db-local'
import type { TicketAberto } from './tipos'
import { tirarDoTablet } from './atendimento'

export async function salvarTicket(t: Omit<TicketAberto, 'atualizado_em' | 'dispositivo_id'>) {
  const ticket: TicketAberto = {
    ...t, dispositivo_id: (await lerParametro<number>('dispositivo_id')) ?? null,
    atualizado_em: new Date().toISOString(), pendente: 1,
  }
  await dbLocal.tickets.put(ticket)
  void sincronizarTickets().catch(() => {})
}

export async function apagarTicket(id: string) {
  const t = await dbLocal.tickets.get(id)
  if (!t) return
  await dbLocal.tickets.update(id, { apagado: 1, pendente: 1 })
  void sincronizarTickets().catch(() => {})
}

export async function listarTickets(): Promise<TicketAberto[]> {
  const todos = await dbLocal.tickets.toArray()
  return todos.filter((t) => !t.apagado).sort((a, b) => b.atualizado_em.localeCompare(a.atualizado_em))
}

let rodando: Promise<void> | null = null
export function sincronizarTickets() {
  rodando ??= (async () => {
    try {
      if (!navigator.onLine) return
      for (const t of await dbLocal.tickets.where('pendente').equals(1).toArray()) {
        const r = t.apagado
          ? await supabase.from('tickets_abertos').delete().eq('id', t.id)
          : await supabase.from('tickets_abertos').upsert({
            id: t.id, nome: t.nome, cliente_id: t.cliente?.id ?? null, cliente_nome: t.cliente?.nome ?? null,
            itens: t.itens, total: t.total, dispositivo_id: t.dispositivo_id, funcionario_nome: t.funcionario_nome,
            atualizado_em: t.atualizado_em,
          })
        if (r.error) continue
        if (t.apagado) await dbLocal.tickets.delete(t.id)
        else await dbLocal.tickets.update(t.id, { pendente: undefined })
      }
      const { data, error } = await supabase.from('tickets_abertos').select('*')
      if (error) return
      const clientes = new Map((await dbLocal.clientes.toArray()).map((c) => [c.id, c]))
      await dbLocal.transaction('rw', dbLocal.tickets, async () => {
        // O que não tem mudança pendente passa a ser o que está no servidor
        await dbLocal.tickets.filter((t) => t.pendente !== 1).delete()
        const pendentes = new Set((await dbLocal.tickets.toArray()).map((t) => t.id))
        await dbLocal.tickets.bulkPut(data.filter((r) => !pendentes.has(r.id)).map((r) => ({
          id: r.id, nome: r.nome, itens: r.itens, total: Number(r.total), dispositivo_id: r.dispositivo_id,
          funcionario_nome: r.funcionario_nome, atualizado_em: r.atualizado_em,
          cliente: r.cliente_id ? clientes.get(r.cliente_id) ?? { id: r.cliente_id, nome: r.cliente_nome ?? '', telefone: null, busca: '' } : null,
        })))
      })
    } finally {
      rodando = null
    }
  })()
  return rodando
}

const renumerar = (itens: TicketAberto['itens']) => itens.map((i, k) => ({ ...i, linha: k + 1 }))
const somar = (itens: TicketAberto['itens']) => Math.round(itens.reduce((s, i) => s + i.total, 0) * 100) / 100

/** Junta vários tickets no primeiro da lista (os outros são apagados) */
export async function juntarTickets(alvo: TicketAberto, outros: TicketAberto[]) {
  const itens = renumerar([...alvo.itens, ...outros.flatMap((t) => t.itens)])
  const cliente = alvo.cliente ?? outros.find((t) => t.cliente)?.cliente ?? null
  await salvarTicket({ id: alvo.id, nome: alvo.nome, cliente, itens, total: somar(itens), funcionario_nome: alvo.funcionario_nome })
  for (const t of outros) { await apagarTicket(t.id); tirarDoTablet(t.id) }
}

/** Acrescenta itens num ticket em aberto que já existe */
export async function acrescentarItens(destino: TicketAberto, itens: TicketAberto['itens']) {
  const todos = renumerar([...destino.itens, ...itens])
  await salvarTicket({ id: destino.id, nome: destino.nome, cliente: destino.cliente, itens: todos, total: somar(todos), funcionario_nome: destino.funcionario_nome })
}
