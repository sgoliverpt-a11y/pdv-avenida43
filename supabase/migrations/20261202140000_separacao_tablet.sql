-- Tela de separação no tablet: cada carrinho aberto num celular vira um "atendimento".
-- O celular grava o nome e os itens (a cada mudança); o tablet risca os itens separados.
-- As marcações ficam numa coluna à parte (separados), que só o tablet altera, para o
-- celular nunca apagar o que já foi riscado.
create table public.atendimentos (
  id               uuid primary key,              -- mesmo id do ticket em aberto, quando houver
  dispositivo_id   smallint references public.dispositivos(id),
  funcionario_nome text,
  nome             text not null,                 -- cliente ou nome do ticket
  itens            jsonb not null default '[]',   -- [{uid, descricao, quantidade, vendido_por}]
  status           text not null default 'aberto' check (status in ('aberto', 'salvo', 'cobrado', 'cancelado')),
  separados        jsonb not null default '{}',   -- {uid: {q: quantidade riscada, d: descrição}}
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now(),
  concluido_em     timestamptz                    -- tirado da tela do tablet
);
create index atendimentos_abertos on public.atendimentos (criado_em) where concluido_em is null;

alter table public.atendimentos enable row level security;
create policy "loja autenticada" on public.atendimentos for all to authenticated using (true) with check (true);

-- Risca (ou desfaz) um item sem tocar no resto da linha
create or replace function public.marcar_separado(p_id uuid, p_uid text, p_marca jsonb)
returns void language sql security invoker set search_path = public as $$
  update public.atendimentos
     set separados = case when p_marca is null then separados - p_uid else separados || jsonb_build_object(p_uid, p_marca) end
   where id = p_id;
$$;
grant execute on function public.marcar_separado(uuid, text, jsonb) to authenticated;

-- Avisos em tempo real para o tablet e os celulares
alter publication supabase_realtime add table public.atendimentos;
