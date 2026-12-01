// Envio do recibo pelo WhatsApp sem API paga: monta o texto e abre o link wa.me
// (no PC abre o WhatsApp Web ou o app do WhatsApp, com a conversa e a mensagem prontas).
import { supabase } from '../lib/supabase'
import { brl, numeroVenda, qtd } from '../lib/util'
import type { ReciboItem, ReciboResumo } from './vendas'

/** Deixa só os dígitos e põe o 55 (Brasil) e o DDD 21 quando faltam. null se não parece um celular/telefone. */
export function telefoneWhatsapp(bruto: string): string | null {
  let d = bruto.replace(/\D/g, '').replace(/^0+/, '')
  if (d.length === 8 || d.length === 9) d = '21' + d          // sem DDD: a loja é do Rio
  if (d.length === 10 || d.length === 11) d = '55' + d        // com DDD, sem o 55
  return d.startsWith('55') && (d.length === 12 || d.length === 13) ? d : null
}

export interface LojaTexto { nome: string; whatsapp: string }

export async function lojaParaTexto(): Promise<LojaTexto> {
  const { data } = await supabase.from('configuracoes').select('valor').eq('chave', 'loja').maybeSingle()
  const v = (data?.valor ?? {}) as Partial<LojaTexto>
  return { nome: v.nome || 'Avenida 43', whatsapp: v.whatsapp || '' }
}

export function textoRecibo(r: ReciboResumo, itens: ReciboItem[], loja: LojaTexto): string {
  const quando = new Date(r.criada_em)
  const l = [
    `*${loja.nome}*`,
    `${r.tipo === 'reembolso' ? 'Devolução' : 'Recibo'} nº ${numeroVenda(r.dispositivo_id, r.numero_local)}`,
    `${quando.toLocaleDateString('pt-BR')} às ${quando.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`,
  ]
  if (r.cliente_nome) l.push(`Cliente: ${r.cliente_nome}`)
  if (r.status === 'cancelada') l.push('*VENDA CANCELADA*')
  l.push('')
  for (const i of itens) {
    const peso = i.vendido_por === 'peso'
    l.push(`• ${i.descricao}`, `   ${qtd(i.quantidade, peso)}${peso ? ' kg' : ''} x ${brl(i.preco_unitario)} = ${brl(i.total)}`)
  }
  l.push('')
  if (r.desconto > 0) l.push(`Subtotal: ${brl(r.subtotal)}`, `Desconto: -${brl(r.desconto)}`)
  l.push(`*Total: ${brl(r.total)}*`)
  for (const p of r.pagamentos) l.push(`${p.forma_nome}: ${brl(p.valor)}${p.troco > 0 ? ` (troco ${brl(p.troco)})` : ''}`)
  l.push('', 'Obrigado pela preferência!')
  if (loja.whatsapp) l.push(`Faça seu pedido com antecedência pelo nosso WhatsApp ${loja.whatsapp}`)
  return l.join('\n')
}

export const linkWhatsapp = (telefone: string, texto: string) =>
  `https://wa.me/${telefone}?text=${encodeURIComponent(texto)}`

export async function telefoneDoCliente(id: string): Promise<string | null> {
  const { data } = await supabase.from('clientes').select('telefone').eq('id', id).maybeSingle()
  return (data?.telefone as string | null) ?? null
}

export async function salvarTelefoneCliente(id: string, telefone: string) {
  const { error } = await supabase.from('clientes').update({ telefone }).eq('id', id)
  if (error) throw new Error(error.message)
}
