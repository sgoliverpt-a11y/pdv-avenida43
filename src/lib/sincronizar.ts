// Sincronização entre o celular e o Supabase.
// Baixa: catálogo, clientes, funcionários, formas de pagamento, impressoras e configurações.
// Sobe: clientes criados offline e vendas ainda não enviadas (registrar_venda é idempotente).
import { supabase } from './supabase'
import { dbLocal, gravarParametro, lerParametro } from './db-local'
import type { Cliente, Config, Produto, Variante, VendaLocal } from './tipos'
import { semAcento } from './util'

export async function baixarCatalogo(dispositivoId?: number) {
  const [cat, prod, vari, cli, func, disp, formas, imp, conf] = await Promise.all([
    supabase.from('categorias').select('id, nome, ordem'),
    supabase.from('produtos').select('id, nome, categoria_id, vendido_por, imagem_url, ativo'),
    supabase.from('variantes').select('id, produto_id, opcao1_valor, opcao2_valor, opcao3_valor, sku, preco, vendido_por, ativo, ordem'),
    supabase.from('clientes').select('id, nome, telefone').limit(10000),
    supabase.from('funcionarios').select('id, nome, pin_hash, ativo'),
    supabase.from('dispositivos').select('id, nome').eq('ativo', true),
    supabase.from('formas_pagamento').select('id, nome, tipo, ordem').eq('ativo', true),
    supabase.from('impressoras').select('id, nome, funcao').eq('ativo', true),
    supabase.from('configuracoes').select('chave, valor'),
  ])
  const erro = [cat, prod, vari, cli, func, disp, formas, imp, conf].find((r) => r.error)?.error
  if (erro) throw new Error(erro.message)

  const produtos: Produto[] = prod.data!.map((p) => ({ ...p, busca: semAcento(p.nome) }))
  const variantes: Variante[] = vari.data!.map((v) => ({ ...v, preco: v.preco == null ? null : Number(v.preco) }))
  const clientes: Cliente[] = cli.data!.map((c) => ({ ...c, busca: semAcento(c.nome) }))
  const config = Object.fromEntries(conf.data!.map((c) => [c.chave, c.valor])) as unknown as Config

  await dbLocal.transaction('rw', [dbLocal.categorias, dbLocal.produtos, dbLocal.variantes, dbLocal.clientes,
    dbLocal.funcionarios, dbLocal.dispositivos, dbLocal.formas, dbLocal.impressoras, dbLocal.parametros], async () => {
    await Promise.all([dbLocal.categorias.clear(), dbLocal.produtos.clear(), dbLocal.variantes.clear(),
      dbLocal.funcionarios.clear(), dbLocal.dispositivos.clear(), dbLocal.formas.clear(), dbLocal.impressoras.clear()])
    // Clientes criados offline e ainda não enviados ficam
    await dbLocal.clientes.where('pendente').notEqual(1).delete()
    await dbLocal.categorias.bulkPut(cat.data!)
    await dbLocal.produtos.bulkPut(produtos)
    await dbLocal.variantes.bulkPut(variantes)
    await dbLocal.clientes.bulkPut(clientes)
    await dbLocal.funcionarios.bulkPut(func.data!)
    await dbLocal.dispositivos.bulkPut(disp.data!)
    await dbLocal.formas.bulkPut(formas.data!)
    await dbLocal.impressoras.bulkPut(imp.data!)
    await dbLocal.parametros.put({ chave: 'config', valor: config })
    await dbLocal.parametros.put({ chave: 'catalogo_em', valor: new Date().toISOString() })
  })

  // Se o celular foi limpo, o contador de vendas não pode voltar a números já usados
  if (dispositivoId) {
    const { data } = await supabase.from('vendas').select('numero_local')
      .eq('dispositivo_id', dispositivoId).order('numero_local', { ascending: false }).limit(1)
    const maxServidor = data?.[0]?.numero_local ?? 0
    const local = (await lerParametro<number>('numero_local')) ?? 0
    if (maxServidor > local) await gravarParametro('numero_local', maxServidor)
  }
}

export async function enviarPendentes(): Promise<{ enviadas: number; erros: number }> {
  if (!navigator.onLine) return { enviadas: 0, erros: 0 }

  // Clientes primeiro, porque a venda aponta para eles
  const novos = await dbLocal.clientes.where('pendente').equals(1).toArray()
  for (const c of novos) {
    const { error } = await supabase.from('clientes').upsert({ id: c.id, nome: c.nome, telefone: c.telefone })
    if (!error) await dbLocal.clientes.update(c.id, { pendente: undefined })
  }

  const pendentes = await dbLocal.vendas.where('sincronizada').equals(0).sortBy('criada_em')
  let enviadas = 0
  let erros = 0
  for (const v of pendentes) {
    const { sincronizada: _s, numero_servidor: _n, erro: _e, busca: _b, ...corpo } = v
    const { data, error } = await supabase.rpc('registrar_venda', { p: corpo })
    if (error) {
      erros++
      await dbLocal.vendas.update(v.id, { erro: error.message })
    } else {
      enviadas++
      await dbLocal.vendas.update(v.id, { sincronizada: 1, numero_servidor: data as number, erro: undefined })
    }
  }
  return { enviadas, erros }
}

export async function salvarVendaLocal(v: VendaLocal) {
  await dbLocal.vendas.put(v)
}
