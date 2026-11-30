// Configurações: dados da loja e do recibo (com prévia de 32 colunas), formas de pagamento,
// impressoras e celulares (PDVs). Os celulares pegam as mudanças na próxima atualização do catálogo.
import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { dataHora } from '../lib/util'

interface Loja { nome: string; subtitulo: string; whatsapp: string; retirada: string }
interface Recibo { rodape: string; imprimir_separacao: boolean }
interface Forma { id: number; nome: string; tipo: string; ordem: number; ativo: boolean }
interface Impressora { id: number; nome: string; funcao: 'recibo' | 'separacao' | 'ambos'; ativo: boolean }
interface Dispositivo { id: number; nome: string; ativo: boolean }
interface Trabalho { id: string; tipo: string; status: string; erro: string | null; tentativas: number; criado_em: string; impressora_id: number; pedido_por: number | null; impresso_por: number | null }

const TIPOS_FORMA: [string, string][] = [['pix', 'PIX'], ['dinheiro', 'Dinheiro (calcula troco)'], ['cartao', 'Cartão'], ['outro', 'Outro']]
const sem = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '')
const centro = (s: string) => { const t = sem(s).slice(0, 32); return ' '.repeat(Math.max(0, Math.floor((32 - t.length) / 2))) + t }
const quebrar = (s: string) => sem(s).match(/.{1,32}(\s|$)|\S+/g)?.map((x) => centro(x.trim())) ?? []

export function Configuracoes() {
  const [aba, setAba] = useState<'recibo' | 'formas' | 'impressoras' | 'celulares'>('recibo')
  const [aviso, setAviso] = useState('')
  const mostrar = (m: string) => { setAviso(m); window.setTimeout(() => setAviso((a) => (a === m ? '' : a)), 3500) }
  return (
    <section>
      <header className="adm-topo">
        <div><h1>Configurações</h1><p className="suave">As mudanças chegam aos celulares na próxima atualização do catálogo (ao abrir o PDV ou em Menu › Atualizar).</p></div>
      </header>
      <div className="adm-abas abas-rel" style={{ marginTop: 16 }}>
        {([['recibo', 'Loja e recibo'], ['formas', 'Formas de pagamento'], ['impressoras', 'Impressoras'], ['celulares', 'Celulares (PDVs)']] as const).map(([a, n]) => (
          <button key={a} className={aba === a ? 'ativo' : ''} onClick={() => setAba(a)}>{n}</button>
        ))}
      </div>
      {aba === 'recibo' ? <LojaRecibo onAviso={mostrar} /> : aba === 'formas' ? <Formas onAviso={mostrar} /> : aba === 'impressoras' ? <Impressoras onAviso={mostrar} /> : <Celulares onAviso={mostrar} />}
      {aviso && <div className="adm-aviso" role="status">{aviso}</div>}
    </section>
  )
}

