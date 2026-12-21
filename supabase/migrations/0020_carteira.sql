-- 0020: Carteira — quanto dinheiro a loja tem agora, em três bolsos:
--   gaveta (dinheiro no caixa), conta (PIX/banco), maos (dinheiro guardado com o dono).
-- Saldo = último saldo inicial/conferência de cada bolso + tudo que entrou e saiu depois.

create table if not exists carteira_lancamentos (
  id uuid primary key default gen_random_uuid(),
  quando timestamptz not null default now(),
  bolso text not null check (bolso in ('gaveta', 'conta', 'maos')),
  tipo text not null check (tipo in ('saldo_inicial', 'entrada', 'saida', 'transferencia', 'ajuste')),
  valor numeric(12,2) not null,            -- saldo_inicial: o saldo; demais: + entra / − sai
  descricao text,
  grupo uuid,                              -- liga as duas pontas de uma transferência
  por uuid default auth.uid(),
  por_nome text,
  created_at timestamptz not null default now()
);
create index if not exists carteira_lancamentos_bolso on carteira_lancamentos (bolso, quando desc);
alter table carteira_lancamentos enable row level security;
drop policy if exists "financeiro usa carteira" on carteira_lancamentos;
create policy "financeiro usa carteira" on carteira_lancamentos for all using (pode('financeiro')) with check (pode('financeiro'));

create or replace function carteira() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not pode('financeiro') then return null; end if;
  with base as (  -- ponto de partida de cada bolso
    select distinct on (bolso) bolso, quando t0, (quando at time zone 'America/Fortaleza')::date d0, valor inicial
    from carteira_lancamentos where tipo = 'saldo_inicial' order by bolso, quando desc
  ),
  taxa as (select forma, percentual from taxas_pagamento),
  -- so_data = item que só tem data (sem hora): entra se a data for depois do início, ou no mesmo dia e lançado depois
  mov as (
    -- vendas do sistema, pelo pagamento
    select case when p.metodo = 'dinheiro' then 'gaveta' else 'conta' end bolso, p.created_at quando,
           'Venda #' || o.numero || ' · ' || coalesce(case p.metodo when 'pix' then 'PIX' when 'pix_online' then 'PIX site' when 'debito' then 'Débito' when 'credito' then 'Crédito' when 'cartao_online' then 'Cartão site' when 'ifood' then 'iFood' else 'Dinheiro' end, p.metodo) descricao,
           round(p.valor * (1 - coalesce((select percentual from taxa where forma = p.metodo), 0) / 100), 2) valor, 'venda' origem, false so_data, p.created_at lancado
      from payments p join orders o on o.id = p.order_id
     where p.status = 'approved' and o.status not in ('cancelado', 'aguardando_pagamento')
  union all
    -- caderno: a parte em dinheiro vai para a gaveta, PIX/cartão para a conta
    select case when j.k = 'dinheiro' then 'gaveta' else 'conta' end, (e.data + time '12:00') at time zone 'America/Fortaleza',
           'Caderno ' || to_char(e.data, 'DD/MM') || ' · ' || j.k, j.v::numeric, 'caderno', true, e.created_at
      from entradas_externas e, jsonb_each_text(coalesce(e.por_forma, '{}'::jsonb)) j(k, v)
     where e.canal = 'caderno' and j.k in ('dinheiro', 'pix', 'debito', 'credito')
  union all
    select 'conta', (e.data + time '12:00') at time zone 'America/Fortaleza', 'Repasse iFood ' || to_char(e.data, 'DD/MM'), e.liquido, 'ifood', true, e.created_at
      from entradas_externas e where e.canal = 'ifood'
  union all
    -- compras pagas na hora (as pagas depois entram pela conta a pagar)
    select case c.pago_com when 'caixa' then 'gaveta' else 'conta' end, (c.data + time '12:00') at time zone 'America/Fortaleza',
           'Compra · ' || coalesce(c.fornecedor, 'sem fornecedor'), -c.total, 'compra', true, c.created_at
      from compras c where c.pago_com in ('caixa', 'conta_loja') and c.forma <> 'boleto' and not exists (select 1 from contas k where k.compra_id = c.id)
  union all
    select case k.pago_com when 'caixa' then 'gaveta' else 'conta' end, (k.pago_em + time '12:00') at time zone 'America/Fortaleza',
           'Conta paga · ' || k.descricao, -k.valor, 'conta', true, k.created_at
      from contas k where k.pago_em is not null and k.pago_com in ('caixa', 'conta_loja')
  union all
    -- sangria tira da gaveta e vai para as mãos do dono; suprimento faz o caminho inverso
    select 'gaveta', m.created_at, case m.tipo when 'sangria' then 'Sangria' else 'Suprimento' end || coalesce(' · ' || m.motivo, ''), case m.tipo when 'sangria' then -m.valor else m.valor end, 'caixa', false, m.created_at
      from cash_movements m
  union all
    select 'maos', m.created_at, case m.tipo when 'sangria' then 'Sangria do caixa' else 'Suprimento para o caixa' end, case m.tipo when 'sangria' then m.valor else -m.valor end, 'caixa', false, m.created_at
      from cash_movements m
  union all
    select l.bolso, l.quando, coalesce(l.descricao, l.tipo), l.valor, 'manual', false, l.created_at
      from carteira_lancamentos l where l.tipo <> 'saldo_inicial'
  ),
  validos as (
    select m.* from mov m join base b on b.bolso = m.bolso
     where case when not m.so_data then m.quando > b.t0
                else (m.quando at time zone 'America/Fortaleza')::date > b.d0
                  or ((m.quando at time zone 'America/Fortaleza')::date = b.d0 and m.lancado > b.t0) end
  )
  select jsonb_build_object(
    'bolsos', coalesce((select jsonb_agg(jsonb_build_object(
        'bolso', b.bolso, 'inicial', b.inicial, 'desde', b.t0,
        'entradas', coalesce((select sum(valor) from validos v where v.bolso = b.bolso and v.valor > 0), 0),
        'saidas', coalesce((select -sum(valor) from validos v where v.bolso = b.bolso and v.valor < 0), 0),
        'saldo', b.inicial + coalesce((select sum(valor) from validos v where v.bolso = b.bolso), 0)) order by b.bolso) from base b), '[]'::jsonb),
    'extrato', coalesce((select jsonb_agg(x order by x->>'quando' desc) from (
        select jsonb_build_object('bolso', bolso, 'quando', quando, 'descricao', descricao, 'valor', valor, 'origem', origem) x
          from validos order by quando desc limit 300) z), '[]'::jsonb)
  ) into r;
  return r;
end $$;
revoke execute on function carteira() from public, anon;
grant execute on function carteira() to authenticated;
