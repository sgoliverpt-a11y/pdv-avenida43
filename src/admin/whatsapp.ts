// Envio do recibo pelo WhatsApp sem API paga: monta o texto e abre o link wa.me
// (no PC abre o app WhatsApp para Windows pelo link whatsapp://; o WhatsApp Web fica como alternativa).
import { papelRecibo } from '../lib/recibo'
import { supabase } from '../lib/supabase'
import type { Config, Venda } from '../lib/tipos'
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

// ---------------------------------------------------------------------------
// Recibo como imagem (igual ao impresso), para colar no WhatsApp
// ---------------------------------------------------------------------------

async function configDaLoja(): Promise<Config> {
  const { data, error } = await supabase.from('configuracoes').select('chave, valor')
  if (error) throw new Error(error.message)
  const m = Object.fromEntries((data ?? []).map((c) => [c.chave, c.valor])) as Partial<Config>
  return {
    ...m,
    loja: { nome: 'Avenida 43', subtitulo: '', whatsapp: '', retirada: 'Retirar na Loja', ...(m.loja ?? {}) },
    recibo: { rodape: '', imprimir_separacao: true, ...(m.recibo ?? {}) },
  }
}

async function nomeDoPdv(id: number): Promise<string> {
  const { data } = await supabase.from('dispositivos').select('nome').eq('id', id).maybeSingle()
  return (data?.nome as string | undefined) || `PDV ${id}`
}

/** PNG do recibo no mesmo layout da impressora (em dobro, para ficar nítido no celular do cliente) */
export async function imagemRecibo(r: ReciboResumo, itens: ReciboItem[]): Promise<Blob> {
  const [cfg, pdv] = await Promise.all([configDaLoja(), nomeDoPdv(r.dispositivo_id)])
  const venda: Venda = {
    id: r.id, tipo: r.tipo, dispositivo_id: r.dispositivo_id, numero_local: r.numero_local,
    cliente_id: r.cliente_id, cliente_nome: r.cliente_nome, funcionario_id: null, funcionario_nome: r.funcionario_nome,
    subtotal: r.subtotal, desconto: r.desconto, total: r.total, observacao: r.observacao, criada_em: r.criada_em,
    itens: itens.map((i) => ({ linha: i.linha, variante_id: '', descricao: i.descricao, vendido_por: i.vendido_por,
      quantidade: i.quantidade, preco_unitario: i.preco_unitario, total: i.total })),
    pagamentos: r.pagamentos.map((p) => ({ forma_pagamento_id: p.forma_pagamento_id ?? 0, forma_nome: p.forma_nome, valor: p.valor, troco: p.troco })),
  }
  const papel = await papelRecibo(venda, cfg, pdv, { cancelada: r.status === 'cancelada', escala: 2 })
  return papel.pngBlob()
}

/** Copia a imagem para a área de transferência (Chrome/Edge no PC). false se o navegador não deixar. */
export async function copiarImagem(blob: Blob): Promise<boolean> {
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) return false
  try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); return true }
  catch { return false }
}

export function baixarImagem(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a'); a.href = url; a.download = nome
  document.body.appendChild(a); a.click(); a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export const linkConversa = (telefone: string) => `https://wa.me/${telefone}`

/** Link que abre direto o app WhatsApp para Windows (protocolo whatsapp://), sem passar pelo WhatsApp Web */
export const linkApp = (telefone: string, texto?: string) =>
  `whatsapp://send?phone=${telefone}${texto ? `&text=${encodeURIComponent(texto)}` : ''}`

/** Abre o app do WhatsApp no PC. O Chrome pode perguntar "Abrir WhatsApp?" na primeira vez. */
export function abrirNoApp(url: string) {
  window.location.href = url
}
