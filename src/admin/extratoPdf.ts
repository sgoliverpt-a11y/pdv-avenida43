// Extrato do fiado em PDF (A4), com o logo da Avenida 43 e cabeçalho: loja, cliente, período,
// data de emissão e quanto o cliente deve. Feito no navegador com jsPDF (carregado só quando usado).
import type { jsPDF as JsPDF } from 'jspdf'
import { supabase } from '../lib/supabase'
import { arred2, brl, qtd } from '../lib/util'
import type { CompraAdm, PagamentoAdm } from './fiados'
import { porDia } from './fiados'

export interface DadosExtratoPdf {
  cliente: string
  telefone: string | null
  /** Início do período (ISO) ou null para todas as compras */
  desde: string | null
  compras: CompraAdm[]
  pagamentos: PagamentoAdm[]
  /** Saldo devedor atual do cliente (todas as compras e pagamentos, não só o período) */
  saldo: number
}

interface Loja { nome: string; subtitulo: string; whatsapp: string }

const VERDE: [number, number, number] = [47, 106, 38]
const VERDE_CLARO: [number, number, number] = [236, 244, 232]
const CINZA: [number, number, number] = [110, 110, 110]
const LINHA: [number, number, number] = [214, 222, 210]
const VERMELHO: [number, number, number] = [176, 38, 30]
const PRETO: [number, number, number] = [30, 30, 30]

const M = 15 // margem (mm)
const LARG = 210
const ALT = 297
const RODAPE = 16 // espaço reservado ao rodapé

// O Helvetica do PDF não tem os espaços especiais que o toLocaleString usa
const limpo = (s: string) => s.replace(/[  ]/g, ' ')
const reais = (v: number) => limpo(brl(v))
const dia = (iso: string | Date) => new Date(iso).toLocaleDateString('pt-BR')
const horaMin = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

async function lojaDoBanco(): Promise<Loja> {
  const { data } = await supabase.from('configuracoes').select('valor').eq('chave', 'loja').maybeSingle()
  const v = (data?.valor ?? {}) as Partial<Loja>
  return { nome: v.nome || 'Avenida 43', subtitulo: v.subtitulo || '', whatsapp: v.whatsapp || '' }
}

/** Logo colorido do app (null se não carregar: o PDF sai sem logo).
 *  No navegador vira um JPEG de 320 px sobre fundo branco, para o PDF ficar leve no WhatsApp. */
async function logoColorido(): Promise<{ url: string; formato: 'PNG' | 'JPEG' } | null> {
  try {
    const r = await fetch('/logo-512.png')
    if (!r.ok) return null
    const b = await r.blob()
    if (typeof document !== 'undefined' && typeof createImageBitmap === 'function') {
      try {
        const img = await createImageBitmap(b)
        const c = document.createElement('canvas'); c.width = 320; c.height = 320
        const ctx = c.getContext('2d')
        if (ctx) {
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 320, 320); ctx.drawImage(img, 0, 0, 320, 320)
          return { url: c.toDataURL('image/jpeg', 0.9), formato: 'JPEG' }
        }
      } catch { /* usa o PNG original */ }
    }
    const url = await new Promise<string>((ok, falha) => {
      const fr = new FileReader()
      fr.onload = () => ok(fr.result as string)
      fr.onerror = () => falha(fr.error)
      fr.readAsDataURL(b)
    })
    return { url, formato: 'PNG' }
  } catch { return null }
}

