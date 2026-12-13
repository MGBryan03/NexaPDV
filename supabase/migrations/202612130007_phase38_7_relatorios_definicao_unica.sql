-- ============================================================================
-- FASE 38.7 — RELATÓRIOS COM DEFINIÇÃO ÚNICA (38.17)
-- ----------------------------------------------------------------------------
-- Diagnóstico corrigido (auditoria Fase 38, seção 38.17): existiam 8
-- definições de faturamento; devolução parcial fazia a venda sumir do
-- dashboard/relatório (só status='completed') e entrar cheia na view DRE
-- (corrigida na unidade 6); lucro com custo atual; pagamentos agrupados pelo
-- método primário ('multiplo'); fusos diferentes por tela; truncamento
-- silencioso em 1.000 linhas do PostgREST; canal online fora de todos os
-- indicadores; relatório financeiro misturando suprimento/sangria com
-- receita/despesa.
--
-- Definições oficiais únicas criadas aqui (dashboard e relatórios consomem
-- SOMENTE estas; nenhuma página calcula faturamento por conta própria):
-- * Período: datas [de, até] inclusivas no fuso da empresa
--   (companies.timezone, unidade 6); abertura = de 00:00 local, fechamento =
--   até+1 dia 00:00 local (exclusivo). Competência presencial = data da
--   venda; online = data do pagamento confirmado; devolução presencial
--   deduz no período da devolução (mesma regra da DRE da unidade 6).
-- * Faturamento bruto: presencial incluído (completed/concluida/
--   parcialmente_cancelada/partially_refunded + cancelada COM reversão
--   registrada, para bruto e dedução se anularem) por subtotal + acréscimo
--   + frete + taxa de serviço (sales.total é a fonte oficial do líquido
--   antes de devoluções) + online com paid_amount > 0 (pedido pago, com
--   evidência/manual auditado da unidade 5) pelo paid_amount.
-- * Faturamento líquido: bruto - descontos presenciais - devoluções
--   (presencial: sale_refunds.gross_amount no período da devolução;
--   online: refunded+refund_pending limitado ao pago, no período do
--   pagamento — mesma atribuição da DRE). Venda parcialmente devolvida
--   conta pelo líquido, nunca some nem entra cheia.
-- * Qtd. de vendas: presenciais não canceladas + pedidos online pagos.
--   Ticket médio = faturamento líquido / qtd. de vendas.
-- * Canceladas: vendas presenciais canceladas no período (qtd. e total) +
--   devoluções/estornos do período (qtd. e valor bruto revertido, na data
--   do estorno — não o total da venda nem status inexistente).
-- * CMV: custo histórico do item (sale_items.cost_price /
--   omnichannel_order_items.cost_price), líquido do retorno revendável.
--   Item legado sem snapshot (ou cost_is_estimated) NÃO mistura em silêncio:
--   entra como cmv_estimated_amount (estimativa pelo custo atual do
--   produto ou pelo snapshot estimado) com estimated_cost_sales_count;
--   cmv_known_cost é só o histórico confirmado. Lucro bruto = líquido -
--   CMV (conhecido+estimado), sem clamp (prejuízo aparece). Margem =
--   lucro/líquido; markup = lucro/CMV (38.8, coisas diferentes).
-- * Recebimentos por modalidade real: sale_payments.amount aplicado por
--   payment_method (não o método primário da venda; venda dividida aparece
--   em cada modalidade), excluindo fiado e charge_generated (cobrança sem
--   evidência não é recebimento), + online pago por payment_method do
--   pedido; reembolsos do período por refund_method deduzem à parte.
-- * Despesas: lançamentos manuais (financial_entries source IS NULL,
--   kind='expense') por competência. Suprimento/sangria são movimento de
--   gaveta, nunca receita/despesa; compra a prazo é obrigação e o custo
--   entra pelo CMV, não como despesa ao pagar (38.16).
-- * Estoque disponível/valor: vw_product_availability (38.3) — disponível
--   = físico - reservado - avariado; valor a custo = físico x custo médio
--   atual; valor disponível = disponível x custo; potencial = disponível
--   x preço. Foto atual (as_of), não do período.
-- * Compras: entradas recebidas no período pelo stock_ledger
--   (movement_type='purchase', qtd. x custo) — pedido não recebido não é
--   compra realizada; valor pedido informado à parte.
-- * Inadimplência: foto atual de títulos a receber de clientes
--   (financial_entries kind='income' em aberto) vencidos (due_date < hoje
--   no fuso da empresa), pelo saldo restante; recebível de cartão (risco
--   da adquirente) e contas a pagar vencidas informados à parte, sem
--   misturar. Saldo de venda legada sem título é explicitado.
-- * Gaveta do período: dinheiro aplicado das vendas + suprimentos +
--   recebimentos de títulos em dinheiro - sangrias - estornos em dinheiro
--   - pagamentos de títulos em dinheiro (38.14). Pix/cartão/online fora.
-- Agregação sempre no banco (sem truncamento de 1.000 linhas); listagens
-- usam as views com paginação explícita e total no frontend.
-- Views e RPCs security_invoker: a RLS do chamador isola o tenant; a RPC
-- ainda exige permissão de leitura gerencial/vendas e só expõe custo/lucro
-- a quem tem visão de custos/lucros. Guard de estoque e fase 37 intactos.
-- ============================================================================

-- 1. Fatos comerciais por venda/pedido (listagens oficiais) -------------------
CREATE OR REPLACE VIEW public.vw_commercial_sale_facts
WITH (security_invoker = true) AS
WITH company_tz AS (
  SELECT id AS company_id, COALESCE(timezone, 'America/Sao_Paulo') AS tz
  FROM public.companies
)
SELECT
  s.company_id,
  'presencial'::text AS channel,
  s.id AS sale_id,
  NULL::uuid AS order_id,
  s.number::text AS reference_number,
  s.created_at AS occurred_at,
  (s.created_at AT TIME ZONE ct.tz)::date AS competence_date,
  s.customer_name,
  s.customer_phone,
  s.user_id AS operator_id,
  s.status,
  (s.status IN ('cancelled', 'cancelada')) AS is_cancelled,
  (s.status NOT IN ('cancelled', 'cancelada')) AS counts_in_sales_count,
  ROUND(COALESCE(s.subtotal, 0)
        + GREATEST(COALESCE(s.surcharge, 0), COALESCE(s.surcharge_amount, 0))
        + COALESCE(s.delivery_fee, 0) + COALESCE(s.service_fee, 0), 2)
    AS gross_amount,
  ROUND(COALESCE(s.discount, 0), 2) AS discount_amount,
  ROUND(COALESCE(s.total, 0), 2) AS total_amount,
  ROUND(COALESCE(ref.refunds_gross, 0), 2) AS refunds_amount,
  ROUND(COALESCE(s.total, 0) - COALESCE(ref.refunds_gross, 0), 2) AS net_amount,
  ROUND(COALESCE(items.cmv_known, 0) - COALESCE(ref.cmv_reversal_known, 0), 2)
    AS cmv_known_cost,
  ROUND(COALESCE(items.cmv_estimated, 0) - COALESCE(ref.cmv_reversal_estimated, 0), 2)
    AS cmv_estimated_amount,
  COALESCE(items.has_estimated_cost, false) AS has_estimated_cost,
  s.payment_method AS primary_payment_method