function LojaRecibo({ onAviso }: { onAviso: (m: string) => void }) {
  const [loja, setLoja] = useState<Loja | null>(null)
  const [recibo, setRecibo] = useState<Recibo | null>(null)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    void supabase.from('configuracoes').select('chave, valor').then(({ data, error }) => {
      if (error) { setErro(error.message); return }
      const m = Object.fromEntries((data ?? []).map((c) => [c.chave, c.valor]))
      setLoja({ nome: '', subtitulo: '', whatsapp: '', retirada: 'Retirar na Loja', ...(m.loja ?? {}) })
      setRecibo({ rodape: '', imprimir_separacao: true, ...(m.recibo ?? {}) })
    })
  }, [])

  async function salvar(ev: React.FormEvent) {
    ev.preventDefault()
    if (!loja || !recibo) return
    if (!loja.nome.trim()) { setErro('O nome da loja não pode ficar vazio.'); return }
    setSalvando(true); setErro('')
    const { error } = await supabase.from('configuracoes').upsert([{ chave: 'loja', valor: loja }, { chave: 'recibo', valor: recibo }])
    setSalvando(false)
    if (error) setErro(error.message); else onAviso('Loja e recibo salvos.')
  }

  if (!loja || !recibo) return erro ? <p className="adm-erro">{erro}</p> : <p className="suave">Carregando…</p>
  const mudar = (k: keyof Loja) => (e: React.ChangeEvent<HTMLInputElement>) => setLoja({ ...loja, [k]: e.target.value })
  const previa = [
    centro(loja.nome), ...(loja.subtitulo ? quebrar(loja.subtitulo) : []), '',
    'Pedido: Casa Tras os Montes', 'Cliente: Casa Tras os Montes', 'Funcionario: Leonardo', 'PDV: PDV 2',
    '-'.repeat(32), sem(loja.retirada || 'Retirar na Loja'), '-'.repeat(32),
    'Tomate Italiano Kg      R$39,95', '  5,000 kg x R$7,99', '-'.repeat(32),
    'Total                   R$39,95', 'PIX                     R$39,95', '-'.repeat(32),
    ...(recibo.rodape ? quebrar(recibo.rodape) : []),
    centro('Voce sabia que pode fazer seu'), centro('pedido com antecedencia pelo'), centro(`nosso WhatsApp? ${loja.whatsapp}`),
  ]
  return (
    <div className="config-recibo">
      <form className="adm-campos" onSubmit={salvar}>
        <label className="largo">Nome da loja (topo do recibo)<input value={loja.nome} onChange={mudar('nome')} /></label>
        <label className="largo">Subtítulo<input value={loja.subtitulo} onChange={mudar('subtitulo')} /></label>
        <label>WhatsApp<input value={loja.whatsapp} onChange={mudar('whatsapp')} /></label>
        <label>Texto de retirada<input value={loja.retirada} onChange={mudar('retirada')} /></label>
        <label className="largo">Rodapé do recibo<input value={recibo.rodape} placeholder="Ex.: Obrigado pela preferência!" onChange={(e) => setRecibo({ ...recibo, rodape: e.target.value })} /></label>
        <label className="adm-check largo"><input type="checkbox" checked={recibo.imprimir_separacao} onChange={(e) => setRecibo({ ...recibo, imprimir_separacao: e.target.checked })} /> Imprimir a separação junto com o recibo em toda venda</label>
        {erro && <p className="adm-erro largo">{erro}</p>}
        <div className="largo"><button className="adm-botao" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</button></div>
        <LogoRecibo onAviso={onAviso} />
        <p className="suave pequeno largo">A impressora não imprime acentos; eles são tirados na hora de imprimir, como na prévia.</p>
      </form>
      <div>
        <small className="suave">Prévia do recibo (58 mm)</small>
        <pre className="previa-recibo">{previa.join('\n')}</pre>
      </div>
    </div>
  )
}

