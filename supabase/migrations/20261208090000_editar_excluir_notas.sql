-- Corrigir notas lançadas errado (pedido do fiado, 08/12/2026)
-- * editar_venda: troca quantidade/preço ou tira itens de uma venda já enviada. Ajusta o valor
--   no fiado (ou na forma de pagamento) e acerta o estoque só pela diferença (movimento "edicao").
-- * cancelar_venda (excluir nota): agora também devolve o que uma edição baixou e guarda quem fez.
-- * venda_alteracoes: histórico de cada edição/exclusão, com a nota antes e depois.

-- 1. Novo tipo de movimento de estoque
alter table public.estoque_movimentos drop constraint estoque_movimentos_tipo_check;
alter table public.estoque_movimentos add constraint estoque_movimentos_tipo_check
  check (tipo in ('entrada', 'venda', 'reembolso', 'cancelamento', 'ajuste', 'perda', 'contagem', 'edicao'));

-- 2. Histórico das correções
create table public.venda_alteracoes (
  id               uuid primary key default gen_random_uuid(),
  venda_id         uuid not null references public.vendas(id) on delete cascade,
  acao             text not null check (acao in ('edicao', 'exclusao')),
  motivo           text,
  antes            jsonb,     -- {total, itens:[...], pagamentos:[...]}
  depois           jsonb,
  funcionario_id   uuid references public.funcionarios(id) on delete set null,
  funcionario_nome text,
  criado_em        timestamptz not null default now()
);
create index venda_alteracoes_venda_idx on public.venda_alteracoes (venda_id, criado_em);
create index venda_alteracoes_funcionario_idx on public.venda_alteracoes (funcionario_id);
alter table public.venda_alteracoes enable row level security;
create policy "loja autenticada" on public.venda_alteracoes for all to authenticated using (true) with check (true);

-- Foto da nota (itens, pagamentos e total) para o histórico
create or replace function public.foto_venda(p_venda_id uuid)
returns jsonb language sql stable
set search_path = ''
as $$
  select jsonb_build_object(
    'total', v.total, 'subtotal', v.subtotal, 'desconto', v.desconto,
    'itens', coalesce((select jsonb_agg(jsonb_build_object('linha', i.linha, 'variante_id', i.variante_id, 'descricao', i.descricao,
                         'vendido_por', i.vendido_por, 'quantidade', i.quantidade, 'preco_unitario', i.preco_unitario,
                         'desconto', i.desconto, 'total', i.total) order by i.linha)
                         from public.venda_itens i where i.venda_id = v.id), '[]'::jsonb),
    'pagamentos', coalesce((select jsonb_agg(jsonb_build_object('forma_nome', p.forma_nome, 'valor', p.valor, 'troco', p.troco))
                         from public.venda_pagamentos p where p.venda_id = v.id), '[]'::jsonb))
  from public.vendas v where v.id = p_venda_id
$$;

-- 3. Editar venda
-- p_itens: [{variante_id, descricao, vendido_por, quantidade, preco_unitario, desconto?}] (a nota inteira, já corrigida)
create or replace function public.editar_venda(p_venda_id uuid, p_itens jsonb, p_motivo text,
                                               p_funcionario_id uuid default null, p_funcionario_nome text default null)
returns numeric language plpgsql
set search_path = ''
as $$
declare
  v public.vendas%rowtype;
  v_antes jsonb;
  v_subtotal numeric(12,2);
  v_total numeric(12,2);
  v_dif numeric(12,2);
  v_pag uuid;
  v_pag_valor numeric(12,2);
  v_obs text;
  item jsonb;
  n int := 0;