export function nomeArquivoExtrato(cliente: string) {
  const base = cliente.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase()
  const hoje = new Date()
  const d = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`
  return `extrato-fiado-${base || 'cliente'}-${d}.pdf`
}

export async function pdfExtrato(x: DadosExtratoPdf): Promise<Blob> {
  const [{ jsPDF }, loja, logo] = await Promise.all([import('jspdf'), lojaDoBanco(), logoColorido()])
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const agora = new Date()
  const emitido = `${dia(agora)} às ${horaMin(agora)}`
  const periodo = x.desde ? `De ${dia(x.desde)} a ${dia(agora)}` : 'Todas as compras'
  const totalCompras = arred2(x.compras.reduce((t, c) => t + c.valor, 0))
  const totalPago = arred2(x.pagamentos.reduce((t, p) => t + p.valor, 0))
  doc.setProperties({ title: `Extrato de fiado - ${x.cliente}`, subject: `${loja.nome} - extrato de fiado`, author: loja.nome, creator: loja.nome })

  const cor = (c: [number, number, number]) => doc.setTextColor(c[0], c[1], c[2])
  const fonte = (tam: number, negrito = false) => { doc.setFontSize(tam); doc.setFont('helvetica', negrito ? 'bold' : 'normal') }

  // ---------- Cabeçalho da 1ª página ----------
  let y = M
  const tamLogo = 26
  if (logo) doc.addImage(logo.url, logo.formato, M, y - 2, tamLogo, tamLogo, 'logo', 'FAST')
  const xt = logo ? M + tamLogo + 5 : M
  fonte(20, true); cor(VERDE); doc.text(loja.nome, xt, y + 7)
  fonte(10); cor(CINZA)
  if (loja.subtitulo) doc.text(loja.subtitulo, xt, y + 13)
  if (loja.whatsapp) doc.text(`WhatsApp ${loja.whatsapp}`, xt, y + (loja.subtitulo ? 18.5 : 13))

  fonte(15, true); cor(PRETO); doc.text('EXTRATO DE FIADO', LARG - M, y + 7, { align: 'right' })
  fonte(9); cor(CINZA); doc.text(`Emitido em ${emitido}`, LARG - M, y + 13, { align: 'right' })

  y += tamLogo + 2
  doc.setDrawColor(...VERDE); doc.setLineWidth(0.8); doc.line(M, y, LARG - M, y)
  y += 6

  // ---------- Quadro do cliente ----------
  const altQuadro = 26
  doc.setFillColor(...VERDE_CLARO); doc.roundedRect(M, y, LARG - 2 * M, altQuadro, 2, 2, 'F')
  fonte(8); cor(CINZA); doc.text('CLIENTE', M + 5, y + 6)
  fonte(14, true); cor(PRETO); doc.text(doc.splitTextToSize(limpo(x.cliente), 100)[0] as string, M + 5, y + 12.5)
  fonte(9); cor(CINZA)
  const det = [x.telefone ? `Telefone ${x.telefone}` : '', `Período: ${periodo}`].filter(Boolean)
  det.forEach((t, i) => doc.text(t, M + 5, y + 18 + i * 4.5))
  fonte(8); cor(CINZA); doc.text('TOTAL DEVENDO', LARG - M - 5, y + 6, { align: 'right' })
  fonte(20, true); cor(x.saldo > 0.004 ? VERMELHO : VERDE); doc.text(reais(x.saldo), LARG - M - 5, y + 15, { align: 'right' })
  fonte(8); cor(CINZA); doc.text(`até ${emitido}`, LARG - M - 5, y + 20.5, { align: 'right' })
  y += altQuadro + 5

  // ---------- Resumo do período ----------
  const caixas: [string, string][] = [
    ['Compras no período', reais(totalCompras)],
    ['Pagamentos no período', totalPago ? '-' + reais(totalPago) : reais(0)],
    ['Saldo devedor atual', reais(x.saldo)],
  ]
  const lc = (LARG - 2 * M - 8) / 3
  caixas.forEach(([rot, val], i) => {
    const xc = M + i * (lc + 4)
    doc.setDrawColor(...LINHA); doc.setLineWidth(0.3); doc.roundedRect(xc, y, lc, 14, 1.5, 1.5, 'S')
    fonte(8); cor(CINZA); doc.text(rot, xc + 4, y + 5.5)
    fonte(11, true); cor(PRETO); doc.text(val, xc + 4, y + 11)
  })
  y += 14 + 5

  // ---------- Paginação ----------
  const cabecalhoContinuacao = () => {
    fonte(9, true); cor(VERDE); doc.text(`${loja.nome} - Extrato de fiado`, M, M)
    fonte(9); cor(CINZA); doc.text(limpo(x.cliente), LARG - M, M, { align: 'right' })
    doc.setDrawColor(...LINHA); doc.setLineWidth(0.3); doc.line(M, M + 2.5, LARG - M, M + 2.5)
    return M + 9
  }
  /** Garante `alt` mm livres; se não couber, abre página nova e redesenha o cabeçalho da tabela */
  const caber = (alt: number, cabTabela?: () => void) => {
    if (y + alt <= ALT - RODAPE) return
    doc.addPage(); y = cabecalhoContinuacao()
    cabTabela?.()
  }

  const titulo = (t: string) => {
    caber(22); y += 3
    fonte(12, true); cor(VERDE); doc.text(t, M, y); y += 4
  }

  // ---------- Compras ----------
  // Colunas: Data | Nota | Produto | Qtd | Preço un. | Total
  const C = { data: M + 2, nota: M + 24, prod: M + 41, qtdDir: M + 128, precoDir: M + 154, totalDir: LARG - M - 2 }
  const largProd = 128 - 41 - 18
  const cabCompras = () => {
    doc.setFillColor(...VERDE); doc.rect(M, y, LARG - 2 * M, 7, 'F')
    fonte(8.5, true); doc.setTextColor(255, 255, 255)
    doc.text('Data', C.data, y + 4.8); doc.text('Nota', C.nota, y + 4.8); doc.text('Produto', C.prod, y + 4.8)
    doc.text('Qtd', C.qtdDir, y + 4.8, { align: 'right' }); doc.text('Preço un.', C.precoDir, y + 4.8, { align: 'right' })
    doc.text('Total', C.totalDir, y + 4.8, { align: 'right' })
    y += 7
  }

  titulo('Compras no fiado')
  if (!x.compras.length) {
    fonte(10); cor(CINZA); doc.text('Nenhuma compra no fiado neste período.', M, y + 5); y += 10
  } else {
    caber(20); cabCompras()
    for (const g of porDia(x.compras)) {
      let primeira = true
      for (const c of g.compras) {
        c.itens.forEach((it, k) => {
          fonte(9)
          const linhas = doc.splitTextToSize(limpo(it.descricao), largProd) as string[]
          const alt = Math.max(6, 2 + linhas.length * 4)
          caber(alt, cabCompras)
          cor(PRETO)
          if (primeira) { fonte(9, true); doc.text(g.dia, C.data, y + 4.2); fonte(9) }
          cor(CINZA); if (k === 0) doc.text(c.numero, C.nota, y + 4.2)
          cor(PRETO); doc.text(linhas, C.prod, y + 4.2)
          const peso = it.vendido_por === 'peso'
          doc.text(limpo(`${qtd(it.quantidade, peso)}${peso ? ' kg' : ''}`), C.qtdDir, y + 4.2, { align: 'right' })
          doc.text(reais(it.preco_unitario), C.precoDir, y + 4.2, { align: 'right' })
          doc.text(reais(it.total), C.totalDir, y + 4.2, { align: 'right' })
          y += alt
          doc.setDrawColor(...LINHA); doc.setLineWidth(0.2); doc.line(M, y, LARG - M, y)
          primeira = false
        })
      }
      caber(7, cabCompras)
      doc.setFillColor(...VERDE_CLARO); doc.rect(M, y, LARG - 2 * M, 6.5, 'F')
      fonte(9, true); cor(PRETO)
      doc.text(`Total do dia ${g.dia}`, C.prod, y + 4.5)
      doc.text(reais(g.total), C.totalDir, y + 4.5, { align: 'right' })
      y += 6.5 + 1
    }
    caber(9)
    fonte(10, true); cor(PRETO)
    doc.text('Total das compras no período', C.prod, y + 5.5)
    doc.text(reais(totalCompras), C.totalDir, y + 5.5, { align: 'right' })
    y += 12
  }

  // ---------- Pagamentos ----------
  if (x.pagamentos.length) {
    const P = { data: M + 2, forma: M + 30, obs: M + 70, valorDir: LARG - M - 2 }
    const cabPag = () => {
      doc.setFillColor(...VERDE); doc.rect(M, y, LARG - 2 * M, 7, 'F')
      fonte(8.5, true); doc.setTextColor(255, 255, 255)
      doc.text('Data', P.data, y + 4.8); doc.text('Forma', P.forma, y + 4.8); doc.text('Observação', P.obs, y + 4.8)
      doc.text('Valor', P.valorDir, y + 4.8, { align: 'right' })
      y += 7
    }
    titulo('Pagamentos recebidos')
    caber(16); cabPag()
    for (const p of x.pagamentos) {
      fonte(9)
      const obs = doc.splitTextToSize(limpo(p.observacao ?? ''), P.valorDir - 30 - P.obs) as string[]
      const alt = Math.max(6, 2 + obs.length * 4)
      caber(alt, cabPag)
      cor(PRETO); doc.text(dia(p.criado_em), P.data, y + 4.2)
      doc.text(limpo(p.forma_nome), P.forma, y + 4.2)
      cor(CINZA); if (obs[0]) doc.text(obs, P.obs, y + 4.2)
      cor(PRETO); doc.text('-' + reais(p.valor), P.valorDir, y + 4.2, { align: 'right' })
      y += alt
      doc.setDrawColor(...LINHA); doc.setLineWidth(0.2); doc.line(M, y, LARG - M, y)
    }
    caber(9)
    fonte(10, true); cor(PRETO)
    doc.text('Total pago no período', P.obs, y + 5.5)
    doc.text('-' + reais(totalPago), P.valorDir, y + 5.5, { align: 'right' })
    y += 12
  }

  // ---------- Total devendo ----------
  caber(x.desde ? 24 : 18)
  doc.setFillColor(...VERDE); doc.roundedRect(M, y, LARG - 2 * M, 13, 2, 2, 'F')
  fonte(12, true); doc.setTextColor(255, 255, 255)
  doc.text('TOTAL DEVENDO', M + 5, y + 8.5)
  fonte(15, true); doc.text(reais(x.saldo), LARG - M - 5, y + 8.8, { align: 'right' })
  y += 13
  if (x.desde) {
    fonte(8); cor(CINZA)
    doc.text('O total devendo considera todas as compras e pagamentos do cliente, não só o período acima.', M, y + 5)
  }

  rodapes(doc, loja, emitido)
  return doc.output('blob')
}

function rodapes(doc: JsPDF, loja: Loja, emitido: string) {
  const n = doc.getNumberOfPages()
  const texto = [loja.nome, loja.subtitulo, loja.whatsapp && `WhatsApp ${loja.whatsapp}`].filter(Boolean).join('  ·  ')
  for (let i = 1; i <= n; i++) {
    doc.setPage(i)
    doc.setDrawColor(...LINHA); doc.setLineWidth(0.3); doc.line(M, ALT - 12, LARG - M, ALT - 12)
    doc.setFontSize(8); doc.setFont('helvetica', 'normal'); doc.setTextColor(...CINZA)
    doc.text(texto, M, ALT - 7.5)
    doc.text(`Emitido em ${emitido}  ·  Página ${i} de ${n}`, LARG - M, ALT - 7.5, { align: 'right' })
  }
}