FROM public.sales s
JOIN company_tz ct ON ct.company_id = s.company_id
LEFT JOIN LATERAL (
  SELECT
    SUM(CASE WHEN snap.cost IS NOT NULL AND NOT COALESCE(si.cost_is_estimated, false)
                        AND COALESCE(si.cost_source, 'historical') <> 'estimated_current'
             THEN si.quantity * snap.cost ELSE 0 END) AS cmv_known,
    SUM(CASE WHEN snap.cost IS NOT NULL AND NOT COALESCE(si.cost_is_estimated, false)
                        AND COALESCE(si.cost_source, 'historical') <> 'estimated_current'
             THEN 0
             ELSE si.quantity * COALESCE(snap.cost, p.cost, 0) END) AS cmv_estimated,
    BOOL_OR(snap.cost IS NULL OR COALESCE(si.cost_is_estimated, false)
                        OR COALESCE(si.cost_source, 'historical') = 'estimated_current')
      AS has_estimated_cost
  FROM public.sale_items si
  LEFT JOIN public.products p ON p.id = si.product_id
  CROSS JOIN LATERAL (
    SELECT COALESCE(NULLIF(si.cost_price, 0), NULLIF(si.unit_cost_at_sale, 0)) AS cost
  ) snap
  WHERE si.sale_id = s.id
) items ON true
LEFT JOIN LATERAL (
  SELECT
    SUM(COALESCE(sr.gross_amount,
                 sr.refunded_amount + COALESCE(sr.receivable_reduction_amount, 0)))
      AS refunds_gross,
    SUM(COALESCE((
      SELECT SUM(CASE WHEN snap.cost IS NOT NULL
                        AND NOT COALESCE(si.cost_is_estimated, false)
                        AND COALESCE(si.cost_source, 'historical') <> 'estimated_current'
                      THEN sri.quantity * snap.cost ELSE 0 END)
      FROM public.sale_refund_items sri
      JOIN public.sale_items si ON si.id = sri.sale_item_id
      CROSS JOIN LATERAL (
        SELECT COALESCE(NULLIF(si.cost_price, 0), NULLIF(si.unit_cost_at_sale, 0)) AS cost
      ) snap
      WHERE sri.refund_id = sr.id
        AND (sri.condition = 'revendavel'
             OR (sri.condition IS NULL AND COALESCE(sri.returned_to_stock, false)))
    ), 0)) AS cmv_reversal_known,
    SUM(COALESCE((
      SELECT SUM(CASE WHEN snap.cost IS NOT NULL
                        AND NOT COALESCE(si.cost_is_estimated, false)
                        AND COALESCE(si.cost_source, 'historical') <> 'estimated_current'
                      THEN 0
                      ELSE sri.quantity * COALESCE(snap.cost, p.cost, 0) END)
      FROM public.sale_refund_items sri
      JOIN public.sale_items si ON si.id = sri.sale_item_id
      LEFT JOIN public.products p ON p.id = si.product_id
      CROSS JOIN LATERAL (
        SELECT COALESCE(NULLIF(si.cost_price, 0), NULLIF(si.unit_cost_at_sale, 0)) AS cost
      ) snap
      WHERE sri.refund_id = sr.id
        AND (sri.condition = 'revendavel'
             OR (sri.condition IS NULL AND COALESCE(sri.returned_to_stock, false)))
    ), 0)) AS cmv_reversal_estimated
  FROM public.sale_refunds sr
  WHERE sr.sale_id = s.id
) ref ON true
WHERE s.status IN ('completed', 'concluida', 'parcialmente_cancelada', 'partially_refunded')
   OR (s.status IN ('cancelled', 'cancelada')
       AND EXISTS (SELECT 1 FROM public.sale_refunds sr2 WHERE sr2.sale_id = s.id))
UNION ALL
SELECT
  o.company_id,
  'online'::text AS channel,
  NULL::uuid AS sale_id,
  o.id AS order_id,
  o.order_number::text AS reference_number,
  COALESCE(o.payment_confirmed_at, o.created_at) AS occurred_at,
  (COALESCE(o.payment_confirmed_at, o.created_at) AT TIME ZONE ct.tz)::date
    AS competence_date,
  o.customer_name,
  o.customer_phone,
  NULL::uuid AS operator_id,
  o.order_status AS status,
  (o.order_status = 'cancelled') AS is_cancelled,
  true AS counts_in_sales_count,
  ROUND(o.paid_amount, 2) AS gross_amount,
  0::numeric AS discount_amount,
  ROUND(o.paid_amount, 2) AS total_amount,
  ROUND(LEAST(o.paid_amount,
              COALESCE(o.refunded_amount, 0) + COALESCE(o.refund_pending_amount, 0)), 2)
    AS refunds_amount,
  ROUND(o.paid_amount
        - LEAST(o.paid_amount,
                COALESCE(o.refunded_amount, 0) + COALESCE(o.refund_pending_amount, 0)), 2)
    AS net_amount,
  ROUND(COALESCE(items.cmv_known, 0), 2) AS cmv_known_cost,
  ROUND(COALESCE(items.cmv_estimated, 0), 2) AS cmv_estimated_amount,
  COALESCE(items.has_estimated_cost, false) AS has_estimated_cost,
  o.payment_method AS primary_payment_method
FROM public.omnichannel_orders o
JOIN company_tz ct ON ct.company_id = o.company_id
LEFT JOIN LATERAL (
  SELECT
    SUM(CASE WHEN NULLIF(oi.cost_price, 0) IS NOT NULL
             THEN GREATEST(oi.quantity - COALESCE(oi.cancelled_quantity, 0), 0)
                  * oi.cost_price
             ELSE 0 END) AS cmv_known,
    SUM(CASE WHEN NULLIF(oi.cost_price, 0) IS NOT NULL THEN 0
             ELSE GREATEST(oi.quantity - COALESCE(oi.cancelled_quantity, 0), 0)
                  * COALESCE(p.cost, 0) END) AS cmv_estimated,
    BOOL_OR(NULLIF(oi.cost_price, 0) IS NULL) AS has_estimated_cost
  FROM public.omnichannel_order_items oi
  LEFT JOIN public.products p ON p.id = oi.product_id
  WHERE oi.order_id = o.id
) items ON true
WHERE COALESCE(o.paid_amount, 0) > 0;

