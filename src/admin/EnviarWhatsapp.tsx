// Bloco "Enviar pelo WhatsApp" do painel do recibo: telefone do cadastro do cliente (ou digitado),
// abre o WhatsApp com a mensagem pronta. Sem cliente ou sem telefone, digita na hora e pode salvar no cadastro.
import { useEffect, useState } from 'react'
import type { ReciboItem, ReciboResumo } from './vendas'
import { linkWhatsapp, lojaParaTexto, salvarTelefoneCliente, telefoneDoCliente, telefoneWhatsapp, textoRecibo, type LojaTexto } from './whatsapp'

export function EnviarWhatsapp({ recibo: r, itens }: { recibo: ReciboResumo; itens: ReciboItem[] }) {
  const [loja, setLoja] = useState<LojaTexto | null>(null)
  const [doCadastro, setDoCadastro] = useState<string | null>(null)
  const [telefone, setTelefone] = useState('')
  const [salvar, setSalvar] = useState(true)
  const [msg, setMsg] = useState('')
  const [erro, setErro] = useState('')

  useEffect(() => {
    let vivo = true
    void lojaParaTexto().then((l) => vivo && setLoja(l)).catch(() => vivo && setLoja({ nome: 'Avenida 43', whatsapp: '' }))
    if (r.cliente_id) void telefoneDoCliente(r.cliente_id).then((t) => { if (vivo && t) { setDoCadastro(t); setTelefone(t) } }).catch(() => {})
    return () => { vivo = false }
  }, [r.cliente_id])

  const numero = telefoneWhatsapp(telefone)
  const texto = loja ? textoRecibo(r, itens, loja) : ''
  const podeSalvar = !!r.cliente_id && !!numero && telefone.trim() !== (doCadastro ?? '')

  async function enviar() {
    setErro(''); setMsg('')
    if (!numero) { setErro('Digite o celular com DDD, ex.: (21) 99999-8888.'); return }
    window.open(linkWhatsapp(numero, texto), '_blank', 'noopener')
    if (podeSalvar && salvar) {
      try { await salvarTelefoneCliente(r.cliente_id!, telefone.trim()); setDoCadastro(telefone.trim()); setMsg('Telefone salvo no cadastro do cliente.') }
      catch (e) { setErro(`O WhatsApp abriu, mas o telefone não foi salvo: ${(e as Error).message}`) }
    }
  }

  async function copiar() {
    setErro('')
    try { await navigator.clipboard.writeText(texto); setMsg('Texto do recibo copiado.') }
    catch { setErro('Não deu para copiar.') }
  }

  return (
    <div className="mov-form whats-form">
      <p><b>Enviar pelo WhatsApp</b></p>
      <label>Celular do cliente
        <input value={telefone} inputMode="tel" placeholder="(21) 9…" onChange={(e) => { setTelefone(e.target.value); setMsg('') }}
          onKeyDown={(e) => { if (e.key === 'Enter') void enviar() }} />
      </label>
      {!r.cliente_id && <p className="suave pequeno">Venda sem cliente cadastrado: o número não fica salvo.</p>}
      {r.cliente_id && !doCadastro && <p className="suave pequeno">O cliente não tem telefone no cadastro.</p>}
      {podeSalvar && <label className="adm-check"><input type="checkbox" checked={salvar} onChange={(e) => setSalvar(e.target.checked)} /> Salvar este número no cadastro de {r.cliente_nome}</label>}
      {erro && <p className="adm-erro">{erro}</p>}
      {msg && <p className="suave pequeno">{msg}</p>}
      <div className="linha-botoes">
        <button className="adm-botao whats" disabled={!loja || !telefone.trim()} onClick={() => void enviar()}>Enviar pelo WhatsApp</button>
        <button className="adm-botao secundario" disabled={!loja} onClick={() => void copiar()}>Copiar texto</button>
      </div>
    </div>
  )
}
