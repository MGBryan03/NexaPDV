-- ============================================================================
-- FASE 38.12 (correção) — schedule_outbox_processor no banco real
-- ============================================================================
-- A versão da unidade 38.12 montava as listas de retorno com
-- `v_scheduled := v_scheduled || 'literal'` (idem v_missing). No banco
-- real, com pg_cron presente, a chamada quebrava com
-- "malformed array literal" e desfazia o agendamento. Os appends agora
-- usam array_append(), sem ambiguidade de resolução do operador.
--
-- Comportamento preservado: agenda a liberação de reservas expiradas e,
-- havendo pg_net + segredos do Vault, o processador da Outbox, sempre
-- removendo o job homônimo antes de recriar (idempotente, sem duplicar).
-- A troca acontece dentro da transação da chamada: o cron nunca enxerga
-- uma janela sem agendamento.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.schedule_outbox_processor()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_has_cron boolean := to_regclass('cron.job') IS NOT NULL;
  v_has_net boolean := EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'net' AND p.proname = 'http_post'
  );
  v_has_vault boolean := to_regclass('vault.decrypted_secrets') IS NOT NULL;
  v_has_url_secret boolean := false;
  v_has_token_secret boolean := false;
  v_scheduled text[] := ARRAY[]::text[];
  v_missing text[] := ARRAY[]::text[];
BEGIN
  PERFORM public.assert_server_only_context('schedule_outbox_processor');

  IF NOT v_has_cron THEN
    RETURN jsonb_build_object(
      'ok', false, 'scheduled', v_scheduled,
      'missing', ARRAY['extensão pg_cron não habilitada']
    );
  END IF;

  -- Liberação de reservas expiradas: SQL puro, sem credencial.
  EXECUTE 'SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = $1'
    USING 'nexapdv-release-expired-reservations';
  EXECUTE 'SELECT cron.schedule($1, $2, $3)'
    USING 'nexapdv-release-expired-reservations', '* * * * *',
          'SELECT public.release_expired_stock_reservations();';
  v_scheduled := array_append(v_scheduled, 'nexapdv-release-expired-reservations');

  IF v_has_vault THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = $1)'
      INTO v_has_url_secret USING 'nexapdv_outbox_processor_url';
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = $1)'
      INTO v_has_token_secret USING 'nexapdv_outbox_processor_token';
  END IF;

  IF NOT v_has_net THEN
    v_missing := array_append(v_missing, 'extensão pg_net não habilitada');
  END IF;
  IF NOT v_has_vault THEN
    v_missing := array_append(v_missing, 'Vault (vault.decrypted_secrets) indisponível');
  ELSE
    IF NOT v_has_url_secret THEN
      v_missing := array_append(v_missing, 'segredo do Vault nexapdv_outbox_processor_url ausente');
    END IF;
    IF NOT v_has_token_secret THEN
      v_missing := array_append(v_missing, 'segredo do Vault nexapdv_outbox_processor_token ausente');
    END IF;
  END IF;

  IF v_has_net AND v_has_url_secret AND v_has_token_secret THEN
    EXECUTE 'SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = $1'
      USING 'nexapdv-outbox-processor';
    EXECUTE 'SELECT cron.schedule($1, $2, $3)'
      USING 'nexapdv-outbox-processor', '* * * * *',
        $job$
        SELECT net.http_post(
          url := (SELECT decrypted_secret FROM vault.decrypted_secrets
                  WHERE name = 'nexapdv_outbox_processor_url'),
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-outbox-processor-token',
            (SELECT decrypted_secret FROM vault.decrypted_secrets
             WHERE name = 'nexapdv_outbox_processor_token')
          ),
          body := '{"source":"pg_cron"}'::jsonb
        );
        $job$;
    v_scheduled := array_append(v_scheduled, 'nexapdv-outbox-processor');
  END IF;

  RETURN jsonb_build_object(
    'ok', cardinality(v_missing) = 0,
    'scheduled', v_scheduled,
    'missing', v_missing
  );
END;
$$;

REVOKE ALL ON FUNCTION public.schedule_outbox_processor() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.schedule_outbox_processor() TO service_role;
