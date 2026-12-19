-- 0018: pedidos do iFood pelo caixa + histórico de alterações dos pedidos.

-- iFood como canal de pedido e como forma de pagamento (a comissão vem de taxas_pagamento).
alter type order_channel add value if not exists 'ifood';
insert into taxas_pagamento (forma, nome, percentual, ordem)
values ('ifood', 'iFood (comissão + taxa de pagamento)', 0, 9)
on conflict (forma) do nothing;

-- Histórico: quem mudou o quê em cada pedido (gravado automaticamente por gatilho).
create table if not exists pedido_historico (
  id bigint generated always as identity primary key,
  order_id uuid not null references orders(id) on delete cascade,
  acao text not null check (acao in ('edicao', 'cancelamento', 'reabertura')),
  antes jsonb not null default '{}'::jsonb,
  depois jsonb not null default '{}'::jsonb,
  motivo text,
  por uuid,
  por_nome text,
  criado_em timestamptz not null default now()
);
create index if not exists pedido_historico_pedido on pedido_historico (order_id, criado_em desc);

alter table pedido_historico enable row level security;
drop policy if exists "equipe ve historico" on pedido_historico;
create policy "equipe ve historico" on pedido_historico for select using (is_staff());

create or replace function registrar_historico_pedido() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  campos text[] := array['forma_pagamento', 'pago', 'total', 'cliente_nome', 'cliente_telefone', 'observacao', 'troco_para'];
  c text; a jsonb := '{}'::jsonb; d jsonb := '{}'::jsonb;
  velho jsonb := to_jsonb(old); novo jsonb := to_jsonb(new);
  quem uuid := coalesce(auth.uid(), new.operador);
  acao text := 'edicao';
begin
  foreach c in array campos loop
    if velho -> c is distinct from novo -> c then a := a || jsonb_build_object(c, velho -> c); d := d || jsonb_build_object(c, novo -> c); end if;
  end loop;
  if old.status is distinct from new.status and (new.status = 'cancelado' or old.status = 'cancelado') then
    acao := case when new.status = 'cancelado' then 'cancelamento' else 'reabertura' end;
    a := a || jsonb_build_object('status', old.status); d := d || jsonb_build_object('status', new.status);
  end if;
  if a = '{}'::jsonb then return new; end if;
  insert into pedido_historico (order_id, acao, antes, depois, motivo, por, por_nome)
  values (new.id, acao, a, d, case when acao = 'cancelamento' then new.motivo_cancelamento end, quem, (select nome from staff where user_id = quem));
  return new;
end $$;

drop trigger if exists pedido_historico_gatilho on orders;
create trigger pedido_historico_gatilho after update on orders for each row execute function registrar_historico_pedido();
