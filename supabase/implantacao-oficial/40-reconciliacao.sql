-- Implantacao oficial NexaPDV - passo 40: reconciliacao antes/depois.
-- Somente leitura. Comparar legado_oficial (Bar do Naldo) com o modelo
-- novo; todas as diferencas devem ser zero na janela; o passo 50 e posterior (7-14 dias apos estabilidade, 4.1), nao da janela.
-- 7.3: inclui amount_paid e saldo pendente historico
-- (greatest(total-amount_paid,0) no legado x remaining_amount no novo);
-- diferenca de saldo <> 0 = fiado/parcial perdido na importacao: parar.
-- As empresas de teste aparecem apenas no legado: nao importadas ao modelo novo e preservadas no legado isolado (4.1).

with naldo as (
  select id from legado_oficial.empresa_real
),
antes as (
  select
    (select count(*) from legado_oficial.companies) as empresas_legado_total,
    (select count(*) from legado_oficial.companies c, naldo n where c.id <> n.id) as empresas_teste_legado,
    (select count(*) from legado_oficial.products p, naldo n where p.company_id = n.id) as produtos,
    (select coalesce(sum(stock), 0) from legado_oficial.products p, naldo n where p.company_id = n.id) as estoque_soma,
    (select count(*) from legado_oficial.sales s, naldo n where s.company_id = n.id) as vendas,
    (select coalesce(sum(total_amount), 0) from legado_oficial.sales s, naldo n where s.company_id = n.id) as vendas_soma,
    (select coalesce(sum(amount_paid), 0) from legado_oficial.sales s, naldo n where s.company_id = n.id) as amount_paid_soma,
    (select coalesce(sum(greatest(total_amount - amount_paid, 0)), 0) from legado_oficial.sales s, naldo n where s.company_id = n.id) as saldo_pendente_soma,
    (select count(*) from legado_oficial.sales s, naldo n where s.company_id = n.id and s.amount_paid < s.total_amount - 0.005) as vendas_com_saldo,
    (select coalesce(sum(least(amount_paid, total_amount)), 0) from legado_oficial.sales s, naldo n where s.company_id = n.id and s.amount_paid > 0) as pagamentos_esperado_soma,
    (select count(*) from legado_oficial.sale_items i
       join legado_oficial.sales s on s.id = i.sale_id, naldo n
      where s.company_id = n.id) as itens,
    (select coalesce(sum(i.quantity * i.price), 0) from legado_oficial.sale_items i
       join legado_oficial.sales s on s.id = i.sale_id, naldo n
      where s.company_id = n.id) as itens_soma,
    (select count(*) from legado_oficial.cash_sessions s, naldo n where s.company_id = n.id) as caixas,
    (select count(*) from legado_oficial.cash_movements m
       join legado_oficial.cash_sessions s on s.id = m.session_id, naldo n
      where s.company_id = n.id) as movimentacoes_caixa,
    (select count(*) from legado_oficial.user_profiles p, naldo n where p.company_id = n.id) as perfis
),
depois as (
  select
    (select count(*) from public.companies) as empresas,
    (select count(*) from public.products p, naldo n where p.company_id = n.id) as produtos,
    (select coalesce(sum(stock), 0) from public.products p, naldo n where p.company_id = n.id) as estoque_soma,
    (select count(*) from public.sales s, naldo n where s.company_id = n.id) as vendas,
    (select coalesce(sum(total_amount), 0) from public.sales s, naldo n where s.company_id = n.id) as vendas_soma,
    (select coalesce(sum(amount_paid), 0) from public.sales s, naldo n where s.company_id = n.id) as amount_paid_soma,
    (select coalesce(sum(remaining_amount), 0) from public.sales s, naldo n where s.company_id = n.id) as saldo_pendente_soma,
    (select count(*) from public.sales s, naldo n where s.company_id = n.id and s.remaining_amount > 0.005) as vendas_com_saldo,
    (select count(*) from public.sale_items i
       join public.sales s on s.id = i.sale_id, naldo n
      where s.company_id = n.id) as itens,
    (select coalesce(sum(i.total), 0) from public.sale_items i
       join public.sales s on s.id = i.sale_id, naldo n
      where s.company_id = n.id) as itens_soma,
    (select count(*) from public.cash_sessions s, naldo n where s.company_id = n.id) as caixas,
    (select count(*) from public.cash_movements m, naldo n where m.company_id = n.id) as movimentacoes_caixa,
    (select count(*) from public.user_profiles p, naldo n where p.company_id = n.id) as perfis,
    (select count(*) from public.sale_payments sp, naldo n where sp.company_id = n.id) as pagamentos,
    (select coalesce(sum(amount), 0) from public.sale_payments sp, naldo n where sp.company_id = n.id) as pagamentos_soma,
    (select count(*) from public.stock_ledger sl, naldo n
      where sl.company_id = n.id and sl.reference_type = 'implantacao_oficial') as aberturas_estoque,
    (select coalesce(max(number), 0) from public.sales s, naldo n where s.company_id = n.id) as maior_numero_venda,
    (select next_number from public.company_sale_counters csc, naldo n where csc.company_id = n.id) as proximo_numero_venda,
    (select next_receipt_number from public.receipt_settings rs, naldo n where rs.company_id = n.id) as proximo_numero_cupom,
    (select count(*) from public.product_categories pc, naldo n where pc.company_id = n.id) as categorias,
    (select count(*) from public.sale_payments sp, naldo n
      where sp.company_id = n.id and sp.amount > 0 and coalesce(sp.net_amount, 0) = 0) as pagamentos_sem_liquido
)
select jsonb_build_object(
  'antes_legado', (select to_jsonb(a) from antes a),
  'depois_novo', (select to_jsonb(d) from depois d),
  'diferencas', jsonb_build_object(
    'produtos', (select d.produtos - a.produtos from antes a, depois d),
    'estoque_soma', (select d.estoque_soma - a.estoque_soma from antes a, depois d),
    'vendas', (select d.vendas - a.vendas from antes a, depois d),
    'vendas_soma', (select d.vendas_soma - a.vendas_soma from antes a, depois d),
    'amount_paid_soma', (select d.amount_paid_soma - a.amount_paid_soma from antes a, depois d),
    'saldo_pendente_soma', (select d.saldo_pendente_soma - a.saldo_pendente_soma from antes a, depois d),
    'vendas_com_saldo', (select d.vendas_com_saldo - a.vendas_com_saldo from antes a, depois d),
    'pagamentos_soma', (select d.pagamentos_soma - a.pagamentos_esperado_soma from antes a, depois d),
    'itens', (select d.itens - a.itens from antes a, depois d),
    'itens_soma', (select d.itens_soma - a.itens_soma from antes a, depois d),
    'caixas', (select d.caixas - a.caixas from antes a, depois d),
    'movimentacoes_caixa', (select d.movimentacoes_caixa - a.movimentacoes_caixa from antes a, depois d),
    'perfis', (select d.perfis - a.perfis from antes a, depois d)
  ),
  'assinatura', (select jsonb_build_object('plan_code', s.plan_code, 'status', s.status,
                                            'billing_cycle', s.billing_cycle, 'expires_at', s.expires_at)
                 from public.saas_subscriptions s, naldo n where s.company_id = n.id),
  'modulos', (select c.enabled_modules from public.companies c, naldo n where c.id = n.id),
  'cargos', (select coalesce(jsonb_agg(r.slug order by r.slug), '[]'::jsonb)
             from public.company_roles r, naldo n where r.company_id = n.id),
  'platform_staff_ativos', (select count(*) from public.platform_staff where active),
  'politicas_permissivas_public', (
    select count(*) from pg_policies
    where schemaname = 'public' and qual = 'true' and cmd = 'ALL'),
  'tabelas_public', (
    select count(*) from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE')
) as reconciliacao;
