-- ============================================================================
-- FASE 37.7 — PROTEGER FUNÇÕES EXCLUSIVAS DO SERVIDOR
-- ============================================================================

-- 1. Guarda central de contexto exclusivo do servidor (service_role / backend)
CREATE OR REPLACE FUNCTION public.assert_server_only_context(p_operation text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_jwt_role text := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_trusted  text := COALESCE(current_setting('nexa.trusted_rpc', true), 'false');
  v_uid      uuid := auth.uid();
BEGIN
  IF v_uid IS NOT NULL
     OR (
       v_jwt_role <> 'service_role'
       AND session_user NOT IN ('postgres', 'supabase_admin')
       AND v_trusted <> 'true'
     ) THEN
    RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.7): A operação "%" é exclusiva do servidor (service_role).', p_operation;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.assert_server_only_context(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.assert_server_only_context(text) FROM anon;
REVOKE ALL ON FUNCTION public.assert_server_only_context(text) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.assert_server_only_context(text) TO service_role;

-- 2. Injetar assert_server_only_context() no topo do corpo das funções exclusivas do servidor
DO $$
DECLARE
  v_fn_name text;
  v_server_fns text[] := ARRAY[
    'process_verified_pix_webhook_tx',
    'create_payment_refund_tx',
    'record_sale_payments_tx',
    'generate_payment_reconciliation',
    'apply_fiscal_provider_result_tx',
    'prepare_fiscal_document_tx',
    'create_omnichannel_order_tx',
    'transition_omnichannel_order_tx',
    'release_expired_stock_reservations'
  ];
  v_def text;
  v_sig text;
  v_pos int;
  v_patched text;
BEGIN
  FOREACH v_fn_name IN ARRAY v_server_fns LOOP
    SELECT
      pg_get_functiondef(p.oid),
      format('public.%I(%s)', p.proname, pg_get_function_identity_arguments(p.oid))
    INTO v_def, v_sig
    FROM pg_proc p
    JOIN pg_namespace n ON p.pronamespace = n.oid
    WHERE n.nspname = 'public' AND p.proname = v_fn_name
    LIMIT 1;

    IF v_def IS NOT NULL THEN
      IF position('assert_server_only_context' in v_def) = 0 THEN
        v_pos := position('BEGIN' in upper(v_def));
        IF v_pos > 0 THEN
          v_patched := substring(v_def from 1 for v_pos + 4)
            || E'\n  PERFORM public.assert_server_only_context(' || quote_literal(v_fn_name) || E');\n'
            || substring(v_def from v_pos + 5);
          EXECUTE v_patched;
        END IF;
      END IF;

      EXECUTE format('ALTER FUNCTION %s SET search_path = public, pg_temp;', v_sig);
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC;', v_sig);
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon;', v_sig);
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM authenticated;', v_sig);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role;', v_sig);
    END IF;
  END LOOP;
END;
$$;

-- 3. Bloquear escrita direta de clientes em filas de webhooks e eventos financeiros/fiscais/recorrentes
DO $$
DECLARE
  v_tbl text;
  v_server_tables text[] := ARRAY[
    'payment_webhook_events',
    'fiscal_webhook_events',
    'omnichannel_webhook_events',
    'saas_billing_events',
    'subscription_webhook_events',
    'integration_outbox',
    'webhook_events'
  ];
BEGIN
  FOREACH v_tbl IN ARRAY v_server_tables LOOP
    IF to_regclass(format('public.%I', v_tbl)) IS NOT NULL THEN
      EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON TABLE public.%I FROM anon, authenticated;', v_tbl);
      EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role;', v_tbl);
    END IF;
  END LOOP;
END;
$$;
