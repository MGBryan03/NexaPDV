-- Implantacao oficial NexaPDV - passo 20: migrar os dados do Bar do Naldo.
--
-- Pre-requisitos: passo 10 executado e as 66 migrations de
-- supabase/migrations aplicadas nesta ordem sobre o public vazio
-- (testado na copia isolada; nunca aplicar as migrations sobre o legado
-- sem o passo 10). Executar como postgres (pre-condicao verificada
-- abaixo: session_user = 'postgres'; e esse contexto, sem auth.uid(),
-- que o guard de plano reconhece como importacao historica confiavel --
-- venda fiado NOVA do Essencial continua recusada para authenticated).
-- Nenhum trigger e desabilitado:
-- estoque de abertura entra por apply_stock_movement_tx (ledger), como
-- manda o guard 38.2.
--
-- Decisoes de Miguel (16/12/2026):
--   * As 8 empresas de teste NAO sao copiadas (exclusao limpa; o legado
--     isolado e o backup externo preservam tudo; legado mantido isolado 7-14 dias apos estabilidade, passo 50 e posterior e fora da janela inicial (4.1)).
--   * Bar do Naldo no plano Essencial (R$ 100/mes): modulos pdv, sales,
--     products, cash, settings, team. Sem dashboard/financeiro/CRM/
--     compras/integracoes. Historico preservado e consultavel.
--
-- Idempotente: ON CONFLICT DO NOTHING / NOT EXISTS / chave de
-- idempotencia no ledger. Rodar de novo nao duplica nada.

do $$
declare
  v_count integer;
begin
  -- 7.3 (PDF de consolidacao): importacao historica so como postgres.
  -- Sem isso, venda historica com saldo pendente (fiado/parcial) seria
  -- recusada pelo guard de plano do Essencial -- ou pior, importada
  -- zerando o saldo. Falha fechada, antes de gravar qualquer coisa.
  if session_user <> 'postgres' then
    raise exception 'Passo 20 exige session_user=postgres (atual: %); nao importar historico como authenticated/service_role', session_user;
  end if;
  -- Esquema legado conferido no backup/catalogo (16/12/2026):
  -- legado_oficial.sales NAO tem coluna status nem remaining_amount
  -- (colunas: id, total_amount, amount_paid, discount, payment_method,
  -- created_at, cash_session_id, company_id, customer_name,
  -- customer_address, customer_phone). Por isso o status destino e
  -- 'concluida' (unico fato conhecido: venda registrada no legado) e o
  -- saldo e derivado de total_amount - amount_paid. Se o backup final
  -- do congelamento trouxer status/remaining_amount, NAO forcar
  -- 'concluida' nem derivar por cima: abortar e revisar o mapeamento.
  if exists (select 1 from information_schema.columns
              where table_schema = 'legado_oficial' and table_name = 'sales'
                and column_name in ('status', 'remaining_amount')) then
    raise exception 'Legado sales com status/remaining_amount: revisar mapeamento 7.3 antes de importar (nao forcar concluida)';
  end if;
  -- Empresas de teste tem o mesmo nome; a real vem da view do passo 10, que so expoe o UUID confirmado manualmente (4.5), nao nome+volume
  -- (maior volume de vendas, sem empate).
  select count(*) into v_count from legado_oficial.empresa_real;
  if v_count <> 1 then
    raise exception 'Empresa real ambigua no legado: % candidatas', v_count;
  end if;
  if to_regclass('public.saas_plans') is null
     or not exists (select 1 from public.saas_plans where code = 'essencial') then
    raise exception 'Catalogo de planos ausente: aplique as migrations antes do passo 20';
  end if;
end $$;

-- 1. Empresa (mesmo ID) ------------------------------------------------------
insert into public.companies (id, name, logo_url, created_at)
select id, name, logo_url, created_at
from legado_oficial.companies
where id = (select id from legado_oficial.empresa_real)
on conflict (id) do nothing;

-- 2. Licenca Essencial ativa --------------------------------------------------
-- expires_at fica NULL de proposito: o vencimento real e definido na
-- janela de virada (cobranca R$ 100/mes), nao inventado aqui.
insert into public.saas_subscriptions
  (company_id, plan_code, status, billing_cycle, auto_renew, notes)
select c.id, 'essencial', 'active', 'monthly', true,
       'Implantacao oficial 16/12/2026: migracao do legado, plano Essencial R$ 100/mes. Definir vencimento na janela.'
from legado_oficial.companies c
where c.id = (select id from legado_oficial.empresa_real)
  and not exists (
    select 1 from public.saas_subscriptions s where s.company_id = c.id
  );

-- 3. Perfil do proprietario (mesmo ID do auth.users; senha nao muda) ---------
-- Legado role='admin' vira 'proprietario' com o cargo do sistema criado
-- pelo trigger de provisionamento da empresa.
insert into public.user_profiles
  (id, company_id, role, status, created_at, full_name, email, role_id, is_superadmin)