COMMENT ON VIEW public.vw_commercial_sale_facts IS
  'Fatos comerciais oficiais (38.17): venda presencial incluída e pedido online pago, com bruto/desconto/total/devoluções/líquido da venda e CMV histórico com estimativa explicitada. security_invoker.';

REVOKE ALL ON public.vw_commercial_sale_facts FROM PUBLIC, anon;
GRANT SELECT ON public.vw_commercial_sale_facts TO authenticated, service_role;

-- 2. Valoração oficial do estoque --------------------------------------------
CREATE OR REPLACE VIEW public.vw_inventory_valuation
WITH (security_invoker = true) AS
SELECT
  a.company_id,
  a.product_id,
  a.name,
  a.sku,
  a.category,
  a.active,
  a.physical_stock,
  a.reserved_stock,
  a.damaged_stock,
  a.available_stock,
  a.in_transit_stock,
  a.min_stock,
  a.cost,
  a.price,
  ROUND(a.physical_stock * COALESCE(a.cost, 0), 2) AS stock_value_cost,
  ROUND(a.available_stock * COALESCE(a.cost, 0), 2) AS available_value_cost,
  ROUND(a.available_stock * COALESCE(a.price, 0), 2) AS available_value_price
FROM public.vw_product_availability a;

COMMENT ON VIEW public.vw_inventory_valuation IS
  'Valor do estoque oficial (38.17) sobre a disponibilidade 38.3: valor a custo pelo físico x custo médio atual; disponível e potencial pelo disponível. security_invoker.';

REVOKE ALL ON public.vw_inventory_valuation FROM PUBLIC, anon;
GRANT SELECT ON public.vw_inventory_valuation TO authenticated, service_role;

