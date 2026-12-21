-- Rode DEPOIS do 0020_carteira.sql. Pode rodar mais de uma vez sem duplicar a compra.

-- 1) Flor de Lis de 08/12 (sorvete de creme + sorvete de morango premium), paga hoje no PIX.
--    Só lança se ainda não houver compra da Flor de Lis de R$ 210 em dezembro.
do $$
declare cid uuid;
begin
  if exists (select 1 from compras where fornecedor ilike '%flor%lis%' and total = 210 and data between '2026-12-01' and '2026-12-31') then
    raise notice 'Compra da Flor de Lis de dezembro já existe — nada foi lançado.';
    return;
  end if;
  insert into compras (data, fornecedor, cnpj, total, forma, pago_com, vencimento, obs)
  values ('2026-12-08', 'Flor de Lis', '10.391.196/0001-46', 210.00, 'boleto', 'conta_loja', '2026-12-21', 'Paga em 21/12 no PIX')
  returning id into cid;
  insert into compra_itens (compra_id, descricao, quantidade, valor_total) values
    (cid, 'Sorvete de creme 10 L', 1, 105.00),
    (cid, 'Sorvete de morango premium 10 L', 1, 105.00);
  insert into contas (descricao, categoria, valor, vencimento, pago_em, pago_com, compra_id)
  values ('Flor de Lis 08/12 (pago no PIX)', 'fornecedor', 210.00, '2026-12-21', '2026-12-21', 'conta_loja', cid);
  raise notice 'Compra da Flor de Lis lançada.';
end $$;

-- 2) Saldos iniciais da carteira
--    Gaveta: o valor contado no último fechamento de caixa (ontem); as vendas de hoje somam por cima.
insert into carteira_lancamentos (quando, bolso, tipo, valor, descricao)
select s.fechado_em, 'gaveta', 'saldo_inicial', coalesce(s.valor_contado, 0), 'Fechamento do caixa de ' || to_char(s.fechado_em at time zone 'America/Fortaleza', 'DD/MM')
  from cash_sessions s where s.fechado_em is not null order by s.fechado_em desc limit 1;
--    PIX/conta e em mãos: valores informados hoje (o PIX já sem os R$ 210 da Flor de Lis).
insert into carteira_lancamentos (quando, bolso, tipo, valor, descricao) values
  (now(), 'conta', 'saldo_inicial', 113.00, 'Saldo informado em 21/12'),
  (now(), 'maos',  'saldo_inicial', 833.00, 'Saldo informado em 21/12');

select bolso, valor, quando at time zone 'America/Fortaleza' as desde from carteira_lancamentos where tipo = 'saldo_inicial' order by bolso;