function Formas({ onAviso }: { onAviso: (m: string) => void }) {
  const [lista, setLista] = useState<Forma[] | null>(null)
  const [erro, setErro] = useState('')
  const [novo, setNovo] = useState({ nome: '', tipo: 'cartao' })
  const carregar = useCallback(async () => {
    const { data, error } = await supabase.from('formas_pagamento').select('id, nome, tipo, ordem, ativo').order('ordem').order('id')
    if (error) setErro(error.message); else setLista(data)
  }, [])
  useEffect(() => { void carregar() }, [carregar])

  async function atualizar(f: Forma, d: Partial<Forma>, msg?: string) {
    const { error } = await supabase.from('formas_pagamento').update(d).eq('id', f.id)
    if (error) { setErro(error.message); return }
    await carregar(); if (msg) onAviso(msg)
  }
  async function mover(i: number, dir: -1 | 1) {
    if (!lista) return
    const nova = [...lista]; const j = i + dir
    if (j < 0 || j >= nova.length) return
    ;[nova[i], nova[j]] = [nova[j], nova[i]]
    setLista(nova)
    for (const [k, f] of nova.entries()) if (f.ordem !== k + 1) await supabase.from('formas_pagamento').update({ ordem: k + 1 }).eq('id', f.id)
    await carregar()
  }
  async function adicionar(ev: React.FormEvent) {
    ev.preventDefault()
    const n = novo.nome.trim()
    if (!n) return
    const { error } = await supabase.from('formas_pagamento').insert({ nome: n, tipo: novo.tipo, ordem: (lista?.length ?? 0) + 1 })
    if (error) { setErro(error.message.includes('duplicate') ? `Já existe a forma ${n}.` : error.message); return }
    setNovo({ nome: '', tipo: 'cartao' }); await carregar(); onAviso(`${n} adicionada.`)
  }

  if (!lista) return erro ? <p className="adm-erro">{erro}</p> : <p className="suave">Carregando…</p>
  return <>
    <p className="suave">A ordem é a dos botões na tela de cobrar. Desativar tira a forma dos celulares sem mexer nas vendas antigas.</p>
    <table className="adm-lista">
      <thead><tr><th>Ordem</th><th>Nome</th><th>Tipo</th><th>Situação</th><th /></tr></thead>
      <tbody>
        {lista.map((f, i) => (
          <tr key={f.id} className={f.ativo ? '' : 'riscado'}>
            <td className="nowrap">
              <button className="adm-seta" disabled={i === 0} onClick={() => void mover(i, -1)} aria-label="Subir">▲</button>
              <button className="adm-seta" disabled={i === lista.length - 1} onClick={() => void mover(i, 1)} aria-label="Descer">▼</button>
            </td>
            <td><input className="input-tabela" defaultValue={f.nome} onBlur={(e) => { const n = e.target.value.trim(); if (n && n !== f.nome) void atualizar(f, { nome: n }, `Renomeada para ${n}.`) }} /></td>
            <td>{f.tipo === 'fiado' ? <span className="suave">Fiado (exige cliente)</span> : (
              <select value={f.tipo} onChange={(e) => void atualizar(f, { tipo: e.target.value })}>
                {TIPOS_FORMA.map(([t, n]) => <option key={t} value={t}>{n}</option>)}
              </select>
            )}</td>
            <td>{f.ativo ? <span className="tipo-mov t-entrada">ativa</span> : <span className="tipo-mov">desativada</span>}</td>
            <td className="num"><button className={`adm-link${f.ativo ? ' perigo' : ''}`} onClick={() => void atualizar(f, { ativo: !f.ativo }, f.ativo ? `${f.nome} desativada.` : `${f.nome} ativada.`)}>{f.ativo ? 'desativar' : 'ativar'}</button></td>
          </tr>
        ))}
      </tbody>
    </table>
    <form className="mov-form linha-form" onSubmit={adicionar} style={{ marginTop: 16 }}>
      <label>Nova forma<input value={novo.nome} placeholder="Ex.: Vale-refeição" onChange={(e) => setNovo({ ...novo, nome: e.target.value })} /></label>
      <label>Tipo<select value={novo.tipo} onChange={(e) => setNovo({ ...novo, tipo: e.target.value })}>{TIPOS_FORMA.map(([t, n]) => <option key={t} value={t}>{n}</option>)}</select></label>
      <button className="adm-botao" disabled={!novo.nome.trim()}>Adicionar</button>
    </form>
    {erro && <p className="adm-erro">{erro}</p>}
  </>
}