select p.id, p.company_id, 'proprietario', 'ativo', p.created_at,
       coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name'),
       u.email,
       (select r.id from public.company_roles r
         where r.company_id = p.company_id and r.slug = 'proprietario'),
       false
from legado_oficial.user_profiles p
join legado_oficial.empresa_real c on c.id = p.company_id
left join auth.users u on u.id = p.id
on conflict (id) do nothing;

-- 4. Terminal de caixa (Essencial: 1 registro) --------------------------------
insert into public.cash_registers (company_id, name, terminal_code, active)
select c.id, 'Caixa 1', 'CAIXA-01', true
from legado_oficial.companies c
where c.id = (select id from legado_oficial.empresa_real)
  and not exists (
    select 1 from public.cash_registers r
    where r.company_id = c.id and r.terminal_code = 'CAIXA-01'
  );

-- 5. Sessoes de caixa (mesmos IDs; usuario legado era NULL, atribui ao
--    proprietario; status legado open/closed e o canonico do destino).
--    Entram como 'open' para o guard de caixa aceitar os movimentos
--    historicos (passo 6) e fecham no passo 6.1, sem desativar trigger. --
insert into public.cash_sessions
  (id, company_id, user_id, opened_at, opening_amount, closed_at,
   counted_amount, expected_amount, difference_amount, status, register_id)
select s.id, s.company_id,
       coalesce(s.user_id, (select p.id from legado_oficial.user_profiles p
                             where p.company_id = s.company_id limit 1)),
       s.opened_at, s.opening_amount, s.closed_at,
       s.counted_amount, s.expected_amount, s.difference_amount,
       'open',
       (select r.id from public.cash_registers r
         where r.company_id = s.company_id and r.terminal_code = 'CAIXA-01')
from legado_oficial.cash_sessions s
join legado_oficial.empresa_real c on c.id = s.company_id
on conflict (id) do nothing;

-- 6. Movimentacoes de caixa (sangria/suprimento, mesmos IDs) ------------------
insert into public.cash_movements
  (id, session_id, kind, amount, reason, created_at, user_id, company_id)
select m.id, m.session_id, m.kind, m.amount, m.reason, m.created_at,
       s.user_id, s.company_id
from legado_oficial.cash_movements m
join public.cash_sessions s on s.id = m.session_id
where not exists (select 1 from public.cash_movements x where x.id = m.id)
on conflict (id) do nothing;

-- 6.1 Fecha as sessoes historicas no status legado final ----------------------
update public.cash_sessions s
set status = l.status
from legado_oficial.cash_sessions l
where l.id = s.id and s.status is distinct from l.status;

-- 7. Produtos (mesmos IDs, nascem com estoque zerado) --------------------------
insert into public.products
  (id, company_id, name, barcode, category, price, cost, stock, min_stock,
   active, image_url, created_at, updated_at)
select p.id, p.company_id, p.name, nullif(btrim(p.barcode), ''),
       coalesce(nullif(btrim(p.category), ''), 'Geral'),
       p.price, p.cost, 0, p.min_stock, p.active, p.image_url,
       p.updated_at, p.updated_at
from legado_oficial.products p
join legado_oficial.empresa_real c on c.id = p.company_id
on conflict (id) do nothing;

-- 8. Saldo de abertura pelo ledger (preserva inclusive estoque negativo
--    legado; idempotente pela chave) ------------------------------------------
do $$
declare
  v_company uuid;
  v_actor uuid;
  r record;
begin
  select id into v_company from legado_oficial.empresa_real;
  select id into v_actor from legado_oficial.user_profiles
   where company_id = v_company limit 1;
  for r in
    select p.id, p.stock, p.cost
    from legado_oficial.products p
    where p.company_id = v_company and p.stock <> 0
  loop
    -- Saldo positivo: 'opening'. Saldo negativo legado (existe 1 produto
    -- com -55): 'opening' exige entrada, entao entra como 'adjustment'
    -- autorizado, preservando o saldo exato e a trilha no ledger.
    perform public.apply_stock_movement_tx(
      v_company, r.id,
      case when r.stock > 0 then 'opening' else 'adjustment' end,
      r.stock, r.cost,
      'implantacao_oficial', r.id::text,
      'implantacao-oficial:opening:' || r.id::text,
      'Saldo de abertura migrado do legado oficial (16/12/2026)',
      v_actor, false, 0, 0, true);
  end loop;
end $$;

-- 9. Vendas (mesmos IDs e datas; numero sequencial por ordem cronologica;
--    cliente preservado nos campos snapshot da venda, sem fabricar
--    cadastro de cliente a partir de nome livre; amount_paid legado
--    preservado e remaining_amount/remaining_balance =
--    greatest(total - amount_paid, 0) -- saldo fiado/parcial historico
--    consultavel no Essencial, sem liberar fiado novo) ----------------------
insert into public.sales
  (id, number, company_id, session_id, cash_session_id, user_id,
   subtotal, discount, total, total_amount, payment_method, amount_paid,
   change_amount, remaining_amount, remaining_balance,
   customer_name, customer_address, customer_phone,
   status, created_at)