begin
  select * into v from public.vendas where id = p_venda_id for update;
  if not found then raise exception 'Venda não encontrada'; end if;
  if v.status <> 'concluida' then raise exception 'Esta venda já foi excluída.'; end if;
  if v.tipo <> 'venda' then raise exception 'Só dá para editar vendas (não devoluções).'; end if;
  if jsonb_array_length(coalesce(p_itens, '[]'::jsonb)) = 0 then
    raise exception 'A nota precisa de pelo menos um item. Para apagar tudo, use Excluir nota.';
  end if;

  v_antes := public.foto_venda(p_venda_id);
  v_obs := format('Venda %s-%s editada%s', v.dispositivo_id, lpad(v.numero_local::text, 4, '0'),
                  coalesce(': ' || nullif(trim(p_motivo), ''), ''));

  -- Itens novos
  delete from public.venda_itens where venda_id = p_venda_id;
  for item in select * from jsonb_array_elements(p_itens) loop
    if coalesce((item->>'quantidade')::numeric, 0) <= 0 then raise exception 'Quantidade inválida em %', item->>'descricao'; end if;
    if coalesce((item->>'preco_unitario')::numeric, -1) < 0 then raise exception 'Preço inválido em %', item->>'descricao'; end if;
    n := n + 1;
    insert into public.venda_itens (venda_id, linha, variante_id, descricao, vendido_por, quantidade, preco_unitario, desconto, total)
    values (p_venda_id, n, (item->>'variante_id')::uuid, item->>'descricao', item->>'vendido_por',
            round((item->>'quantidade')::numeric, 3), round((item->>'preco_unitario')::numeric, 2),
            coalesce((item->>'desconto')::numeric, 0),
            greatest(round(round((item->>'quantidade')::numeric, 3) * round((item->>'preco_unitario')::numeric, 2), 2)
                     - coalesce((item->>'desconto')::numeric, 0), 0));
  end loop;

  select coalesce(sum(total), 0) into v_subtotal from public.venda_itens where venda_id = p_venda_id;
  v_total := greatest(v_subtotal - v.desconto, 0);
  v_dif := v_total - v.total;
  update public.vendas set subtotal = v_subtotal, total = v_total where id = p_venda_id;

  -- Pagamento: a diferença entra no fiado; sem fiado, na última forma usada
  if v_dif <> 0 then
    select p.id, p.valor into v_pag, v_pag_valor
      from public.venda_pagamentos p
      left join public.formas_pagamento f on f.id = p.forma_pagamento_id
     where p.venda_id = p_venda_id
     order by (f.tipo = 'fiado') desc nulls last, p.valor desc
     limit 1;
    if v_pag is not null then
      if v_pag_valor + v_dif < 0 then raise exception 'O novo total ficou menor do que já foi pago em outras formas.'; end if;
      update public.venda_pagamentos set valor = v_pag_valor + v_dif where id = v_pag;
    end if;
  end if;

  -- Estoque: o que a nota baixa agora menos o que já tinha baixado; lança só a diferença
  insert into public.estoque_movimentos (variante_id, tipo, quantidade, venda_id, funcionario_id, observacao)
  select variante_id, 'edicao', sum(q), p_venda_id, p_funcionario_id, v_obs
    from (
      select m.variante_id, -m.quantidade as q
        from public.estoque_movimentos m
       where m.venda_id = p_venda_id and m.tipo in ('venda', 'edicao')
      union all
      select vi.variante_id, -vi.quantidade
        from public.venda_itens vi
        join public.variantes va on va.id = vi.variante_id
       where vi.venda_id = p_venda_id and va.controla_estoque
         and not exists (select 1 from public.composicao c where c.variante_id = vi.variante_id)
      union all
      select c.componente_id, -vi.quantidade * c.quantidade
        from public.venda_itens vi
        join public.composicao c on c.variante_id = vi.variante_id
        join public.variantes comp on comp.id = c.componente_id
       where vi.venda_id = p_venda_id and comp.controla_estoque
    ) x
   group by variante_id
  having round(sum(q), 3) <> 0;

  insert into public.venda_alteracoes (venda_id, acao, motivo, antes, depois, funcionario_id, funcionario_nome)
  values (p_venda_id, 'edicao', nullif(trim(p_motivo), ''), v_antes, public.foto_venda(p_venda_id), p_funcionario_id, p_funcionario_nome);

  return v_total;
end $$;

-- 4. Excluir (cancelar) venda: devolve tudo o que ela baixou, inclusive as edições, e registra quem fez
drop function if exists public.cancelar_venda(uuid, uuid, text);
create or replace function public.cancelar_venda(p_venda_id uuid, p_funcionario_id uuid default null, p_motivo text default null,
                                                 p_funcionario_nome text default null)
returns void language plpgsql
set search_path = ''
as $$
declare v_antes jsonb := public.foto_venda(p_venda_id);
begin
  update public.vendas set status = 'cancelada', observacao = coalesce(p_motivo, observacao)
   where id = p_venda_id and status = 'concluida';
  if not found then return; end if;

  insert into public.estoque_movimentos (variante_id, tipo, quantidade, venda_id, funcionario_id, observacao)
  select variante_id, 'cancelamento', -sum(quantidade), p_venda_id, p_funcionario_id, p_motivo
    from public.estoque_movimentos
   where venda_id = p_venda_id and tipo in ('venda', 'reembolso', 'edicao')
   group by variante_id
  having sum(quantidade) <> 0;

  insert into public.venda_alteracoes (venda_id, acao, motivo, antes, funcionario_id, funcionario_nome)
  values (p_venda_id, 'exclusao', p_motivo, v_antes, p_funcionario_id, coalesce(p_funcionario_nome, 'Back office'));
end $$;

revoke execute on function public.editar_venda(uuid, jsonb, text, uuid, text) from public, anon;
revoke execute on function public.cancelar_venda(uuid, uuid, text, text) from public, anon;
revoke execute on function public.foto_venda(uuid) from public, anon;
grant execute on function public.editar_venda(uuid, jsonb, text, uuid, text) to authenticated;
grant execute on function public.cancelar_venda(uuid, uuid, text, text) to authenticated;
grant execute on function public.foto_venda(uuid) to authenticated;
