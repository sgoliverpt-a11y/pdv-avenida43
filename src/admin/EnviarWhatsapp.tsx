// Bloco "Enviar pelo WhatsApp" do painel do recibo: telefone do cadastro do cliente (ou digitado).
// Principal: manda a IMAGEM do recibo (igual à impressa). Sem API paga: copia a imagem, abre a conversa
// do cliente no app WhatsApp para Windows e o funcionário cola (Ctrl+V) e envia. Ainda dá para mandar como texto.
// Se o app não abrir, há o link para o WhatsApp Web.
// Sem cliente ou sem telefone, digita na hora e pode salvar no cadastro.
import { useEffect, useState } from 'react'
import { numeroVenda } from '../lib/util'
import type { ReciboItem, ReciboResumo } from './vendas'
import {
  abrirNoApp, baixarImagem, copiarImagem, imagemRecibo, linkApp, linkConversa, linkWhatsapp, lojaParaTexto, salvarTelefoneCliente,
  telefoneDoCliente, telefoneWhatsapp, textoRecibo, type LojaTexto,
} from './whatsapp'

export function EnviarWhatsapp({ recibo: r, itens }: { recibo: ReciboResumo; itens: ReciboItem[] }) {
  const [loja, setLoja] = useState<LojaTexto | null>(null)
  const [imagem, setImagem] = useState<{ blob: Blob; url: string } | null>(null)
  const [erroImagem, setErroImagem] = useState('')
  const [doCadastro, setDoCadastro] = useState<string | null>(null)
  const [telefone, setTelefone] = useState('')
  const [salvar, setSalvar] = useState(true)
  const [msg, setMsg] = useState('')
  const [erro, setErro] = useState('')
  const [web, setWeb] = useState('') // link do WhatsApp Web, caso o app do Windows não abra

  useEffect(() => {
    let vivo = true
    void lojaParaTexto().then((l) => vivo && setLoja(l)).catch(() => vivo && setLoja({ nome: 'Avenida 43', whatsapp: '' }))
    if (r.cliente_id) void telefoneDoCliente(r.cliente_id).then((t) => { if (vivo && t) { setDoCadastro(t); setTelefone(t) } }).catch(() => {})
    return () => { vivo = false }
  }, [r.cliente_id])

  // A imagem fica pronta ao abrir o recibo: no clique ela já vai direto para a área de transferência
  useEffect(() => {
    let vivo = true
    let url = ''
    setImagem(null); setErroImagem('')
    imagemRecibo(r, itens)
      .then((blob) => { if (!vivo) return; url = URL.createObjectURL(blob); setImagem({ blob, url }) })
      .catch((e: Error) => vivo && setErroImagem(`Não deu para gerar a imagem do recibo: ${e.message}`))
    return () => { vivo = false; if (url) URL.revokeObjectURL(url) }
  }, [r, itens])

  const numero = telefoneWhatsapp(telefone)
  const texto = loja ? textoRecibo(r, itens, loja) : ''
  const podeSalvar = !!r.cliente_id && !!numero && telefone.trim() !== (doCadastro ?? '')
  const nomeArquivo = `recibo-${numeroVenda(r.dispositivo_id, r.numero_local)}.png`

  /** Confere o número antes de abrir o WhatsApp */
  function conferir() {
    setErro(''); setMsg(''); setWeb('')
    if (!numero) { setErro('Digite o celular com DDD, ex.: (21) 99999-8888.'); return false }
    return true
  }

  /** Depois de abrir a conversa: guarda o número novo no cadastro, se pedido */
  async function guardarTelefone(aviso: string) {
    if (!(podeSalvar && salvar)) { setMsg(aviso); return }
    try { await salvarTelefoneCliente(r.cliente_id!, telefone.trim()); setDoCadastro(telefone.trim()); setMsg(`${aviso} Telefone salvo no cadastro do cliente.`) }
    catch (e) { setMsg(aviso); setErro(`O telefone não foi salvo no cadastro: ${(e as Error).message}`) }
  }

  async function enviarImagem() {
    if (!imagem || !conferir()) return
    const copiou = await copiarImagem(imagem.blob)
    if (!copiou) baixarImagem(imagem.blob, nomeArquivo)
    abrirNoApp(linkApp(numero!))
    setWeb(linkConversa(numero!))
    await guardarTelefone(copiou
      ? 'Imagem copiada. Na conversa do WhatsApp, aperte Ctrl+V e depois Enter.'
      : `O navegador não deixou copiar, então a imagem foi baixada (${nomeArquivo}). Arraste o arquivo para a conversa do WhatsApp.`)
  }

  async function enviarTexto() {
    if (!conferir()) return
    abrirNoApp(linkApp(numero!, texto))
    setWeb(linkWhatsapp(numero!, texto))
    await guardarTelefone('Conversa aberta com o recibo em texto.')
  }

  async function copiarTexto() {
    setErro('')
    try { await navigator.clipboard.writeText(texto); setMsg('Texto do recibo copiado.') }
    catch { setErro('Não deu para copiar.') }
  }

  return (
    <div className="mov-form whats-form">
      <p><b>Enviar pelo WhatsApp</b></p>
      <div className="whats-corpo">
        <div className="whats-campos">
          <label>Celular do cliente
            <input value={telefone} inputMode="tel" placeholder="(21) 9…" onChange={(e) => { setTelefone(e.target.value); setMsg('') }}
              onKeyDown={(e) => { if (e.key === 'Enter') void enviarImagem() }} />
          </label>
          {!r.cliente_id && <p className="suave pequeno">Venda sem cliente cadastrado: o número não fica salvo.</p>}
          {r.cliente_id && !doCadastro && <p className="suave pequeno">O cliente não tem telefone no cadastro.</p>}
          {podeSalvar && <label className="adm-check"><input type="checkbox" checked={salvar} onChange={(e) => setSalvar(e.target.checked)} /> Salvar este número no cadastro de {r.cliente_nome}</label>}
          {erroImagem && <p className="adm-erro">{erroImagem}</p>}
          {erro && <p className="adm-erro">{erro}</p>}
          {msg && <p className="whats-aviso">{msg}{web && <> O WhatsApp não abriu? <a href={web} target="_blank" rel="noopener noreferrer">Abrir no WhatsApp Web</a>.</>}</p>}
          <div className="linha-botoes">
            <button className="adm-botao whats" disabled={!imagem || !telefone.trim()} onClick={() => void enviarImagem()}>
              {imagem || erroImagem ? 'Enviar imagem pelo WhatsApp' : 'Preparando a imagem…'}
            </button>
            <button className="adm-botao secundario" disabled={!loja || !telefone.trim()} onClick={() => void enviarTexto()}>Enviar como texto</button>
          </div>
          <div className="linha-botoes">
            <button className="adm-link" disabled={!imagem} onClick={() => imagem && baixarImagem(imagem.blob, nomeArquivo)}>Baixar imagem</button>
            <button className="adm-link" disabled={!loja} onClick={() => void copiarTexto()}>Copiar texto</button>
          </div>
        </div>
        {imagem && <img className="whats-previa" src={imagem.url} alt={`Imagem do recibo ${numeroVenda(r.dispositivo_id, r.numero_local)}`} />}
      </div>
    </div>
  )
}
