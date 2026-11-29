-- Fiado (compra anotada para o cliente pagar depois) e tickets em aberto (como no Loyverse)

-- 1. Fiado como forma de pagamento
alter table public.formas_pagamento drop constraint formas_pagamento_tipo_check;
alter table public.formas_pagamento add constraint formas_pagamento_tipo_check
  check (tipo in ('pix', 'dinheiro', 'cartao', 'outro', 'fiado'));

-- Pagamentos que o cliente faz para abater o fiado
create table public.fiado_pagamentos (
  id                 uuid primary key,                -- gerado no celular
  cliente_id         uuid not null references public.clientes(id),
  valor              numeric(12,2) not null check (valor > 0),
  forma_pagamento_id smallint references public.formas_pagamento(id),
  forma_nome         text not null,
  funcionario_id     uuid references public.funcionarios(id) on delete set null,
  funcionario_nome   text,
  dispositivo_id     smallint references public.dispositivos(id),
  observacao         text,
  criado_em          timestamptz not null default now()
);
create index fiado_pagamentos_cliente_idx on public.fiado_pagamentos (cliente_id, criado_em);

-- Saldo de cada cliente: compras no fiado (vendas concluídas) menos o que já pagou
create view public.fiado_saldos with (security_invoker = true) as
with compras as (
  select v.cliente_id, sum(vp.valor) as comprado, max(v.criada_em) as ultima_compra
  from public.vendas v
  join public.venda_pagamentos vp on vp.venda_id = v.id
  join public.formas_pagamento f on f.id = vp.forma_pagamento_id and f.tipo = 'fiado'
  where v.status = 'concluida' and v.tipo = 'venda' and v.cliente_id is not null
  group by v.cliente_id
), pagos as (
  select cliente_id, sum(valor) as pago, max(criado_em) as ultimo_pagamento
  from public.fiado_pagamentos group by cliente_id
)
select c.id as cliente_id, c.nome,
       coalesce(co.comprado, 0) as comprado, coalesce(p.pago, 0) as pago,
       coalesce(co.comprado, 0) - coalesce(p.pago, 0) as saldo,
       co.ultima_compra, p.ultimo_pagamento
from public.clientes c
left join compras co on co.cliente_id = c.id
left join pagos p on p.cliente_id = c.id
where co.cliente_id is not null or p.cliente_id is not null;

-- 2. Tickets em aberto: o carrinho salvo para continuar depois, visto pelos 4 celulares
create table public.tickets_abertos (
  id               uuid primary key,
  nome             text not null,
  cliente_id       uuid references public.clientes(id) on delete set null,
  cliente_nome     text,
  itens            jsonb not null default '[]',
  total            numeric(12,2) not null default 0,
  dispositivo_id   smallint references public.dispositivos(id),
  funcionario_nome text,
  atualizado_em    timestamptz not null default now()
);

alter table public.fiado_pagamentos enable row level security;
alter table public.tickets_abertos enable row level security;
create policy "loja autenticada" on public.fiado_pagamentos for all to authenticated using (true) with check (true);
create policy "loja autenticada" on public.tickets_abertos for all to authenticated using (true) with check (true);

insert into public.formas_pagamento (nome, tipo, ordem) values ('Fiado', 'fiado', 5);
