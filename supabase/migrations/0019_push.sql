-- Aparelhos da equipe que recebem notificação de pedido novo (mesmo com o app fechado).
create table if not exists push_inscricoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  aparelho text,
  criado_em timestamptz not null default now(),
  usado_em timestamptz
);
alter table push_inscricoes enable row level security;
drop policy if exists "cada um cuida dos seus aparelhos" on push_inscricoes;
create policy "cada um cuida dos seus aparelhos" on push_inscricoes for all
  using (user_id = auth.uid() and is_staff()) with check (user_id = auth.uid() and is_staff());
