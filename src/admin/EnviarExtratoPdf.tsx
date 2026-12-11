// Bloco "Extrato em PDF" do painel do fiado: gera o PDF (logo e cabeçalho da loja) e manda pelo WhatsApp.
// Sem API paga: baixa o PDF, abre a conversa do cliente no app WhatsApp para Windows e o funcionário
// arrasta o arquivo para a conversa. Também dá para só baixar ou abrir o PDF (para imprimir em A4).
import { useEffect, useState } from 'react'
import type { CompraAdm, PagamentoAdm, SaldoAdm } from './fiados'
import { nomeArquivoExtrato, pdfExtrato } from './extratoPdf'
import { abrirNoApp, baixarImagem, linkApp, linkConversa, salvarTelefoneCliente, telefoneDoCliente, telefoneWhatsapp } from './whatsapp'

interface Props {
  saldo: SaldoAdm
  desde: string | null
  dados: { compras: CompraAdm[]; pagamentos: PagamentoAdm[] } | null
}

export function EnviarExtratoPdf({ saldo, desde, dados }: Props) {
  const [doCadastro, setDoCadastro] = useState<string | null>(null)
  const [telefone, setTelefone] = useState('')
  const [salvar, setSalvar] = useState(true)
  const [gerando, setGerando] = useState(false)
  const [msg, setMsg] = useState('')
  const [erro, setErro] = useState('')
  const [web, setWeb] = useState('')

  useEffect(() => {
    let vivo = true
    void telefoneDoCliente(saldo.cliente_id).then((t) => { if (vivo && t) { setDoCadastro(t); setTelefone(t) } }).catch(() => {})
    return () => { vivo = false }
  }, [saldo.cliente_id])

  const numero = telefoneWhatsapp(telefone)
  const podeSalvar = !!numero && telefone.trim() !== (doCadastro ?? '')
  const arquivo = nomeArquivoExtrato(saldo.nome)

  async function gerar() {
    if (!dados) throw new Error('O extrato ainda está carregando.')
    return pdfExtrato({ cliente: saldo.nome, telefone: doCadastro, desde, compras: dados.compras, pagamentos: dados.pagamentos, saldo: saldo.saldo })
  }

  function limpar() { setErro(''); setMsg(''); setWeb('') }

  async function enviar() {
    limpar()
    if (!numero) { setErro('Digite o celular com DDD, ex.: (21) 99999-8888.'); return }
    setGerando(true)
    try {
      const pdf = await gerar()
      baixarImagem(pdf, arquivo)
      abrirNoApp(linkApp(numero))
      setWeb(linkConversa(numero))
      let aviso = `PDF baixado (${arquivo}). Arraste o arquivo da barra de downloads para a conversa do WhatsApp e aperte Enter.`
      if (podeSalvar && salvar) {
        try { await salvarTelefoneCliente(saldo.cliente_id, telefone.trim()); setDoCadastro(telefone.trim()); aviso += ' Telefone salvo no cadastro do cliente.' }
        catch (e) { setErro(`O telefone não foi salvo no cadastro: ${(e as Error).message}`) }
      }
      setMsg(aviso)
    } catch (e) { setErro(`Não deu para gerar o PDF: ${(e as Error).message}`) }
    setGerando(false)
  }

  async function baixar() {
    limpar(); setGerando(true)
    try { baixarImagem(await gerar(), arquivo); setMsg(`PDF baixado (${arquivo}).`) }
    catch (e) { setErro(`Não deu para gerar o PDF: ${(e as Error).message}`) }
    setGerando(false)
  }

  async function abrir() {
    limpar()
    const aba = window.open('', '_blank') // abre já no clique, senão o navegador bloqueia
    setGerando(true)
    try {
      const url = URL.createObjectURL(await gerar())
      if (aba) aba.location.href = url
      else { setMsg('O navegador bloqueou a nova aba. Use "Baixar PDF".'); URL.revokeObjectURL(url) }
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (e) { aba?.close(); setErro(`Não deu para gerar o PDF: ${(e as Error).message}`) }
    setGerando(false)
  }

  return (
    <div className="mov-form whats-form">
      <p><b>Extrato em PDF</b> <small className="suave">com o logo da loja, do período escolhido acima</small></p>
      <div className="whats-campos">
        <label>Celular do cliente
          <input value={telefone} inputMode="tel" placeholder="(21) 9…" onChange={(e) => { setTelefone(e.target.value); setMsg('') }}
            onKeyDown={(e) => { if (e.key === 'Enter') void enviar() }} />
        </label>
        {!doCadastro && <p className="suave pequeno">O cliente não tem telefone no cadastro.</p>}
        {podeSalvar && <label className="adm-check"><input type="checkbox" checked={salvar} onChange={(e) => setSalvar(e.target.checked)} /> Salvar este número no cadastro de {saldo.nome}</label>}
        {erro && <p className="adm-erro">{erro}</p>}
        {msg && <p className="whats-aviso">{msg}{web && <> O WhatsApp não abriu? <a href={web} target="_blank" rel="noopener noreferrer">Abrir no WhatsApp Web</a>.</>}</p>}
        <div className="linha-botoes">
          <button className="adm-botao whats" disabled={!dados || gerando || !telefone.trim()} onClick={() => void enviar()}>
            {gerando ? 'Gerando o PDF…' : 'Enviar PDF pelo WhatsApp'}
          </button>
          <button className="adm-botao secundario" disabled={!dados || gerando} onClick={() => void baixar()}>Baixar PDF</button>
          <button className="adm-botao secundario" disabled={!dados || gerando} onClick={() => void abrir()}>Abrir PDF</button>
        </div>
      </div>
    </div>
  )
}