-- 3. Indicadores do período (agregação no banco) ------------------------------
CREATE OR REPLACE FUNCTION public.commercial_indicators_json(
  _comp uuid,
  _from date,
  _to date,
  _can_cost boolean
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _tz text;
  _today date;
  _result jsonb;
BEGIN
  IF _comp IS NULL OR _comp IS DISTINCT FROM public.auth_company_id() THEN
    RAISE EXCEPTION 'Empresa não identificada.';
  END IF;
  IF _from IS NULL OR _to IS NULL OR _to < _from THEN
    RAISE EXCEPTION 'Período inválido: informe abertura e fechamento (de <= até).';
  END IF;
  SELECT COALESCE(timezone, 'America/Sao_Paulo') INTO _tz
  FROM public.companies WHERE id = _comp;
  _tz := COALESCE(_tz, 'America/Sao_Paulo');
  _today := (now() AT TIME ZONE _tz)::date;

  WITH facts AS (
    SELECT * FROM public.vw_commercial_sale_facts
    WHERE company_id = _comp AND competence_date BETWEEN _from AND _to
  ),
  sales_agg AS (
    SELECT
      COALESCE(SUM(gross_amount), 0) AS gross_revenue,
      COALESCE(SUM(discount_amount), 0) AS discounts,
      COALESCE(SUM(gross_amount) FILTER (WHERE channel = 'online'), 0) AS online_gross,
      COUNT(*) FILTER (WHERE counts_in_sales_count) AS sales_count,
      COUNT(*) FILTER (WHERE channel = 'presencial' AND counts_in_sales_count)
        AS presencial_count,
      COUNT(*) FILTER (WHERE channel = 'online') AS online_count,
      COUNT(*) FILTER (WHERE channel = 'presencial' AND is_cancelled)
        AS cancelled_count,
      COALESCE(SUM(total_amount) FILTER (WHERE channel = 'presencial' AND is_cancelled), 0)
        AS cancelled_amount,
      COUNT(*) FILTER (WHERE has_estimated_cost) AS estimated_cost_sales_count
    FROM facts
  ),
  refunds_agg AS (
    -- Devolução presencial deduz no período da devolução (DRE, unidade 6);
    -- online deduz no período do pagamento (atribuição da DRE).
    SELECT
      COALESCE((SELECT SUM(COALESCE(sr.gross_amount,
                    sr.refunded_amount + COALESCE(sr.receivable_reduction_amount, 0)))
                FROM public.sale_refunds sr
                WHERE sr.company_id = _comp
                  AND (sr.created_at AT TIME ZONE _tz)::date BETWEEN _from AND _to), 0)
        + COALESCE((SELECT SUM(refunds_amount) FROM facts WHERE channel = 'online'), 0)
        AS refunds_deduction,
      (SELECT COUNT(*) FROM public.sale_refunds sr
       WHERE sr.company_id = _comp
         AND (sr.created_at AT TIME ZONE _tz)::date BETWEEN _from AND _to)
        AS refunds_count,
      COALESCE((SELECT SUM(sr.refunded_amount) FROM public.sale_refunds sr
                WHERE sr.company_id = _comp
                  AND (sr.created_at AT TIME ZONE _tz)::date BETWEEN _from AND _to), 0)
        AS refunds_money_amount
  ),
  cmv_agg AS (
    SELECT
      COALESCE((SELECT SUM(cmv_known_cost + cmv_estimated_amount) FROM facts), 0)
        -- facts traz CMV líquido da vida da venda; o período segue a DRE:
        -- CMV da venda no período da venda e reversão no período da
        -- devolução. Ajuste: soma de volta a reversão de vendas do período
        -- e deduz a reversão ocorrida no período (qualquer venda).
        + COALESCE((
            SELECT SUM(sri.quantity * COALESCE(snap.cost, p.cost, 0))
            FROM public.sale_refund_items sri
            JOIN public.sale_refunds sr ON sr.id = sri.refund_id
            JOIN public.sales s ON s.id = sr.sale_id
            JOIN public.sale_items si ON si.id = sri.sale_item_id
            LEFT JOIN public.products p ON p.id = si.product_id
            CROSS JOIN LATERAL (
              SELECT COALESCE(NULLIF(si.cost_price, 0),
                              NULLIF(si.unit_cost_at_sale, 0)) AS cost
            ) snap
            WHERE sr.company_id = _comp
              AND (s.created_at AT TIME ZONE _tz)::date BETWEEN _from AND _to
              AND (sri.condition = 'revendavel'
                   OR (sri.condition IS NULL AND COALESCE(sri.returned_to_stock, false)))
          ), 0)
        - COALESCE((
            SELECT SUM(sri.quantity * COALESCE(snap.cost, p.cost, 0))
            FROM public.sale_refund_items sri
            JOIN public.sale_refunds sr ON sr.id = sri.refund_id
            JOIN public.sale_items si ON si.id = sri.sale_item_id
            LEFT JOIN public.products p ON p.id = si.product_id
            CROSS JOIN LATERAL (
              SELECT COALESCE(NULLIF(si.cost_price, 0),
                              NULLIF(si.unit_cost_at_sale, 0)) AS cost
            ) snap
            WHERE sr.company_id = _comp
              AND (sr.created_at AT TIME ZONE _tz)::date BETWEEN _from AND _to
              AND (sri.condition = 'revendavel'
                   OR (sri.condition IS NULL AND COALESCE(sri.returned_to_stock, false)))
          ), 0) AS cmv_cost,
      COALESCE((SELECT SUM(cmv_known_cost) FROM facts), 0)
        + COALESCE((
            SELECT SUM(sri.quantity * snap.cost)
            FROM public.sale_refund_items sri
            JOIN public.sale_refunds sr ON sr.id = sri.refund_id
            JOIN public.sales s ON s.id = sr.sale_id
            JOIN public.sale_items si ON si.id = sri.sale_item_id
            CROSS JOIN LATERAL (
              SELECT COALESCE(NULLIF(si.cost_price, 0),
                              NULLIF(si.unit_cost_at_sale, 0)) AS cost
            ) snap
            WHERE sr.company_id = _comp AND snap.cost IS NOT NULL
              AND NOT COALESCE(si.cost_is_estimated, false)
                        AND COALESCE(si.cost_source, 'historical') <> 'estimated_current'
              AND (s.created_at AT TIME ZONE _tz)::date BETWEEN _from AND _to
              AND (sri.condition = 'revendavel'
                   OR (sri.condition IS NULL AND COALESCE(sri.returned_to_stock, false)))
          ), 0)
        - COALESCE((
            SELECT SUM(sri.quantity * snap.cost)
            FROM public.sale_refund_items sri
            JOIN public.sale_refunds sr ON sr.id = sri.refund_id
            JOIN public.sale_items si ON si.id = sri.sale_item_id
            CROSS JOIN LATERAL (
              SELECT COALESCE(NULLIF(si.cost_price, 0),
                              NULLIF(si.unit_cost_at_sale, 0)) AS cost
            ) snap
            WHERE sr.company_id = _comp AND snap.cost IS NOT NULL
              AND NOT COALESCE(si.cost_is_estimated, false)
                        AND COALESCE(si.cost_source, 'historical') <> 'estimated_current'
              AND (sr.created_at AT TIME ZONE _tz)::date BETWEEN _from AND _to
              AND (sri.condition = 'revendavel'
                   OR (sri.condition IS NULL AND COALESCE(sri.returned_to_stock, false)))
          ), 0) AS cmv_known_cost
  ),
  entries_agg AS (
    SELECT
      COALESCE(SUM(amount) FILTER (WHERE kind = 'expense'), 0) AS expenses,
      COALESCE(SUM(amount) FILTER (
        WHERE kind = 'expense' AND expense_type IN ('fixed', 'payroll')), 0)
        AS fixed_expenses,
      COALESCE(SUM(amount) FILTER (
        WHERE kind = 'expense' AND expense_type = 'variable'), 0) AS variable_expenses,
      COALESCE(SUM(amount) FILTER (
        WHERE kind = 'expense' AND expense_type = 'tax'), 0) AS taxes,
      COALESCE(SUM(amount) FILTER (WHERE kind = 'income'), 0) AS other_income
    FROM public.financial_entries
    WHERE company_id = _comp AND source IS NULL
      AND COALESCE(competence_date, due_date) BETWEEN _from AND _to
  ),
  payments AS (
    SELECT method, SUM(received) AS received, SUM(refunded) AS refunded,
           SUM(tx_count) AS tx_count
    FROM (
      SELECT COALESCE(sp.payment_method, sp.method, 'dinheiro') AS method,
             sp.amount AS received, 0::numeric AS refunded, 1 AS tx_count
      FROM public.sale_payments sp
      JOIN public.sales s ON s.id = sp.sale_id
      WHERE s.company_id = _comp
        AND (s.created_at AT TIME ZONE _tz)::date BETWEEN _from AND _to
        AND COALESCE(sp.payment_method, sp.method) <> 'fiado'
        AND COALESCE(sp.status, 'manual_registered')
            IN ('manual_registered', 'provider_confirmed')
      UNION ALL
      SELECT COALESCE(NULLIF(o.payment_method, ''), 'online'),
             o.paid_amount, 0, 1
      FROM public.omnichannel_orders o
      WHERE o.company_id = _comp AND COALESCE(o.paid_amount, 0) > 0
        AND (COALESCE(o.payment_confirmed_at, o.created_at) AT TIME ZONE _tz)::date
            BETWEEN _from AND _to
      UNION ALL
      SELECT COALESCE(NULLIF(sr.refund_method, ''), 'sem_reembolso'),
             0, sr.refunded_amount, 0
      FROM public.sale_refunds sr
      WHERE sr.company_id = _comp AND COALESCE(sr.refunded_amount, 0) > 0
        AND (sr.created_at AT TIME ZONE _tz)::date BETWEEN _from AND _to
      UNION ALL
      SELECT COALESCE(NULLIF(o.payment_method, ''), 'online'),
             0, LEAST(o.paid_amount,
                      COALESCE(o.refunded_amount, 0)
                      + COALESCE(o.refund_pending_amount, 0)), 0
      FROM public.omnichannel_orders o
      WHERE o.company_id = _comp AND COALESCE(o.paid_amount, 0) > 0
        AND (COALESCE(o.payment_confirmed_at, o.created_at) AT TIME ZONE _tz)::date
            BETWEEN _from AND _to
    ) raw
    GROUP BY method
  ),
  daily AS (
    SELECT
      d::date AS day,
      COALESCE(f.net, 0) - COALESCE(r.refunds, 0) AS net_revenue,
      COALESCE(f.sales_count, 0) AS sales_count,
      COALESCE(e.expenses, 0) AS expenses
    FROM generate_series(_from, _to, interval '1 day') d
    LEFT JOIN (
      SELECT competence_date,
             SUM(gross_amount - discount_amount
                 - CASE WHEN channel = 'online' THEN refunds_amount ELSE 0 END) AS net,
             COUNT(*) FILTER (WHERE counts_in_sales_count) AS sales_count
      FROM facts GROUP BY competence_date
    ) f ON f.competence_date = d::date
    LEFT JOIN (
      SELECT (sr.created_at AT TIME ZONE _tz)::date AS day,
             SUM(COALESCE(sr.gross_amount,
                 sr.refunded_amount + COALESCE(sr.receivable_reduction_amount, 0)))
               AS refunds
      FROM public.sale_refunds sr
      WHERE sr.company_id = _comp
        AND (sr.created_at AT TIME ZONE _tz)::date BETWEEN _from AND _to
      GROUP BY 1
    ) r ON r.day = d::date
    LEFT JOIN (
      SELECT COALESCE(competence_date, due_date) AS day, SUM(amount) AS expenses
      FROM public.financial_entries
      WHERE company_id = _comp AND source IS NULL AND kind = 'expense'
        AND COALESCE(competence_date, due_date) BETWEEN _from AND _to
      GROUP BY 1
    ) e ON e.day = d::date
  ),
  hourly AS (
    SELECT hour, SUM(net) AS net_revenue, SUM(sales_count) AS sales_count
    FROM (
      SELECT EXTRACT(HOUR FROM (occurred_at AT TIME ZONE _tz))::int AS hour,
             gross_amount - discount_amount
               - CASE WHEN channel = 'online' THEN refunds_amount ELSE 0 END AS net,
             CASE WHEN counts_in_sales_count THEN 1 ELSE 0 END AS sales_count
      FROM facts
      UNION ALL
      SELECT EXTRACT(HOUR FROM (sr.created_at AT TIME ZONE _tz))::int,
             -COALESCE(sr.gross_amount,
                 sr.refunded_amount + COALESCE(sr.receivable_reduction_amount, 0)),
             0
      FROM public.sale_refunds sr
      WHERE sr.company_id = _comp
        AND (sr.created_at AT TIME ZONE _tz)::date BETWEEN _from AND _to
    ) raw
    GROUP BY hour
  ),
  product_rows AS (
    SELECT product_id, product_name, category,
           SUM(qty) AS qty, SUM(revenue) AS revenue,
           SUM(cmv) AS cmv, BOOL_OR(has_estimated_cost) AS has_estimated_cost
    FROM (
      SELECT si.product_id, si.product_name, p.category,
             si.quantity AS qty,
             si.quantity * COALESCE(si.unit_price, 0)
               - COALESCE(si.discount_amount, 0) AS revenue,
             si.quantity * COALESCE(snap.cost, p.cost, 0) AS cmv,
             (snap.cost IS NULL OR COALESCE(si.cost_is_estimated, false)
                        OR COALESCE(si.cost_source, 'historical') = 'estimated_current')
               AS has_estimated_cost
      FROM public.sale_items si
      JOIN public.sales s ON s.id = si.sale_id
      LEFT JOIN public.products p ON p.id = si.product_id
      CROSS JOIN LATERAL (
        SELECT COALESCE(NULLIF(si.cost_price, 0),
                        NULLIF(si.unit_cost_at_sale, 0)) AS cost
      ) snap
      WHERE s.company_id = _comp
        AND (s.created_at AT TIME ZONE _tz)::date BETWEEN _from AND _to
        AND (s.status IN ('completed', 'concluida', 'parcialmente_cancelada',
                          'partially_refunded')
             OR (s.status IN ('cancelled', 'cancelada')
                 AND EXISTS (SELECT 1 FROM public.sale_refunds x
                             WHERE x.sale_id = s.id)))
      UNION ALL
      SELECT si.product_id, si.product_name, p.category,
             -sri.quantity,
             -COALESCE(sri.subtotal, sri.quantity * COALESCE(sri.effective_unit_price,
                        sri.unit_price, si.unit_price, 0)),
             CASE WHEN sri.condition = 'revendavel'
                       OR (sri.condition IS NULL
                           AND COALESCE(sri.returned_to_stock, false))
                  THEN -sri.quantity * COALESCE(snap.cost, p.cost, 0) ELSE 0 END,
             (snap.cost IS NULL OR COALESCE(si.cost_is_estimated, false)
                        OR COALESCE(si.cost_source, 'historical') = 'estimated_current')
      FROM public.sale_refund_items sri
      JOIN public.sale_refunds sr ON sr.id = sri.refund_id
      JOIN public.sale_items si ON si.id = sri.sale_item_id
      LEFT JOIN public.products p ON p.id = si.product_id
      CROSS JOIN LATERAL (
        SELECT COALESCE(NULLIF(si.cost_price, 0),
                        NULLIF(si.unit_cost_at_sale, 0)) AS cost
      ) snap
      WHERE sr.company_id = _comp
        AND (sr.created_at AT TIME ZONE _tz)::date BETWEEN _from AND _to
      UNION ALL
      SELECT oi.product_id, oi.product_name, p.category,
             GREATEST(oi.quantity - COALESCE(oi.cancelled_quantity, 0), 0),
             GREATEST(oi.quantity - COALESCE(oi.cancelled_quantity, 0), 0)
               * COALESCE(oi.unit_price, 0) - COALESCE(oi.discount_amount, 0),
             GREATEST(oi.quantity - COALESCE(oi.cancelled_quantity, 0), 0)
               * COALESCE(NULLIF(oi.cost_price, 0), p.cost, 0),
             NULLIF(oi.cost_price, 0) IS NULL
      FROM public.omnichannel_order_items oi
      JOIN public.omnichannel_orders o ON o.id = oi.order_id
      LEFT JOIN public.products p ON p.id = oi.product_id
      WHERE o.company_id = _comp AND COALESCE(o.paid_amount, 0) > 0
        AND (COALESCE(o.payment_confirmed_at, o.created_at) AT TIME ZONE _tz)::date
            BETWEEN _from AND _to
    ) raw
    GROUP BY product_id, product_name, category
  ),
  operator_rows AS (
    SELECT operator_id, channel, SUM(net) AS net_revenue, SUM(sales_count) AS sales_count
    FROM (
      SELECT operator_id, channel,
             gross_amount - discount_amount
               - CASE WHEN channel = 'online' THEN refunds_amount ELSE 0 END AS net,
             CASE WHEN counts_in_sales_count THEN 1 ELSE 0 END AS sales_count
      FROM facts
      UNION ALL
      SELECT s.user_id, 'presencial',
             -COALESCE(sr.gross_amount,
                 sr.refunded_amount + COALESCE(sr.receivable_reduction_amount, 0)),
             0
      FROM public.sale_refunds sr
      JOIN public.sales s ON s.id = sr.sale_id
      WHERE sr.company_id = _comp
        AND (sr.created_at AT TIME ZONE _tz)::date BETWEEN _from AND _to
    ) raw
    GROUP BY operator_id, channel
  ),
  customer_rows AS (
    SELECT customer_name, customer_phone, channel,
           COUNT(*) FILTER (WHERE counts_in_sales_count) AS purchases,
           SUM(net_amount) AS total_spent,
           MAX(occurred_at) AS last_purchase_at
    FROM facts
    WHERE NULLIF(trim(COALESCE(customer_name, '')), '') IS NOT NULL
    GROUP BY customer_name, customer_phone, channel
  ),
  inventory_agg AS (
    SELECT
      COUNT(*) AS active_skus,
      COALESCE(SUM(physical_stock), 0) AS physical_units,
      COALESCE(SUM(available_stock), 0) AS available_units,
      COALESCE(SUM(reserved_stock), 0) AS reserved_units,
      COALESCE(SUM(damaged_stock), 0) AS damaged_units,
      COALESCE(SUM(in_transit_stock), 0) AS in_transit_units,
      COALESCE(SUM(stock_value_cost), 0) AS stock_value_cost,
      COALESCE(SUM(available_value_cost), 0) AS available_value_cost,
      COALESCE(SUM(available_value_price), 0) AS available_value_price,
      COUNT(*) FILTER (WHERE available_stock < 0) AS negative_available_skus
    FROM public.vw_inventory_valuation
    WHERE company_id = _comp AND COALESCE(active, true)
  ),
  purchases_agg AS (
    SELECT
      COALESCE((SELECT SUM(quantity_delta * COALESCE(unit_cost, 0))
                FROM public.stock_ledger
                WHERE company_id = _comp AND movement_type = 'purchase'
                  AND (created_at AT TIME ZONE _tz)::date BETWEEN _from AND _to), 0)
        AS received_amount,
      COALESCE((SELECT SUM(quantity_delta)
                FROM public.stock_ledger
                WHERE company_id = _comp AND movement_type = 'purchase'
                  AND (created_at AT TIME ZONE _tz)::date BETWEEN _from AND _to), 0)
        AS received_units,
      (SELECT COUNT(*) FROM public.stock_ledger
       WHERE company_id = _comp AND movement_type = 'purchase'
         AND (created_at AT TIME ZONE _tz)::date BETWEEN _from AND _to)
        AS received_entries,
      COALESCE((SELECT SUM(total_amount) FROM public.purchase_orders
                WHERE company_id = _comp
                  AND status NOT IN ('draft', 'cancelled')
                  AND (created_at AT TIME ZONE _tz)::date BETWEEN _from AND _to), 0)
        AS ordered_amount
  ),
  receivables_agg AS (
    SELECT
      COALESCE((SELECT SUM(GREATEST(amount - COALESCE(settled_amount, 0), 0))
                FROM public.financial_entries
                WHERE company_id = _comp AND kind = 'income' AND NOT paid), 0)
        AS open_amount,
      COALESCE((SELECT SUM(GREATEST(amount - COALESCE(settled_amount, 0), 0))
                FROM public.financial_entries
                WHERE company_id = _comp AND kind = 'income' AND NOT paid
                  AND due_date < _today), 0) AS overdue_amount,
      (SELECT COUNT(*) FROM public.financial_entries
       WHERE company_id = _comp AND kind = 'income' AND NOT paid
         AND due_date < _today) AS overdue_count,
      COALESCE((SELECT SUM(GREATEST(net_amount - COALESCE(settled_amount, 0), 0))
                FROM public.card_receivables
                WHERE company_id = _comp AND NOT settled
                  AND COALESCE(status, 'pending') <> 'cancelled'), 0)
        AS card_open_amount,
      COALESCE((SELECT SUM(GREATEST(amount - COALESCE(settled_amount, 0), 0))
                FROM public.supplier_payables
                WHERE company_id = _comp AND NOT paid AND due_date < _today), 0)
        AS supplier_overdue_amount,
      COALESCE((SELECT SUM(s.remaining_amount) FROM public.sales s
                WHERE s.company_id = _comp
                  AND COALESCE(s.remaining_amount, 0) > 0
                  AND s.status IN ('completed', 'concluida',
                                   'parcialmente_cancelada', 'partially_refunded')
                  AND NOT EXISTS (
                    SELECT 1 FROM public.financial_entries fe
                    WHERE fe.sale_id = s.id AND fe.source = 'sale_remaining'
                      AND NOT fe.paid)), 0) AS legacy_unbilled_remaining_amount
  ),
  drawer_agg AS (
    SELECT
      COALESCE((SELECT SUM(sp.amount) FROM public.sale_payments sp
                JOIN public.sales s ON s.id = sp.sale_id
                WHERE s.company_id = _comp
                  AND COALESCE(sp.payment_method, sp.method) = 'dinheiro'
                  AND COALESCE(sp.status, 'manual_registered')
                      IN ('manual_registered', 'provider_confirmed')
                  AND (s.created_at AT TIME ZONE _tz)::date BETWEEN _from AND _to), 0)
        AS cash_sales,
      COALESCE((SELECT SUM(cm.amount) FROM public.cash_movements cm
                JOIN public.cash_sessions cs ON cs.id = cm.session_id
                WHERE cs.company_id = _comp AND cm.kind IN ('suprimento', 'in')
                  AND (cm.created_at AT TIME ZONE _tz)::date BETWEEN _from AND _to), 0)
        AS suprimentos,
      COALESCE((SELECT SUM(cm.amount) FROM public.cash_movements cm
                JOIN public.cash_sessions cs ON cs.id = cm.session_id
                WHERE cs.company_id = _comp AND cm.kind IN ('sangria', 'out')
                  AND (cm.created_at AT TIME ZONE _tz)::date BETWEEN _from AND _to), 0)
        AS sangrias,
      COALESCE((SELECT SUM(cm.amount) FROM public.cash_movements cm
                JOIN public.cash_sessions cs ON cs.id = cm.session_id
                WHERE cs.company_id = _comp AND cm.kind = 'estorno_venda'
                  AND (cm.created_at AT TIME ZONE _tz)::date BETWEEN _from AND _to), 0)
        AS cash_refunds,
      COALESCE((SELECT SUM(cm.amount) FROM public.cash_movements cm
                JOIN public.cash_sessions cs ON cs.id = cm.session_id
                WHERE cs.company_id = _comp AND cm.kind = 'recebimento_titulo'
                  AND (cm.created_at AT TIME ZONE _tz)::date BETWEEN _from AND _to), 0)
        AS title_receipts,
      COALESCE((SELECT SUM(cm.amount) FROM public.cash_movements cm
                JOIN public.cash_sessions cs ON cs.id = cm.session_id
                WHERE cs.company_id = _comp AND cm.kind = 'pagamento_titulo'
                  AND (cm.created_at AT TIME ZONE _tz)::date BETWEEN _from AND _to), 0)
        AS title_payments
  ),
  card_fees_agg AS (
    SELECT COALESCE(SUM(COALESCE(NULLIF(cr.fee_amount, 0),
                    GREATEST(cr.gross_amount - cr.net_amount, 0))), 0) AS card_fees
    FROM public.card_receivables cr
    LEFT JOIN public.sales s ON s.id = cr.sale_id
    WHERE cr.company_id = _comp
      AND COALESCE(cr.status, 'pending') <> 'cancelled'
      AND COALESCE((s.created_at AT TIME ZONE _tz)::date, cr.expected_date)
          BETWEEN _from AND _to
  ),
  core AS (
    SELECT
      sa.*, ra.*, ca.*, ea.*, ia.*, pa.*, rec.*, dr.*, cf.card_fees,
      ROUND(sa.gross_revenue - sa.discounts - ra.refunds_deduction, 2) AS net_revenue,
      ROUND(sa.online_gross
            - COALESCE((SELECT SUM(refunds_amount) FROM facts
                        WHERE channel = 'online'), 0), 2) AS online_net,
      ROUND(ca.cmv_cost - ca.cmv_known_cost, 2) AS cmv_estimated_amount
    FROM sales_agg sa, refunds_agg ra, cmv_agg ca, entries_agg ea,
         inventory_agg ia, purchases_agg pa, receivables_agg rec,
         drawer_agg dr, card_fees_agg cf
  )
  SELECT jsonb_build_object(
    'period', jsonb_build_object(
      'from', _from, 'to', _to, 'timezone', _tz,
      'opening', 'inclusiva (00:00 local)', 'closing', 'exclusiva (dia seguinte 00:00 local)'),
    'gross_revenue', ROUND(c.gross_revenue, 2),
    'discounts', ROUND(c.discounts, 2),
    'refunds_deduction', ROUND(c.refunds_deduction, 2),
    'net_revenue', c.net_revenue,
    'presencial_net_revenue', ROUND(c.net_revenue - c.online_net, 2),
    'online_gross_revenue', ROUND(c.online_gross, 2),
    'online_net_revenue', c.online_net,
    'online_orders_count', c.online_count,
    'sales_count', c.sales_count,
    'presencial_sales_count', c.presencial_count,
    'avg_ticket', CASE WHEN c.sales_count > 0
                       THEN ROUND(c.net_revenue / c.sales_count, 2) ELSE 0 END,
    'cancelled_count', c.cancelled_count,
    'cancelled_amount', ROUND(c.cancelled_amount, 2),
    'refunds_count', c.refunds_count,
    'refunds_money_amount', ROUND(c.refunds_money_amount, 2),
    'cmv_cost', CASE WHEN _can_cost THEN ROUND(c.cmv_cost, 2) END,
    'cmv_known_cost', CASE WHEN _can_cost THEN ROUND(c.cmv_known_cost, 2) END,
    'cmv_estimated_amount', CASE WHEN _can_cost THEN c.cmv_estimated_amount END,
    'estimated_cost_sales_count', c.estimated_cost_sales_count,
    'gross_profit', CASE WHEN _can_cost
                         THEN ROUND(c.net_revenue - c.cmv_cost, 2) END,
    'margin_pct', CASE WHEN _can_cost AND c.net_revenue > 0
                       THEN ROUND((c.net_revenue - c.cmv_cost) / c.net_revenue * 100, 2)
                       WHEN _can_cost THEN 0 END,
    'markup_pct', CASE WHEN _can_cost AND c.cmv_cost > 0
                       THEN ROUND((c.net_revenue - c.cmv_cost) / c.cmv_cost * 100, 2)
                       WHEN _can_cost THEN 0 END,
    'expenses', ROUND(c.expenses, 2),
    'fixed_expenses', ROUND(c.fixed_expenses, 2),
    'variable_expenses', ROUND(c.variable_expenses, 2),
    'taxes', ROUND(c.taxes, 2),
    'other_income', ROUND(c.other_income, 2),
    'card_fees', ROUND(c.card_fees, 2),
    'payments_by_method', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'method', method,
               'received_amount', ROUND(received, 2),
               'refunded_amount', ROUND(refunded, 2),
               'net_received_amount', ROUND(received - refunded, 2),
               'transactions', tx_count)
             ORDER BY received - refunded DESC)
      FROM payments), '[]'::jsonb),
    'daily_series', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'date', day, 'net_revenue', ROUND(net_revenue, 2),
               'sales_count', sales_count, 'expenses', ROUND(expenses, 2))
             ORDER BY day)
      FROM daily), '[]'::jsonb),
    'hourly_series', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'hour', hour, 'net_revenue', ROUND(net_revenue, 2),
               'sales_count', sales_count) ORDER BY hour)
      FROM hourly), '[]'::jsonb),
    'products', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'product_id', product_id, 'product_name', product_name,
               'category', COALESCE(category, 'Geral'),
               'quantity', qty, 'revenue', ROUND(revenue, 2),
               'cmv_cost', CASE WHEN _can_cost THEN ROUND(cmv, 2) END,
               'gross_profit', CASE WHEN _can_cost THEN ROUND(revenue - cmv, 2) END,
               'has_estimated_cost', has_estimated_cost)
             ORDER BY revenue DESC)
      FROM product_rows), '[]'::jsonb),
    'operators', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'operator_id', o.operator_id, 'channel', o.channel,
               'operator_name', CASE WHEN o.channel = 'online' THEN 'Online'
                                     ELSE COALESCE(up.full_name, up.email,
                                                   'Operador do Caixa') END,
               'sales_count', o.sales_count,
               'net_revenue', ROUND(o.net_revenue, 2),
               'avg_ticket', CASE WHEN o.sales_count > 0
                                  THEN ROUND(o.net_revenue / o.sales_count, 2)
                                  ELSE 0 END)
             ORDER BY o.net_revenue DESC)
      FROM operator_rows o
      LEFT JOIN public.user_profiles up ON up.id = o.operator_id), '[]'::jsonb),
    'customers', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'customer_name', customer_name, 'customer_phone', customer_phone,
               'channel', channel, 'purchases', purchases,
               'total_spent', ROUND(total_spent, 2),
               'last_purchase_at', last_purchase_at)
             ORDER BY total_spent DESC)
      FROM customer_rows), '[]'::jsonb),
    'inventory', jsonb_build_object(
      'as_of', now(), 'active_skus', c.active_skus,
      'physical_units', c.physical_units, 'available_units', c.available_units,
      'reserved_units', c.reserved_units, 'damaged_units', c.damaged_units,
      'in_transit_units', c.in_transit_units,
      'stock_value_cost', CASE WHEN _can_cost THEN ROUND(c.stock_value_cost, 2) END,
      'available_value_cost',
        CASE WHEN _can_cost THEN ROUND(c.available_value_cost, 2) END,
      'available_value_price', ROUND(c.available_value_price, 2),
      'negative_available_skus', c.negative_available_skus),
    'purchases', jsonb_build_object(
      'received_amount', CASE WHEN _can_cost THEN ROUND(c.received_amount, 2) END,
      'received_units', c.received_units,
      'received_entries', c.received_entries,
      'ordered_amount', CASE WHEN _can_cost THEN ROUND(c.ordered_amount, 2) END),
    'receivables', jsonb_build_object(
      'as_of', _today,
      'open_amount', ROUND(c.open_amount, 2),
      'overdue_amount', ROUND(c.overdue_amount, 2),
      'overdue_count', c.overdue_count,
      'card_open_amount', ROUND(c.card_open_amount, 2),
      'supplier_overdue_amount', ROUND(c.supplier_overdue_amount, 2),
      'legacy_unbilled_remaining_amount',
        ROUND(c.legacy_unbilled_remaining_amount, 2)),
    'stagnant_products', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'product_id', v.product_id, 'product_name', v.name,
               'stock', v.physical_stock,
               'cost', CASE WHEN _can_cost THEN v.cost END,
               'total_cost', CASE WHEN _can_cost THEN v.stock_value_cost END,
               'days_since_last_sale',
                 CASE WHEN last_sale.last_at IS NULL THEN NULL
                      ELSE (_today - (last_sale.last_at AT TIME ZONE _tz)::date) END)
             ORDER BY v.stock_value_cost DESC)
      FROM (
        SELECT * FROM public.vw_inventory_valuation
        WHERE company_id = _comp AND COALESCE(active, true) AND physical_stock > 0
      ) v
      LEFT JOIN LATERAL (
        SELECT MAX(occurred) AS last_at FROM (
          SELECT s.created_at AS occurred
          FROM public.sale_items si
          JOIN public.sales s ON s.id = si.sale_id
          WHERE si.product_id = v.product_id AND s.company_id = _comp
            AND s.status IN ('completed', 'concluida', 'parcialmente_cancelada',
                             'partially_refunded')
          UNION ALL
          SELECT COALESCE(o.payment_confirmed_at, o.created_at)
          FROM public.omnichannel_order_items oi
          JOIN public.omnichannel_orders o ON o.id = oi.order_id
          WHERE oi.product_id = v.product_id AND o.company_id = _comp
            AND COALESCE(o.paid_amount, 0) > 0
        ) all_sales
      ) last_sale ON true
      WHERE last_sale.last_at IS NULL
         OR (_today - (last_sale.last_at AT TIME ZONE _tz)::date) >= 15
    ), '[]'::jsonb),
    'cash_drawer', jsonb_build_object(
      'cash_sales', ROUND(c.cash_sales, 2),
      'suprimentos', ROUND(c.suprimentos, 2),
      'sangrias', ROUND(c.sangrias, 2),
      'cash_refunds', ROUND(c.cash_refunds, 2),
      'title_receipts', ROUND(c.title_receipts, 2),
      'title_payments', ROUND(c.title_payments, 2),
      'inflows', ROUND(c.cash_sales + c.suprimentos + c.title_receipts, 2),
      'outflows', ROUND(c.sangrias + c.cash_refunds + c.title_payments, 2),
      'net_movement', ROUND(c.cash_sales + c.suprimentos + c.title_receipts
                            - c.sangrias - c.cash_refunds - c.title_payments, 2))
  )
  INTO _result
  FROM core c;
  RETURN _result;
