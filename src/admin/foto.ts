// Fotos dos produtos: reduz no navegador para 600 px em WebP (leve para os celulares) e envia ao Storage.
import { supabase } from '../lib/supabase'

const BUCKET = 'produtos'
const LADO = 600

/** Recorta no centro (quadrado, como a grade do PDV) e converte para WebP */
export async function prepararFoto(arquivo: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(arquivo)
  const lado = Math.min(bmp.width, bmp.height)
  const destino = Math.min(LADO, lado)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = destino
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, destino, destino)
  ctx.drawImage(bmp, (bmp.width - lado) / 2, (bmp.height - lado) / 2, lado, lado, 0, 0, destino, destino)
  bmp.close()
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/webp', 0.82))
  if (blob && blob.type === 'image/webp') return blob
  return await new Promise<Blob>((ok, falha) => canvas.toBlob((b) => (b ? ok(b) : falha(new Error('Não deu para converter a imagem'))), 'image/jpeg', 0.85))
}

/** Envia a foto e devolve a URL pública. Nome novo a cada troca para o celular não mostrar a foto velha do cache. */
export async function enviarFoto(produtoId: string, arquivo: Blob): Promise<string> {
  const foto = await prepararFoto(arquivo)
  const ext = foto.type === 'image/webp' ? 'webp' : 'jpg'
  const caminho = `${produtoId}/${Date.now()}.${ext}`
  const { error } = await supabase.storage.from(BUCKET).upload(caminho, foto, { contentType: foto.type, cacheControl: '31536000' })
  if (error) throw new Error(traduzir(error.message))
  return supabase.storage.from(BUCKET).getPublicUrl(caminho).data.publicUrl
}

/** Apaga a foto antiga do Storage, se ela estiver lá (as fotos do repositório, /produtos/..., ficam) */
export async function apagarFotoAntiga(url: string | null) {
  const marca = `/storage/v1/object/public/${BUCKET}/`
  if (!url || !url.includes(marca)) return
  await supabase.storage.from(BUCKET).remove([decodeURIComponent(url.split(marca)[1])])
}

function traduzir(msg: string) {
  if (/bucket not found/i.test(msg)) return 'O espaço de fotos ainda não foi criado no Supabase (rode o SQL do passo 3).'
  if (/row-level security|unauthorized/i.test(msg)) return 'Sem permissão para enviar fotos. Entre de novo com a conta da loja.'
  if (/payload too large|exceeded/i.test(msg)) return 'Imagem grande demais.'
  return msg
}

/** Pega a primeira imagem de um arrastar-e-soltar ou de um colar (Ctrl+V) */
export function imagemDe(dados: DataTransfer | null): File | null {
  if (!dados) return null
  for (const f of Array.from(dados.files)) if (f.type.startsWith('image/')) return f
  for (const item of Array.from(dados.items ?? [])) {
    if (item.kind === 'file' && item.type.startsWith('image/')) return item.getAsFile()
  }
  return null
}