select s.id,
       row_number() over (order by s.created_at, s.id),
       s.company_id, s.cash_session_id, s.cash_session_id,
       (select p.id from legado_oficial.user_profiles p
         where p.company_id = s.company_id limit 1),
       s.total_amount + coalesce(s.discount, 0), coalesce(s.discount, 0),
       s.total_amount, s.total_amount, s.payment_method, s.amount_paid,
       greatest(s.amount_paid - s.total_amount, 0),
       -- 7.3: saldo historico preservado (fiado/parcial nao vira quitado).
       greatest(s.total_amount - s.amount_paid, 0),
       greatest(s.total_amount - s.amount_paid, 0),
       s.customer_name, s.customer_address, s.customer_phone,
       'concluida', s.created_at
from legado_oficial.sales s
join legado_oficial.empresa_real c on c.id = s.company_id
on conflict (id) do nothing;

select setval('public.sales_number_seq',
              coalesce((select max(number) from public.sales), 1));

-- 10. Itens (mesmos IDs; custo historico desconhecido no legado, usa o
--     custo atual marcado honestamente como estimado) -------------------------
insert into public.sale_items
  (id, sale_id, product_id, product_name, quantity, unit_price, price, total,
   product_name_snapshot, unit_snapshot, cost_price, unit_cost_at_sale,
   cost_source, cost_is_estimated)
select i.id, i.sale_id, i.product_id, p.name, i.quantity, i.price, i.price,
       i.quantity * i.price, p.name, 'UN', p.cost, p.cost,
       'estimated_current', true
from legado_oficial.sale_items i
join public.sales s on s.id = i.sale_id
join legado_oficial.products p on p.id = i.product_id
on conflict (id) do nothing;

-- 11. Pagamento historico: um por venda COM pagamento, manual, nao
--     verificado por provedor (o legado nao tinha conciliacao).
--     7.3: amount = valor efetivamente pago aplicado a venda
--     (amount_paid legado, limitado ao total quando houve troco);
--     amount_received = amount_paid integral (inclui o troco);
--     change_amount = excedente. Venda fiado integral
--     (amount_paid = 0) NAO ganha pagamento ficticio: fica so o saldo
--     em remaining_amount. Pagamento parcial mantem
--     amount = amount_paid e o restante em remaining_amount. --------------
insert into public.sale_payments
  (company_id, sale_id, payment_method, method, amount, amount_received,
   change_amount, card_fee_amount, net_amount, status, capture_mode,
   verified_by_provider, created_at)
select s.company_id, s.id, s.payment_method, s.payment_method,
       least(s.amount_paid, s.total_amount), s.amount_paid,
       greatest(s.amount_paid - s.total_amount, 0),
       0, least(s.amount_paid, s.total_amount),
       'manual_registered', 'manual', false, s.created_at
from public.sales s
join legado_oficial.empresa_real c on c.id = s.company_id
where s.amount_paid > 0
  and not exists (
    select 1 from public.sale_payments sp where sp.sale_id = s.id
  );


-- 12. Contadores da primeira venda nova (QA 17/12, P0 da virada) ------------
-- O checkout numera por company_sale_counters e o cupom por
-- receipt_settings.next_receipt_number. Sem semear os dois, a primeira
-- venda nova tenta #1, viola uq_sales_company_number e toda venda falha.
insert into public.company_sale_counters (company_id, next_number)
select s.company_id, coalesce(max(s.number), 0) + 1
from public.sales s
join legado_oficial.empresa_real c on c.id = s.company_id
group by s.company_id
on conflict (company_id) do update
set next_number = greatest(public.company_sale_counters.next_number,
                           excluded.next_number);

insert into public.receipt_settings (company_id, store_name, next_receipt_number)
select c.id, c.name,
       coalesce((select max(s.number) from public.sales s where s.company_id = c.id), 0) + 1
from public.companies c
join legado_oficial.empresa_real e on e.id = c.id
on conflict (company_id) do update
set next_receipt_number = greatest(public.receipt_settings.next_receipt_number,
                                   excluded.next_receipt_number);

-- 13. Categorias formais a partir do texto legado (QA 17/12) -----------------
insert into public.product_categories (company_id, name, active)
select distinct p.company_id, coalesce(nullif(btrim(p.category), ''), 'Geral'), true
from public.products p
join legado_oficial.empresa_real c on c.id = p.company_id
where not exists (
  select 1 from public.product_categories pc
  where pc.company_id = p.company_id
    and lower(pc.name) = lower(coalesce(nullif(btrim(p.category), ''), 'Geral'))
);
