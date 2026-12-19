-- Vendas em aberto do caixa (comandas): ficam no banco para aparecer em qualquer aparelho.
create table if not exists vendas_abertas (
  id uuid primary key default gen_random_uuid(),
  cliente text not null default '',
  itens jsonb not null default '[]'::jsonb,       -- itens do carrinho (o preço é refeito ao reabrir)
  ajustes jsonb not null default '{}'::jsonb,     -- canal, tipo, telefone, entrega, observação, fila de preparo
  total numeric(10,2) not null default 0,
  ordem double precision not null default extract(epoch from now()),
  criada_por uuid references auth.users(id) default auth.uid(),
  criada_em timestamptz not null default now(),
  atualizada_em timestamptz not null default now()
);
create index if not exists vendas_abertas_ordem on vendas_abertas (ordem);

alter table vendas_abertas enable row level security;
drop policy if exists "caixa usa vendas abertas" on vendas_abertas;
create policy "caixa usa vendas abertas" on vendas_abertas for all
  using (is_staff() and pode('caixa')) with check (is_staff() and pode('caixa'));

-- Tempo real: os outros aparelhos veem a fila mudar na hora.
do $$ begin
  alter publication supabase_realtime add table vendas_abertas;
exception when duplicate_object then null; end $$;