function Impressoras({ onAviso }: { onAviso: (m: string) => void }) {
  const [lista, setLista] = useState<Impressora[] | null>(null)
  const [fila, setFila] = useState<Trabalho[]>([])
  const [disps, setDisps] = useState<Map<number, string>>(new Map())
  const [erro, setErro] = useState('')
  const carregar = useCallback(async () => {
    const [i, f, d] = await Promise.all([
      supabase.from('impressoras').select('id, nome, funcao, ativo').order('id'),
      supabase.from('fila_impressao').select('id, tipo, status, erro, tentativas, criado_em, impressora_id, pedido_por, impresso_por').order('criado_em', { ascending: false }).limit(30),
      supabase.from('dispositivos').select('id, nome'),
    ])
    const e = i.error ?? f.error ?? d.error
    if (e) { setErro(e.message); return }
    setLista(i.data as Impressora[]); setFila(f.data as Trabalho[]); setDisps(new Map((d.data ?? []).map((x) => [x.id, x.nome])))
  }, [])
  useEffect(() => { void carregar() }, [carregar])

  async function atualizar(p: Impressora, d: Partial<Impressora>, msg: string) {
    const { error } = await supabase.from('impressoras').update(d).eq('id', p.id)
    if (error) { setErro(error.message); return }
    await carregar(); onAviso(msg)
  }

  if (!lista) return erro ? <p className="adm-erro">{erro}</p> : <p className="suave">Carregando…</p>
  const nomeImp = new Map(lista.map((p) => [p.id, p.nome]))
  const pendentes = fila.filter((t) => t.status === 'pendente' || t.status === 'imprimindo').length
  return <>
    <p className="suave">As Kapbom são escolhidas pelo Bluetooth em cada celular (Menu › Impressoras). Aqui ficam o nome e o que cada uma imprime.</p>
    <table className="adm-lista">
      <thead><tr><th>Nome</th><th>Imprime</th><th>Situação</th><th /></tr></thead>
      <tbody>
        {lista.map((p) => (
          <tr key={p.id} className={p.ativo ? '' : 'riscado'}>
            <td><input className="input-tabela" defaultValue={p.nome} onBlur={(e) => { const n = e.target.value.trim(); if (n && n !== p.nome) void atualizar(p, { nome: n }, `Impressora renomeada para ${n}.`) }} /></td>
            <td><select value={p.funcao} onChange={(e) => void atualizar(p, { funcao: e.target.value as Impressora['funcao'] }, 'Função salva.')}>
              <option value="recibo">Recibo do cliente</option><option value="separacao">Separação</option><option value="ambos">Os dois</option>
            </select></td>
            <td>{p.ativo ? <span className="tipo-mov t-entrada">ativa</span> : <span className="tipo-mov">desativada</span>}</td>
            <td className="num"><button className={`adm-link${p.ativo ? ' perigo' : ''}`} onClick={() => void atualizar(p, { ativo: !p.ativo }, p.ativo ? `${p.nome} desativada.` : `${p.nome} ativada.`)}>{p.ativo ? 'desativar' : 'ativar'}</button></td>
          </tr>
        ))}
      </tbody>
    </table>

    <div className="extrato-topo"><h3>Fila de impressão {pendentes > 0 && <span className="selo-alerta">{pendentes} esperando</span>}</h3>
      <button className="adm-botao secundario" onClick={() => void carregar()}>Atualizar</button></div>
    {!fila.length ? <p className="suave">Nada na fila compartilhada ainda.</p> : (
      <table className="adm-lista compacta">
        <thead><tr><th>Quando</th><th>Impressora</th><th>Tipo</th><th>Pedido por</th><th>Impresso por</th><th>Situação</th></tr></thead>
        <tbody>
          {fila.map((t) => (
            <tr key={t.id}>
              <td className="nowrap">{dataHora(t.criado_em)}</td>
              <td>{nomeImp.get(t.impressora_id) ?? t.impressora_id}</td>
              <td>{t.tipo === 'separacao' ? 'Separação' : t.tipo === 'recibo' ? 'Recibo' : 'Teste'}</td>
              <td className="suave">{t.pedido_por ? disps.get(t.pedido_por) : ''}</td>
              <td className="suave">{t.impresso_por ? disps.get(t.impresso_por) : ''}</td>
              <td>
                <span className={`tipo-mov ${t.status === 'impresso' ? 't-entrada' : t.status === 'erro' ? 't-perda' : 't-contagem'}`}>{t.status}</span>
                {t.erro && <small className="suave"> {t.erro}</small>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    )}
    {erro && <p className="adm-erro">{erro}</p>}
  </>
}

function Celulares({ onAviso }: { onAviso: (m: string) => void }) {
  const [lista, setLista] = useState<Dispositivo[] | null>(null)
  const [erro, setErro] = useState('')
  const [novo, setNovo] = useState('')
  const carregar = useCallback(async () => {
    const { data, error } = await supabase.from('dispositivos').select('id, nome, ativo').order('id')
    if (error) setErro(error.message); else setLista(data)
  }, [])
  useEffect(() => { void carregar() }, [carregar])

  async function atualizar(d: Dispositivo, x: Partial<Dispositivo>, msg: string) {
    const { error } = await supabase.from('dispositivos').update(x).eq('id', d.id)
    if (error) { setErro(error.message.includes('duplicate') ? 'Já existe um celular com esse nome.' : error.message); return }
    await carregar(); onAviso(msg)
  }
  async function adicionar(ev: React.FormEvent) {
    ev.preventDefault()
    const n = novo.trim()
    if (!n) return
    const { error } = await supabase.from('dispositivos').insert({ nome: n })
    if (error) { setErro(error.message.includes('duplicate') ? 'Já existe um celular com esse nome.' : error.message); return }
    setNovo(''); await carregar(); onAviso(`${n} adicionado.`)
  }

  if (!lista) return erro ? <p className="adm-erro">{erro}</p> : <p className="suave">Carregando…</p>
  return <>
    <p className="suave">Cada celular escolhe o seu na primeira vez ("Qual é este celular?"). O número aparece no recibo e na numeração das vendas (ex.: 2-0015).</p>
    <table className="adm-lista">
      <thead><tr><th>Nº</th><th>Nome</th><th>Situação</th><th /></tr></thead>
      <tbody>
        {lista.map((d) => (
          <tr key={d.id} className={d.ativo ? '' : 'riscado'}>
            <td><b>{d.id}</b></td>
            <td><input className="input-tabela" defaultValue={d.nome} onBlur={(e) => { const n = e.target.value.trim(); if (n && n !== d.nome) void atualizar(d, { nome: n }, `Renomeado para ${n}.`) }} /></td>
            <td>{d.ativo ? <span className="tipo-mov t-entrada">ativo</span> : <span className="tipo-mov">desativado</span>}</td>
            <td className="num"><button className={`adm-link${d.ativo ? ' perigo' : ''}`} onClick={() => void atualizar(d, { ativo: !d.ativo }, d.ativo ? `${d.nome} desativado.` : `${d.nome} ativado.`)}>{d.ativo ? 'desativar' : 'ativar'}</button></td>
          </tr>
        ))}
      </tbody>
    </table>
    <form className="mov-form linha-form" onSubmit={adicionar} style={{ marginTop: 16 }}>
      <label>Novo celular<input value={novo} placeholder="Ex.: PDV 5" onChange={(e) => setNovo(e.target.value)} /></label>
      <button className="adm-botao" disabled={!novo.trim()}>Adicionar</button>
    </form>
    {erro && <p className="adm-erro">{erro}</p>}
  </>
}

// Logo do topo do recibo: o PC reduz para 384 px (largura da Kapbom 58 mm), em tons de cinza,
// e guarda em configuracoes.logo_recibo. A prévia mostra como sai na térmica (preto e branco).
function LogoRecibo({ onAviso }: { onAviso: (m: string) => void }) {
  const [imagem, setImagem] = useState<string | null>(null)
  const [previa, setPrevia] = useState('')
  const [erro, setErro] = useState('')
  useEffect(() => {
    void supabase.from('configuracoes').select('valor').eq('chave', 'logo_recibo').maybeSingle()
      .then(({ data }) => setImagem((data?.valor as { imagem?: string } | null)?.imagem ?? null))
  }, [])
  const atual = imagem || '/logo-recibo.png'
  useEffect(() => { void termica(atual).then(setPrevia).catch(() => setPrevia('')) }, [atual])

  async function escolher(arquivo: File | undefined) {
    if (!arquivo) return
    setErro('')
    try {
      const url = URL.createObjectURL(arquivo)
      const img = new Image(); img.src = url; await img.decode()
      const larg = Math.min(384, img.width), alt = Math.round(img.height * (larg / img.width))
      const c = document.createElement('canvas'); c.width = larg; c.height = alt
      const ctx = c.getContext('2d')!
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, larg, alt); ctx.drawImage(img, 0, 0, larg, alt)
      URL.revokeObjectURL(url)
      await salvar(c.toDataURL('image/png'))
    } catch (e) { setErro('Não consegui ler a imagem: ' + (e as Error).message) }
  }

  async function salvar(nova: string | null) {
    const { error } = await supabase.from('configuracoes').upsert({ chave: 'logo_recibo', valor: { imagem: nova } })
    if (error) { setErro(error.message); return }
    setImagem(nova)
    onAviso(nova ? 'Logo do recibo trocado.' : 'Voltou para o logo padrão.')
  }

  return (
    <div className="largo logo-recibo">
      <span>Logo no topo do recibo</span>
      <div className="logo-recibo-linha">
        {previa && <img src={previa} alt="Como o logo sai na impressora" width={140} />}
        <div>
          <label className="adm-botao secundario">Trocar logo<input type="file" accept="image/*" hidden onChange={(e) => void escolher(e.target.files?.[0])} /></label>
          {imagem && <button type="button" className="adm-link" onClick={() => void salvar(null)}>Voltar ao logo padrão</button>}
          <p className="suave pequeno">A prévia mostra como sai na térmica: só preto e branco. Logos com fundo branco e traço escuro saem melhor.</p>
        </div>
      </div>
      {erro && <p className="adm-erro">{erro}</p>}
    </div>
  )
}

/** Simula a impressão térmica (1 bit, pontilhado) para a prévia */
async function termica(fonte: string) {
  const { imagemParaBits } = await import('../lib/escpos')
  const { bits, larguraBytes, altura } = await imagemParaBits(fonte, 200)
  const c = document.createElement('canvas'); c.width = larguraBytes * 8; c.height = altura
  const ctx = c.getContext('2d')!
  const d = ctx.createImageData(c.width, altura)
  for (let i = 0; i < c.width * altura; i++) {
    const preto = bits[(i / c.width | 0) * larguraBytes + ((i % c.width) >> 3)] & (0x80 >> (i % 8))
    d.data.set(preto ? [0, 0, 0, 255] : [255, 255, 255, 255], i * 4)
  }
  ctx.putImageData(d, 0, 0)
  return c.toDataURL()
}