END;
$function$;

COMMENT ON FUNCTION public.commercial_indicators_json(uuid, date, date, boolean) IS
  'Núcleo dos indicadores oficiais 38.17 (security_invoker, RLS do chamador); só aceita a empresa do próprio chamador.';

REVOKE ALL ON FUNCTION public.commercial_indicators_json(uuid, date, date, boolean)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.commercial_indicators_json(uuid, date, date, boolean)
  TO authenticated, service_role;

-- 4. RPC pública por período explícito + dashboard por período nomeado -------
CREATE OR REPLACE FUNCTION public.get_commercial_indicators(_from date, _to date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _comp uuid := public.auth_company_id();
  _can_cost boolean;
BEGIN
  IF auth.uid() IS NULL OR _comp IS NULL THEN
    RAISE EXCEPTION 'Empresa não identificada.';
  END IF;
  IF NOT (public.has_company_permission('can_view_profits')
          OR public.has_company_permission('can_view_costs')
          OR public.has_company_permission('can_configure_company')
          OR public.has_company_permission('close_cash')
          OR public.has_company_permission('can_sell')) THEN
    RAISE EXCEPTION 'Sem permissão para relatórios comerciais.';
  END IF;
  _can_cost := public.has_company_permission('can_view_profits')
            OR public.has_company_permission('can_view_costs')
            OR public.has_company_permission('can_configure_company')
            OR public.has_company_permission('close_cash');
  RETURN public.commercial_indicators_json(_comp, _from, _to, _can_cost);
END;
$function$;

COMMENT ON FUNCTION public.get_commercial_indicators(date, date) IS
  'Indicadores comerciais oficiais 38.17 do período [de, até] no fuso da empresa: dashboard e relatórios leem daqui (mesmo período = mesmo número).';

CREATE OR REPLACE FUNCTION public.get_dashboard_indicators(_period text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _comp uuid := public.auth_company_id();
  _tz text;
  _today date;
  _from date;
  _prev_from date;
  _prev_to date;
  _current jsonb;
BEGIN
  IF _period NOT IN ('today', '7d', '30d', 'month') THEN
    RAISE EXCEPTION 'Período de dashboard inválido: use today, 7d, 30d ou month.';
  END IF;
  SELECT COALESCE(timezone, 'America/Sao_Paulo') INTO _tz
  FROM public.companies WHERE id = _comp;
  _today := (now() AT TIME ZONE COALESCE(_tz, 'America/Sao_Paulo'))::date;
  -- Abertura/fechamento no fuso da empresa, não no navegador.
  IF _period = 'today' THEN
    _from := _today; _prev_from := _today - 1; _prev_to := _today - 1;
  ELSIF _period = '7d' THEN
    _from := _today - 6; _prev_from := _today - 13; _prev_to := _today - 7;
  ELSIF _period = 'month' THEN
    _from := date_trunc('month', _today)::date;
    _prev_from := (_from - interval '1 month')::date;
    _prev_to := _from - 1;
  ELSE
    _from := _today - 29; _prev_from := _today - 59; _prev_to := _today - 30;
  END IF;
  _current := public.get_commercial_indicators(_from, _today);
  RETURN _current || jsonb_build_object(
    'previous', public.get_commercial_indicators(_prev_from, _prev_to));
END;
$function$;

COMMENT ON FUNCTION public.get_dashboard_indicators(text) IS
  'Dashboard 38.17: período nomeado resolvido no fuso da empresa e indicadores oficiais (atual + anterior comparável).';

REVOKE ALL ON FUNCTION public.get_commercial_indicators(date, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_dashboard_indicators(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_commercial_indicators(date, date)
  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_dashboard_indicators(text)
  TO authenticated, service_role;

-- security_invoker exige SELECT nas tabelas-base; a RLS de cada uma continua
-- isolando o tenant (grant sem policy não libera linha nenhuma).
GRANT SELECT ON public.companies, public.sales, public.sale_items,
  public.sale_payments, public.sale_refunds, public.sale_refund_items,
  public.omnichannel_orders, public.omnichannel_order_items,
  public.financial_entries, public.card_receivables, public.supplier_payables,
  public.cash_sessions, public.cash_movements, public.products,
  public.purchase_orders, public.purchase_order_items, public.stock_ledger,
  public.user_profiles
  TO authenticated;
