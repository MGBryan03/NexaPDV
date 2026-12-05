-- ============================================================================
-- FASE 37.6 — AUDITORIA E HARDENING DE FUNÇÕES SECURITY DEFINER
-- ============================================================================

-- 1. Hardening de identidade, tenant, RBAC e actor_user_id em apply_stock_movement_tx
CREATE OR REPLACE FUNCTION public.apply_stock_movement_tx(
  p_company_id uuid,
  p_product_id uuid,
  p_movement_type text,
  p_quantity_delta numeric,
  p_unit_cost numeric DEFAULT NULL::numeric,
  p_reference_type text DEFAULT 'manual'::text,
  p_reference_id text DEFAULT ''::text,
  p_idempotency_key text DEFAULT NULL::text,
  p_reason text DEFAULT NULL::text,
  p_actor_user_id uuid DEFAULT NULL::uuid,
  p_update_avg_cost boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_existing_id uuid;
  v_curr_stock numeric(14,4);
  v_curr_cost numeric(14,4);
  v_new_stock numeric(14,4);
  v_new_cost numeric(14,4);
  v_effective_cost numeric(14,4);
  v_ledger_id uuid;
BEGIN
  -- Validar identidade, empresa e permissão quando invocado fora de service_role / trusted_rpc
  IF COALESCE(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     AND COALESCE(current_setting('nexa.trusted_rpc', true), 'false') <> 'true'
     AND (auth.uid() IS NOT NULL OR session_user NOT IN ('postgres', 'supabase_admin')) THEN
    IF auth.uid() IS NULL THEN
      RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.6): Autenticação obrigatória para movimentação de estoque.';
    END IF;
    IF p_company_id IS NULL OR p_company_id IS DISTINCT FROM public.current_company_id() THEN
      RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.6): Empresa não autorizada para movimentação de estoque.';
    END IF;
    IF NOT public.has_company_permission('adjust_stock') THEN
      RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.6): Permissão adjust_stock exigida.';
    END IF;
    p_actor_user_id := auth.uid();
  END IF;

  PERFORM set_config('nexa.trusted_rpc', 'true', true);

  IF p_idempotency_key IS NOT NULL THEN
    SELECT id INTO v_existing_id
    FROM public.stock_ledger
    WHERE company_id = p_company_id AND idempotency_key = p_idempotency_key;

    IF v_existing_id IS NOT NULL THEN
      RETURN jsonb_build_object('ok', true, 'idempotent_replay', true, 'ledger_id', v_existing_id);
    END IF;
  END IF;

  SELECT COALESCE(stock, 0), COALESCE(cost, 0)
  INTO v_curr_stock, v_curr_cost
  FROM public.products
  WHERE id = p_product_id AND company_id = p_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Produto % não encontrado ou pertence a outra empresa.', p_product_id;
  END IF;

  v_new_stock := ROUND(v_curr_stock + p_quantity_delta, 4);
  v_effective_cost := ROUND(COALESCE(p_unit_cost, v_curr_cost), 4);
  v_new_cost := v_curr_cost;

  IF p_update_avg_cost AND p_quantity_delta > 0 AND v_effective_cost >= 0 THEN
    IF (GREATEST(v_curr_stock, 0) + p_quantity_delta) > 0 THEN
      v_new_cost := ROUND(
        ((GREATEST(v_curr_stock, 0) * v_curr_cost) + (p_quantity_delta * v_effective_cost))
        / (GREATEST(v_curr_stock, 0) + p_quantity_delta),
        4
      );
    ELSE
      v_new_cost := v_effective_cost;
    END IF;
  END IF;

  INSERT INTO public.stock_ledger (
    company_id, product_id, movement_type, quantity_delta,
    balance_before, balance_after, unit_cost,
    reference_type, reference_id, idempotency_key, reason, actor_user_id
  ) VALUES (
    p_company_id, p_product_id, p_movement_type, ROUND(p_quantity_delta, 4),
    v_curr_stock, v_new_stock, v_effective_cost,
    p_reference_type, p_reference_id, p_idempotency_key, p_reason, p_actor_user_id
  )
  RETURNING id INTO v_ledger_id;

  PERFORM set_config('nexa.stock_ledger_authorized', 'true', true);

  UPDATE public.products
  SET stock = v_new_stock,
      cost = v_new_cost,
      updated_at = now()
  WHERE id = p_product_id AND company_id = p_company_id;

  RETURN jsonb_build_object(
    'ok', true,
    'ledger_id', v_ledger_id,
    'balance_before', v_curr_stock,
    'balance_after', v_new_stock,
    'cost', v_new_cost
  );
END;
$function$;

-- 2. Forçar search_path seguro (incluindo pg_temp) em TODAS as funções SECURITY DEFINER
DO $$
DECLARE
  v_fn record;
  v_target_path text;
BEGIN
  FOR v_fn IN
    SELECT p.oid, p.proname, pg_get_function_identity_arguments(p.oid) AS args
    FROM pg_proc p
    JOIN pg_namespace n ON p.pronamespace = n.oid
    WHERE n.nspname = 'public' AND p.prosecdef = true
  LOOP
    IF v_fn.proname IN ('sync_user_profile_auth_lifecycle', 'update_company_member') THEN
      v_target_path := 'public, auth, pg_temp';
    ELSE
      v_target_path := 'public, pg_temp';
    END IF;

    EXECUTE format(
      'ALTER FUNCTION public.%I(%s) SET search_path = %s;',
      v_fn.proname,
      v_fn.args,
      v_target_path
    );
  END LOOP;
END;
$$;

-- 3. Aplicar Princípio do Menor Privilégio (REVOKE PUBLIC/anon e isolamento de funções *_tx/trigger)
DO $$
DECLARE
  v_fn record;
  v_sig text;
  v_backend_only text[] := ARRAY[
    'apply_fiscal_provider_result_tx',
    'create_omnichannel_order_tx',
    'transition_omnichannel_order_tx',
    'process_verified_pix_webhook_tx',
    'prepare_fiscal_document_tx',
    'release_expired_stock_reservations',
    'create_payment_refund_tx',
    'record_sale_payments_tx',
    'generate_payment_reconciliation',
    'audit_tenant_duplicates',
    'provision_default_company_roles',
    'seed_default_company_roles',
    'assert_same_tenant_fk'
  ];
BEGIN
  FOR v_fn IN
    SELECT
      p.oid,
      p.proname,
      pg_get_function_identity_arguments(p.oid) AS args,
      t.typname AS return_type
    FROM pg_proc p
    JOIN pg_namespace n ON p.pronamespace = n.oid
    JOIN pg_type t ON p.prorettype = t.oid
    WHERE n.nspname = 'public' AND p.prosecdef = true
  LOOP
    v_sig := format('public.%I(%s)', v_fn.proname, v_fn.args);

    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC;', v_sig);
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon;', v_sig);

    IF v_fn.return_type = 'trigger' OR v_fn.proname = ANY(v_backend_only) THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM authenticated;', v_sig);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role;', v_sig);
    ELSE
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated;', v_sig);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role;', v_sig);
    END IF;
  END LOOP;
END;
$$;
