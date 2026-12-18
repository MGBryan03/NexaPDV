-- Auditoria Revisao 11 §5.4 (18/12/2026): alinhar backend a matriz
-- documentada (src/lib/access-matrix.ts): Dashboard/Relatorios sao de
-- proprietario, gerente e financeiro (can_view_costs/can_view_profits/
-- can_configure_company = qa71_can_view_cost). A migration 71 deixava
-- Caixa Pro+ consultar indicadores gerenciais com custo/lucro
-- mascarados (can_sell/close_cash no gate); a tela ja bloqueava.
-- Correcao cirurgica, sem tocar checkout/caixa/vendas:
--   1. get_commercial_indicators (e, por ela, get_dashboard_indicators)
--      exige qa71_can_view_cost alem do plano relatorios (Pro+).
--   2. qa71_reports_access (views vw_inventory_valuation e
--      vw_commercial_sale_facts) idem.
--   3. vw_commercial_sale_facts tambem alimenta o CRM (Business+,
--      listCustomersWithStats): quem atende no CRM (can_sell/custos/
--      configurar, mesma regra da tela de clientes) continua lendo os
--      fatos SEM custo (mascara qa71_can_view_cost permanece); Caixa
--      Pro (sem CRM no plano) passa a ver zero linhas.
-- Essencial ja era bloqueado pelo plano e continua. Superadmin e
-- proprietario seguem totais via qa71_can_view_cost.

CREATE OR REPLACE FUNCTION public.qa71_reports_access(_company_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT _company_id IS NOT NULL
     AND _company_id = public.current_company_id()
     AND public.company_feature_enabled_mode(_company_id, 'relatorios', 'read')
     AND public.qa71_can_view_cost();
$$;
REVOKE ALL ON FUNCTION public.qa71_reports_access(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.qa71_reports_access(uuid)
  TO authenticated, service_role;

-- Acesso aos fatos de venda p/ CRM (Business+): atendimento
-- (can_sell), custos/lucros ou configurar -- espelho da tela clientes.
CREATE OR REPLACE FUNCTION public.qa71_crm_facts_access(_company_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT _company_id IS NOT NULL
     AND _company_id = public.current_company_id()
     AND public.company_feature_enabled_mode(_company_id, 'crm', 'read')
     AND (public.qa71_actor_flag('can_sell')
          OR public.qa71_can_view_cost());
$$;
REVOKE ALL ON FUNCTION public.qa71_crm_facts_access(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.qa71_crm_facts_access(uuid)
  TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_commercial_indicators(_from date, _to date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _comp uuid := public.auth_company_id();
BEGIN
  IF auth.uid() IS NULL OR _comp IS NULL THEN
    RAISE EXCEPTION 'Empresa não identificada.';
  END IF;
  IF NOT public.company_feature_enabled_mode(_comp, 'relatorios', 'read') THEN
    RAISE EXCEPTION 'Relatórios/dashboard não incluídos no plano contratado (Pro+).'
      USING ERRCODE = '42501';
  END IF;
  IF NOT public.qa71_can_view_cost() THEN
    RAISE EXCEPTION 'Sem permissão para relatórios comerciais.'
      USING ERRCODE = '42501';
  END IF;
  RETURN public.commercial_indicators_json(
    _comp, _from, _to, public.qa71_can_view_cost());
END;
$function$;
REVOKE ALL ON FUNCTION public.get_commercial_indicators(date, date)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_commercial_indicators(date, date)
  TO authenticated, service_role;

-- Fatos de venda: relatorios gerenciais (Pro+, cargo gerencial) OU
-- CRM (Business+, atendimento). Custo continua mascarado sem
-- qa71_can_view_cost (Caixa no CRM nao ve CMV).
CREATE OR REPLACE VIEW public.vw_commercial_sale_facts AS
SELECT
  f.company_id, f.channel, f.sale_id, f.order_id, f.reference_number,
  f.occurred_at, f.competence_date, f.customer_name, f.customer_phone,
  f.operator_id, f.status, f.is_cancelled, f.counts_in_sales_count,
  f.gross_amount, f.discount_amount, f.total_amount, f.refunds_amount,
  f.net_amount,
  CASE WHEN (SELECT public.qa71_can_view_cost()) THEN f.cmv_known_cost END
    AS cmv_known_cost,
  CASE WHEN (SELECT public.qa71_can_view_cost()) THEN f.cmv_estimated_amount END
    AS cmv_estimated_amount,
  f.has_estimated_cost, f.primary_payment_method
FROM public.vw_commercial_sale_facts_qa71_raw f
WHERE f.company_id = public.current_company_id()
  AND ((SELECT public.qa71_reports_access(public.current_company_id()))
       OR (SELECT public.qa71_crm_facts_access(public.current_company_id())));
REVOKE ALL ON public.vw_commercial_sale_facts FROM PUBLIC, anon;
GRANT SELECT ON public.vw_commercial_sale_facts TO authenticated, service_role;
