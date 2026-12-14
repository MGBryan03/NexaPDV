-- ============================================================================
-- FASE 38.8 — OUTBOX AUTOMÁTICA (38.12)
-- ----------------------------------------------------------------------------
-- Diagnóstico corrigido (auditoria Fase 38, seção 38.12): a fila
-- integration_outbox_events existia e os eventos já nascem na mesma transação
-- da operação (unidades 1-5: sale.created/cancelled/returned/refunded,
-- order.*, product.* incl. channel_disabled, stock/price.updated), mas:
--   * não havia processador automático versionado (sem pg_cron/pg_net/worker;
--     só POST /v1/outbox/dispatch manual, por empresa da API key);
--   * sem claim/lock: dois dispatches simultâneos entregavam o mesmo evento;
--   * sem resultado por destinatário: se um endpoint falhava, o retry
--     reenviava para TODOS, inclusive quem já tinha confirmado;
--   * evento sem destinatário era marcado 'delivered' e perdido para sempre;
--   * webhook_endpoints.secret era legível pelo frontend (select "*").
--
-- O que esta unidade entrega:
--   1. integration_outbox_deliveries: estado POR DESTINATÁRIO (único por
--      evento+endpoint), com claim atômico (FOR UPDATE SKIP LOCKED + lease
--      com expiração), retry com backoff exponencial e limite, falha
--      permanente visível (dead_letter) e ordenação por agregado: um evento
--      só é reivindicado para um endpoint quando todos os eventos anteriores
--      do mesmo agregado já estão terminais para esse endpoint
--      (delivered/cancelled/dead_letter não bloqueiam; pending/processing/
--      failed bloqueiam — dead_letter não trava a fila para sempre, mas fica
--      visível para reprocessamento manual).
--   2. Evento sem destinatário vira 'no_subscriber' (explícito e
--      monitorável), NUNCA 'delivered'. É reavaliado a cada ciclo enquanto
--      tiver até 7 dias; depois disso permanece 'no_subscriber' visível na
--      saúde da fila e pode ser reprocessado manualmente (reprocessamento
--      força a reavaliação sem limite de idade). Nada é descartado em
--      silêncio; retenção/limpeza de eventos antigos é decisão pendente.
--   3. Idempotência de entrega: o id do evento vai no envelope e nos headers
--      (X-Nexa-Event-Id / Idempotency-Key); retry do mesmo evento mantém o
--      mesmo id para o receptor deduplicar. Quem já confirmou (delivered)
--      nunca recebe de novo por falha de outro destinatário.
--   4. Segredo do endpoint fora do frontend: privilégio de coluna revogado
--      para authenticated/anon (SELECT/INSERT/UPDATE sem a coluna secret);
--      criação pela RPC create_webhook_endpoint (segredo gerado no servidor,
--      exibido uma única vez). O processador (service_role) lê o segredo só
--      no servidor, via claim_outbox_deliveries (server-only).
--   5. Monitoramento: outbox_queue_health + outbox_recent_events (admin da
--      empresa) e reprocess_outbox_event (manual autorizado; nunca reenvia
--      a quem já confirmou).
--   6. Agendamento versionado CONDICIONAL (schedule_outbox_processor): se
--      pg_cron estiver habilitado, agenda a liberação de reservas expiradas
--      (SQL puro, sem credencial); se pg_net + segredos do Vault existirem,
--      agenda também a chamada à edge function nexapdv-outbox-processor.
--      Sem as extensões/segredos, nada é fingido: a função devolve o que
--      falta. Ativação: docs/OUTBOX-WEBHOOKS-FASE38.md (infra do Miguel).
--
-- Backoff: 30s, 60s, 120s, 240s... teto 3600s (outbox_backoff_seconds,
-- espelhado em src/lib/outbox-rules.ts). Falha permanente imediata
-- (dead_letter sem gastar retries): HTTP 410 e erros SSRF_BLOCKED_TARGET /
-- PAYLOAD_TOO_LARGE. Demais falhas (5xx, 408, 429, rede, timeout) retry até
-- max_attempts da entrega (padrão 5).
-- ============================================================================

-- 1. Colunas novas no evento -------------------------------------------------
ALTER TABLE public.integration_outbox_events
  ADD COLUMN IF NOT EXISTS event_sequence bigint GENERATED ALWAYS AS IDENTITY,
  ADD COLUMN IF NOT EXISTS no_subscriber_since timestamptz,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS uq_outbox_event_sequence
  ON public.integration_outbox_events (event_sequence);
CREATE INDEX IF NOT EXISTS idx_outbox_events_company_status_seq
  ON public.integration_outbox_events (company_id, status, event_sequence);
CREATE INDEX IF NOT EXISTS idx_outbox_events_aggregate_seq
  ON public.integration_outbox_events (company_id, aggregate_type, aggregate_id, event_sequence);

-- NOT VALID: não falha a migration se houver status legado fora da lista,
-- mas toda escrita nova é validada.
ALTER TABLE public.integration_outbox_events
  DROP CONSTRAINT IF EXISTS integration_outbox_events_status_check;
ALTER TABLE public.integration_outbox_events
  ADD CONSTRAINT integration_outbox_events_status_check
  CHECK (status IN ('pending', 'processing', 'delivered', 'failed', 'dead_letter', 'no_subscriber'))
  NOT VALID;

-- 2. Entrega por destinatário -------------------------------------------------
CREATE TABLE IF NOT EXISTS public.integration_outbox_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  outbox_event_id uuid NOT NULL REFERENCES public.integration_outbox_events(id) ON DELETE CASCADE,
  endpoint_id uuid NOT NULL REFERENCES public.webhook_endpoints(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'delivered', 'failed', 'dead_letter', 'cancelled')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts integer NOT NULL DEFAULT 5 CHECK (max_attempts BETWEEN 1 AND 20),
  next_retry_at timestamptz NOT NULL DEFAULT now(),
  locked_by text,
  locked_at timestamptz,
  lock_expires_at timestamptz,
  last_error text,
  last_error_code text,
  last_response_status integer,
  delivered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (outbox_event_id, endpoint_id)
);

CREATE INDEX IF NOT EXISTS idx_outbox_deliveries_claim
  ON public.integration_outbox_deliveries (status, next_retry_at)
  WHERE status IN ('pending', 'failed');
CREATE INDEX IF NOT EXISTS idx_outbox_deliveries_event
  ON public.integration_outbox_deliveries (outbox_event_id);
CREATE INDEX IF NOT EXISTS idx_outbox_deliveries_company_status
  ON public.integration_outbox_deliveries (company_id, status);
CREATE INDEX IF NOT EXISTS idx_outbox_deliveries_lease
  ON public.integration_outbox_deliveries (lock_expires_at)
  WHERE status = 'processing';

-- Sem leitura direta pelo frontend (mesma postura da unidade 5 para a fila):
-- monitoramento só pelas RPCs com permissão validada.
ALTER TABLE public.integration_outbox_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.integration_outbox_deliveries FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.integration_outbox_deliveries TO service_role;

-- 3. Histórico de tentativas ligado ao evento/entrega -------------------------
ALTER TABLE public.webhook_deliveries
  ADD COLUMN IF NOT EXISTS outbox_event_id uuid REFERENCES public.integration_outbox_events(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS outbox_delivery_id uuid REFERENCES public.integration_outbox_deliveries(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS attempt_number integer,
  ADD COLUMN IF NOT EXISTS idempotency_key text;

CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_outbox_event
  ON public.webhook_deliveries (outbox_event_id, created_at);

-- Histórico não é gravável pelo frontend (antes: insert/update de admin
-- permitia forjar resultado de entrega). Só o processador (service_role).
DROP POLICY IF EXISTS "webhook_deliveries_insert" ON public.webhook_deliveries;
DROP POLICY IF EXISTS "webhook_deliveries_update" ON public.webhook_deliveries;
DROP POLICY IF EXISTS "webhook_deliveries_delete" ON public.webhook_deliveries;

-- 4. Endpoint: updated_at + segredo fora do frontend --------------------------
ALTER TABLE public.webhook_endpoints
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE OR REPLACE FUNCTION public.touch_webhook_endpoint_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_touch_webhook_endpoint ON public.webhook_endpoints;
CREATE TRIGGER trg_touch_webhook_endpoint
  BEFORE UPDATE ON public.webhook_endpoints
  FOR EACH ROW EXECUTE FUNCTION public.touch_webhook_endpoint_updated_at();

-- Privilégio de coluna: authenticated não lê, não grava e não altera `secret`.
-- (Revogar o privilégio de tabela antes: privilégio de tabela cobre todas as
-- colunas e anularia o recorte.) Criação só pela RPC abaixo; leitura do
-- segredo só pelo processador via service_role.
REVOKE ALL ON public.webhook_endpoints FROM PUBLIC, anon;
REVOKE SELECT, INSERT, UPDATE ON public.webhook_endpoints FROM authenticated;
GRANT SELECT (
  id, company_id, name, url, events, active, failure_count, last_triggered_at,
  created_at, updated_at, api_key_id, allowed_scopes, timeout_ms, max_payload_bytes
) ON public.webhook_endpoints TO authenticated;
GRANT UPDATE (
  name, url, events, active, timeout_ms, max_payload_bytes, updated_at
) ON public.webhook_endpoints TO authenticated;
GRANT DELETE ON public.webhook_endpoints TO authenticated;
GRANT ALL ON public.webhook_endpoints TO service_role;

-- 5. Regras puras (espelhadas em src/lib/outbox-rules.ts) ---------------------
CREATE OR REPLACE FUNCTION public.outbox_backoff_seconds(p_attempts integer)
RETURNS integer
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT LEAST(3600, 30 * POWER(2, GREATEST(1, COALESCE(p_attempts, 1)) - 1))::integer;
$$;

CREATE OR REPLACE FUNCTION public.outbox_is_permanent_failure(
  p_response_status integer,
  p_error_code text
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT COALESCE(p_response_status, 0) = 410
      OR COALESCE(p_error_code, '') IN ('SSRF_BLOCKED_TARGET', 'PAYLOAD_TOO_LARGE');
$$;

-- Assinatura do endpoint: allowed_scopes (quando preenchido, caminho da API)
-- tem precedência sobre events (caminho da tela); '*' e 'webhooks:manage'
-- recebem tudo — semântica preservada do dispatch anterior, agora única.
CREATE OR REPLACE FUNCTION public.outbox_endpoint_subscribes(
  p_events text[],
  p_allowed_scopes text[],
  p_event_type text
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT (
    CASE
      WHEN p_allowed_scopes IS NOT NULL AND cardinality(p_allowed_scopes) > 0
        THEN p_allowed_scopes
      ELSE COALESCE(p_events, '{}'::text[])
    END
  ) && ARRAY['*', 'webhooks:manage', p_event_type];
$$;

REVOKE ALL ON FUNCTION public.outbox_backoff_seconds(integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.outbox_is_permanent_failure(integer, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.outbox_endpoint_subscribes(text[], text[], text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.outbox_backoff_seconds(integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.outbox_is_permanent_failure(integer, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.outbox_endpoint_subscribes(text[], text[], text) TO authenticated, service_role;

-- 6. Estado do evento derivado das entregas -----------------------------------
CREATE OR REPLACE FUNCTION public.recompute_outbox_event_status(p_event_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_status text;
  v_total integer;
  v_max_attempts integer;
  v_last_error text;
  v_next_retry timestamptz;
BEGIN
  SELECT
    count(*),
    COALESCE(max(attempts), 0),
    (array_agg(last_error ORDER BY updated_at DESC) FILTER (WHERE last_error IS NOT NULL))[1],
    min(next_retry_at) FILTER (WHERE status IN ('pending', 'failed')),
    CASE
      WHEN count(*) = 0 THEN 'no_subscriber'
      WHEN bool_or(status = 'processing') THEN 'processing'
      WHEN bool_or(status = 'pending') THEN 'pending'
      WHEN bool_or(status = 'failed') THEN 'failed'
      WHEN bool_or(status = 'dead_letter') THEN 'dead_letter'
      ELSE 'delivered'
    END
  INTO v_total, v_max_attempts, v_last_error, v_next_retry, v_status
  FROM public.integration_outbox_deliveries
  WHERE outbox_event_id = p_event_id;

  UPDATE public.integration_outbox_events e
  SET status = v_status,
      attempts = GREATEST(e.attempts, v_max_attempts),
      last_error = CASE WHEN v_status = 'delivered' THEN NULL ELSE COALESCE(v_last_error, e.last_error) END,
      next_retry_at = COALESCE(v_next_retry, e.next_retry_at),
      delivered_at = CASE
        WHEN v_status = 'delivered' THEN COALESCE(e.delivered_at, now())
        ELSE NULL
      END,
      no_subscriber_since = CASE
        WHEN v_status = 'no_subscriber' THEN COALESCE(e.no_subscriber_since, now())
        ELSE NULL
      END,
      updated_at = now()
  WHERE e.id = p_event_id;

  RETURN v_status;
END;
$$;

REVOKE ALL ON FUNCTION public.recompute_outbox_event_status(uuid) FROM PUBLIC, anon, authenticated;

-- 7. Materialização das entregas por destinatário -----------------------------
-- Cria a linha de entrega para cada endpoint ativo assinante, cancela
-- pendentes de endpoint desativado/desassinado, reativa canceladas de
-- endpoint que voltou, e marca 'no_subscriber' quem não tem destinatário.
-- p_event_id força um evento específico (reprocessamento, sem limite de
-- idade); sem ele, processa lote dos mais antigos ainda não terminais,
-- reavaliando 'no_subscriber' só dentro de 7 dias da criação do evento.
CREATE OR REPLACE FUNCTION public.materialize_outbox_deliveries_impl(
  p_limit integer DEFAULT 200,
  p_event_id uuid DEFAULT NULL,
  p_company_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_event_ids uuid[];
  v_created integer := 0;
  v_cancelled integer := 0;
  v_reactivated integer := 0;
  v_no_subscriber integer := 0;
  v_id uuid;
BEGIN
  SELECT array_agg(id) INTO v_event_ids
  FROM (
    SELECT e.id
    FROM public.integration_outbox_events e
    WHERE (p_event_id IS NULL OR e.id = p_event_id)
      AND (p_company_id IS NULL OR e.company_id = p_company_id)
      AND (
        e.status IN ('pending', 'failed', 'processing')
        OR (e.status = 'no_subscriber' AND (p_event_id IS NOT NULL OR e.created_at > now() - interval '7 days'))
      )
    -- Eventos ainda sem nenhuma entrega primeiro: backlog antigo aguardando
    -- retry não pode impedir a materialização dos eventos novos.
    ORDER BY EXISTS (
               SELECT 1 FROM public.integration_outbox_deliveries d
               WHERE d.outbox_event_id = e.id
             ),
             e.event_sequence
    LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 200), 1000))
    FOR UPDATE SKIP LOCKED
  ) picked;

  IF v_event_ids IS NULL THEN
    RETURN jsonb_build_object('events', 0, 'deliveries_created', 0,
      'deliveries_cancelled', 0, 'deliveries_reactivated', 0, 'no_subscriber', 0);
  END IF;

  -- Novas entregas para assinantes ativos.
  WITH inserted AS (
    INSERT INTO public.integration_outbox_deliveries
      (company_id, outbox_event_id, endpoint_id, max_attempts)
    SELECT e.company_id, e.id, ep.id, GREATEST(1, LEAST(e.max_attempts, 20))
    FROM public.integration_outbox_events e
    JOIN public.webhook_endpoints ep
      ON ep.company_id = e.company_id
     AND ep.active
     AND public.outbox_endpoint_subscribes(ep.events, ep.allowed_scopes, e.event_type)
    WHERE e.id = ANY (v_event_ids)
    ON CONFLICT (outbox_event_id, endpoint_id) DO NOTHING
    RETURNING id
  )
  SELECT count(*) INTO v_created FROM inserted;

  -- Endpoint desativado ou desassinado: pendente/failed vira cancelled
  -- (não entrega para quem saiu; delivered/dead_letter são histórico).
  WITH cancelled AS (
    UPDATE public.integration_outbox_deliveries d
    SET status = 'cancelled', locked_by = NULL, locked_at = NULL,
        lock_expires_at = NULL, updated_at = now()
    FROM public.integration_outbox_events e, public.webhook_endpoints ep
    WHERE d.outbox_event_id = e.id
      AND d.endpoint_id = ep.id
      AND d.outbox_event_id = ANY (v_event_ids)
      AND d.status IN ('pending', 'failed')
      AND NOT (ep.active AND public.outbox_endpoint_subscribes(ep.events, ep.allowed_scopes, e.event_type))
    RETURNING d.id
  )
  SELECT count(*) INTO v_cancelled FROM cancelled;

  -- Endpoint voltou a assinar: entrega cancelada volta a pendente.
  WITH reactivated AS (
    UPDATE public.integration_outbox_deliveries d
    SET status = 'pending', next_retry_at = now(), updated_at = now()
    FROM public.integration_outbox_events e, public.webhook_endpoints ep
    WHERE d.outbox_event_id = e.id
      AND d.endpoint_id = ep.id
      AND d.outbox_event_id = ANY (v_event_ids)
      AND d.status = 'cancelled'
      AND ep.active
      AND public.outbox_endpoint_subscribes(ep.events, ep.allowed_scopes, e.event_type)
    RETURNING d.id
  )
  SELECT count(*) INTO v_reactivated FROM reactivated;

  FOREACH v_id IN ARRAY v_event_ids LOOP
    IF public.recompute_outbox_event_status(v_id) = 'no_subscriber' THEN
      v_no_subscriber := v_no_subscriber + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'events', cardinality(v_event_ids),
    'deliveries_created', v_created,
    'deliveries_cancelled', v_cancelled,
    'deliveries_reactivated', v_reactivated,
    'no_subscriber', v_no_subscriber
  );
END;
$$;

REVOKE ALL ON FUNCTION public.materialize_outbox_deliveries_impl(integer, uuid, uuid)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.materialize_outbox_deliveries(p_limit integer DEFAULT 200)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM public.assert_server_only_context('materialize_outbox_deliveries');
  RETURN public.materialize_outbox_deliveries_impl(p_limit, NULL, NULL);
END;
$$;

REVOKE ALL ON FUNCTION public.materialize_outbox_deliveries(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.materialize_outbox_deliveries(integer) TO service_role;

-- 8. Claim atômico com lease ---------------------------------------------------
-- Dois workers nunca reivindicam a mesma entrega: FOR UPDATE SKIP LOCKED +
-- transição para 'processing' com dono e expiração. Lease vencido (worker
-- morreu) volta para a fila; se as tentativas já esgotaram, dead_letter.
-- O segredo do endpoint só sai daqui para o chamador server-only.
CREATE OR REPLACE FUNCTION public.claim_outbox_deliveries(
  p_worker_id text,
  p_limit integer DEFAULT 25,
  p_lease_seconds integer DEFAULT 120,
  p_company_id uuid DEFAULT NULL
)
RETURNS TABLE (
  delivery_id uuid,
  outbox_event_id uuid,
  company_id uuid,
  endpoint_id uuid,
  event_type text,
  aggregate_type text,
  aggregate_id uuid,
  event_sequence bigint,
  payload jsonb,
  event_created_at timestamptz,
  attempt_number integer,
  endpoint_url text,
  endpoint_secret text,
  endpoint_timeout_ms integer,
  endpoint_max_payload_bytes integer,
  endpoint_allowed_scopes text[],
  endpoint_events text[]
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_worker text := NULLIF(trim(COALESCE(p_worker_id, '')), '');
  v_limit integer := GREATEST(1, LEAST(COALESCE(p_limit, 25), 100));
  v_lease integer := GREATEST(15, LEAST(COALESCE(p_lease_seconds, 120), 900));
  v_expired_event uuid;
BEGIN
  PERFORM public.assert_server_only_context('claim_outbox_deliveries');
  IF v_worker IS NULL THEN
    RAISE EXCEPTION 'OUTBOX_WORKER_REQUIRED: informe p_worker_id para reivindicar entregas.';
  END IF;

  -- Materializa destinatários dos eventos aguardando (inclui no_subscriber
  -- recente: endpoint cadastrado depois passa a receber o que ainda vale).
  PERFORM public.materialize_outbox_deliveries_impl(200, NULL, p_company_id);

  -- Recupera leases vencidos.
  FOR v_expired_event IN
    UPDATE public.integration_outbox_deliveries d
    SET status = CASE WHEN d.attempts >= d.max_attempts THEN 'dead_letter' ELSE 'pending' END,
        next_retry_at = CASE WHEN d.attempts >= d.max_attempts THEN d.next_retry_at ELSE now() END,
        last_error = COALESCE(d.last_error, 'Lease do worker expirou sem confirmação de entrega.'),
        last_error_code = COALESCE(d.last_error_code, 'LEASE_EXPIRED'),
        locked_by = NULL, locked_at = NULL, lock_expires_at = NULL,
        updated_at = now()
    WHERE d.status = 'processing'
      AND d.lock_expires_at < now()
      AND (p_company_id IS NULL OR d.company_id = p_company_id)
    RETURNING d.outbox_event_id
  LOOP
    PERFORM public.recompute_outbox_event_status(v_expired_event);
  END LOOP;

  RETURN QUERY
  WITH candidates AS (
    SELECT d.id
    FROM public.integration_outbox_deliveries d
    JOIN public.integration_outbox_events e ON e.id = d.outbox_event_id
    JOIN public.webhook_endpoints ep ON ep.id = d.endpoint_id AND ep.active
      AND public.outbox_endpoint_subscribes(ep.events, ep.allowed_scopes, e.event_type)
    WHERE d.status IN ('pending', 'failed')
      AND d.next_retry_at <= now()
      AND (p_company_id IS NULL OR d.company_id = p_company_id)
      -- Ordenação por agregado para este destinatário: nenhum evento
      -- anterior do mesmo agregado pode estar aguardando entrega a ele.
      AND NOT EXISTS (
        SELECT 1
        FROM public.integration_outbox_deliveries d2
        JOIN public.integration_outbox_events e2 ON e2.id = d2.outbox_event_id
        WHERE d2.endpoint_id = d.endpoint_id
          AND e2.company_id = e.company_id
          AND e2.aggregate_type = e.aggregate_type
          AND e2.aggregate_id = e.aggregate_id
          AND e2.event_sequence < e.event_sequence
          AND d2.status IN ('pending', 'processing', 'failed')
      )
    ORDER BY e.event_sequence
    LIMIT v_limit
    FOR UPDATE OF d SKIP LOCKED
  ),
  claimed AS (
    UPDATE public.integration_outbox_deliveries d
    SET status = 'processing',
        attempts = d.attempts + 1,
        locked_by = v_worker,
        locked_at = now(),
        lock_expires_at = now() + make_interval(secs => v_lease),
        updated_at = now()
    FROM candidates c
    WHERE d.id = c.id
    RETURNING d.*
  )
  SELECT
    cl.id, cl.outbox_event_id, cl.company_id, cl.endpoint_id,
    e.event_type, e.aggregate_type, e.aggregate_id, e.event_sequence,
    e.payload, e.created_at, cl.attempts,
    ep.url, ep.secret, ep.timeout_ms, ep.max_payload_bytes,
    ep.allowed_scopes, ep.events
  FROM claimed cl
  JOIN public.integration_outbox_events e ON e.id = cl.outbox_event_id
  JOIN public.webhook_endpoints ep ON ep.id = cl.endpoint_id
  ORDER BY e.event_sequence;

  -- Eventos reivindicados passam a 'processing' (visível no monitoramento).
  UPDATE public.integration_outbox_events e
  SET status = 'processing', updated_at = now()
  WHERE e.id IN (
    SELECT d.outbox_event_id
    FROM public.integration_outbox_deliveries d
    WHERE d.status = 'processing' AND d.locked_by = v_worker
  )
  AND e.status <> 'processing';
END;
$$;

REVOKE ALL ON FUNCTION public.claim_outbox_deliveries(text, integer, integer, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_outbox_deliveries(text, integer, integer, uuid)
  TO service_role;

-- 9. Resultado por destinatário ------------------------------------------------
-- Só o dono do claim conclui a entrega; worker atrasado (lease perdido)
-- recebe CLAIM_LOST e não sobrescreve o resultado de quem assumiu depois.
CREATE OR REPLACE FUNCTION public.complete_outbox_delivery(
  p_delivery_id uuid,
  p_worker_id text,
  p_success boolean,
  p_response_status integer DEFAULT NULL,
  p_error_code text DEFAULT NULL,
  p_response_snippet text DEFAULT NULL,
  p_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_delivery public.integration_outbox_deliveries%ROWTYPE;
  v_event public.integration_outbox_events%ROWTYPE;
  v_new_status text;
  v_next_retry timestamptz;
BEGIN
  PERFORM public.assert_server_only_context('complete_outbox_delivery');

  SELECT * INTO v_delivery
  FROM public.integration_outbox_deliveries
  WHERE id = p_delivery_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'DELIVERY_NOT_FOUND');
  END IF;

  IF v_delivery.status <> 'processing' OR v_delivery.locked_by IS DISTINCT FROM p_worker_id THEN
    RETURN jsonb_build_object('ok', false, 'code', 'CLAIM_LOST',
      'status', v_delivery.status);
  END IF;

  SELECT * INTO v_event
  FROM public.integration_outbox_events
  WHERE id = v_delivery.outbox_event_id;

  IF p_success THEN
    v_new_status := 'delivered';
    v_next_retry := v_delivery.next_retry_at;
  ELSIF public.outbox_is_permanent_failure(p_response_status, p_error_code)
     OR v_delivery.attempts >= v_delivery.max_attempts THEN
    v_new_status := 'dead_letter';
    v_next_retry := v_delivery.next_retry_at;
  ELSE
    v_new_status := 'failed';
    v_next_retry := now() + make_interval(secs => public.outbox_backoff_seconds(v_delivery.attempts));
  END IF;

  UPDATE public.integration_outbox_deliveries
  SET status = v_new_status,
      next_retry_at = v_next_retry,
      locked_by = NULL, locked_at = NULL, lock_expires_at = NULL,
      last_error = CASE WHEN p_success THEN NULL
        ELSE left(COALESCE(NULLIF(p_response_snippet, ''), p_error_code, 'Falha na entrega HTTP.'), 500) END,
      last_error_code = CASE WHEN p_success THEN NULL ELSE p_error_code END,
      last_response_status = p_response_status,
      delivered_at = CASE WHEN p_success THEN now() ELSE delivered_at END,
      updated_at = now()
  WHERE id = p_delivery_id;

  INSERT INTO public.webhook_deliveries (
    company_id, endpoint_id, event_type, payload, response_status,
    response_body, success, response_snippet, error_code,
    outbox_event_id, outbox_delivery_id, attempt_number, idempotency_key
  ) VALUES (
    v_delivery.company_id, v_delivery.endpoint_id, v_event.event_type,
    COALESCE(p_payload, '{}'::jsonb), p_response_status,
    left(COALESCE(p_response_snippet, ''), 500), p_success,
    left(COALESCE(p_response_snippet, ''), 500),
    CASE WHEN p_success THEN NULL ELSE p_error_code END,
    v_delivery.outbox_event_id, v_delivery.id, v_delivery.attempts,
    v_delivery.outbox_event_id::text
  );

  UPDATE public.webhook_endpoints
  SET last_triggered_at = now(),
      failure_count = CASE WHEN p_success THEN 0 ELSE failure_count + 1 END
  WHERE id = v_delivery.endpoint_id;

  RETURN jsonb_build_object(
    'ok', true,
    'delivery_id', v_delivery.id,
    'delivery_status', v_new_status,
    'attempts', v_delivery.attempts,
    'next_retry_at', v_next_retry,
    'event_status', public.recompute_outbox_event_status(v_delivery.outbox_event_id)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.complete_outbox_delivery(uuid, text, boolean, integer, text, text, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_outbox_delivery(uuid, text, boolean, integer, text, text, jsonb)
  TO service_role;

-- 10. Criação de endpoint com segredo gerado no servidor -----------------------
CREATE OR REPLACE FUNCTION public.create_webhook_endpoint(
  p_name text,
  p_url text,
  p_events text[] DEFAULT ARRAY['sale.created', 'stock.updated', 'order.created']
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_company_id uuid := public.current_company_id();
  v_events text[];
  v_secret text;
  v_row public.webhook_endpoints%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR v_company_id IS NULL THEN
    RAISE EXCEPTION 'OUTBOX_UNAUTHORIZED: sessão sem empresa ativa.';
  END IF;
  IF NOT public.has_company_permission('can_configure_company') THEN
    RAISE EXCEPTION 'OUTBOX_FORBIDDEN: apenas quem configura a empresa cadastra webhooks.';
  END IF;

  SELECT array_agg(DISTINCT ev) INTO v_events
  FROM unnest(COALESCE(p_events, '{}'::text[])) AS ev
  WHERE ev IN (
    '*', 'sale.created', 'sale.cancelled', 'sale.returned', 'sale.refunded',
    'order.created', 'order.updated', 'order.cancelled', 'order.payment_confirmed',
    'product.created', 'product.updated', 'product.channel_disabled',
    'product_variant.created', 'stock.updated', 'price.updated', 'webhook.test'
  );
  IF v_events IS NULL OR cardinality(v_events) = 0 THEN
    RAISE EXCEPTION 'OUTBOX_INVALID_EVENTS: informe ao menos um evento válido.';
  END IF;

  v_secret := 'whsec_' || replace(gen_random_uuid()::text, '-', '')
                       || replace(gen_random_uuid()::text, '-', '');

  INSERT INTO public.webhook_endpoints (company_id, name, url, secret, events, active)
  VALUES (
    v_company_id,
    left(COALESCE(NULLIF(trim(p_name), ''), 'Webhook Externo'), 80),
    trim(COALESCE(p_url, '')),
    v_secret,
    v_events,
    true
  )
  RETURNING * INTO v_row;

  -- O segredo sai uma única vez, nesta resposta; depois nem o frontend lê.
  RETURN jsonb_build_object(
    'id', v_row.id, 'company_id', v_row.company_id, 'name', v_row.name,
    'url', v_row.url, 'events', v_row.events, 'active', v_row.active,
    'failure_count', v_row.failure_count,
    'last_triggered_at', v_row.last_triggered_at,
    'created_at', v_row.created_at, 'secret', v_secret
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_webhook_endpoint(text, text, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_webhook_endpoint(text, text, text[]) TO authenticated, service_role;

-- 11. Evento de teste pela fila (substitui o POST direto do navegador) --------
CREATE OR REPLACE FUNCTION public.enqueue_outbox_test_event()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_company_id uuid := public.current_company_id();
  v_event_id uuid;
BEGIN
  IF auth.uid() IS NULL OR v_company_id IS NULL THEN
    RAISE EXCEPTION 'OUTBOX_UNAUTHORIZED: sessão sem empresa ativa.';
  END IF;
  IF NOT public.has_company_permission('can_configure_company') THEN
    RAISE EXCEPTION 'OUTBOX_FORBIDDEN: apenas quem configura a empresa testa webhooks.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.integration_outbox_events
    WHERE company_id = v_company_id
      AND event_type = 'webhook.test'
      AND created_at > now() - interval '1 minute'
  ) THEN
    RAISE EXCEPTION 'OUTBOX_TEST_RATE_LIMIT: aguarde 1 minuto entre testes.';
  END IF;

  INSERT INTO public.integration_outbox_events
    (company_id, event_type, aggregate_type, aggregate_id, payload)
  VALUES (
    v_company_id, 'webhook.test', 'company', v_company_id,
    jsonb_build_object('test', true, 'message', 'Teste de webhook NexaPDV',
      'sent_at', now())
  )
  RETURNING id INTO v_event_id;

  PERFORM public.materialize_outbox_deliveries_impl(1, v_event_id, v_company_id);

  RETURN jsonb_build_object(
    'ok', true, 'event_id', v_event_id,
    'status', (SELECT status FROM public.integration_outbox_events WHERE id = v_event_id)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.enqueue_outbox_test_event() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enqueue_outbox_test_event() TO authenticated, service_role;

-- 12. Saúde da fila + eventos recentes (monitoramento) -------------------------
CREATE OR REPLACE FUNCTION public.outbox_queue_health(p_company_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_company_id uuid;
  v_result jsonb;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    v_company_id := public.current_company_id();
    IF v_company_id IS NULL OR NOT public.has_company_permission('can_configure_company') THEN
      RAISE EXCEPTION 'OUTBOX_FORBIDDEN: monitoramento da fila é de quem configura a empresa.';
    END IF;
  ELSE
    PERFORM public.assert_server_only_context('outbox_queue_health');
    v_company_id := p_company_id;
  END IF;

  SELECT jsonb_build_object(
    'company_id', v_company_id,
    'events_by_status', COALESCE((
      SELECT jsonb_object_agg(status, total) FROM (
        SELECT status, count(*) AS total
        FROM public.integration_outbox_events
        WHERE v_company_id IS NULL OR company_id = v_company_id
        GROUP BY status
      ) s
    ), '{}'::jsonb),
    'deliveries_by_status', COALESCE((
      SELECT jsonb_object_agg(status, total) FROM (
        SELECT status, count(*) AS total
        FROM public.integration_outbox_deliveries
        WHERE v_company_id IS NULL OR company_id = v_company_id
        GROUP BY status
      ) s
    ), '{}'::jsonb),
    'oldest_pending_at', (
      SELECT min(created_at) FROM public.integration_outbox_events
      WHERE (v_company_id IS NULL OR company_id = v_company_id)
        AND status IN ('pending', 'failed', 'processing')
    ),
    'oldest_pending_age_seconds', (
      SELECT GREATEST(0, EXTRACT(EPOCH FROM (now() - min(created_at)))::bigint)
      FROM public.integration_outbox_events
      WHERE (v_company_id IS NULL OR company_id = v_company_id)
        AND status IN ('pending', 'failed', 'processing')
    ),
    'dead_letter_events', (
      SELECT count(*) FROM public.integration_outbox_events
      WHERE (v_company_id IS NULL OR company_id = v_company_id)
        AND status = 'dead_letter'
    ),
    'no_subscriber_events', (
      SELECT count(*) FROM public.integration_outbox_events
      WHERE (v_company_id IS NULL OR company_id = v_company_id)
        AND status = 'no_subscriber'
    ),
    'active_endpoints', (
      SELECT count(*) FROM public.webhook_endpoints
      WHERE (v_company_id IS NULL OR company_id = v_company_id) AND active
    ),
    'last_delivered_at', (
      SELECT max(delivered_at) FROM public.integration_outbox_deliveries
      WHERE v_company_id IS NULL OR company_id = v_company_id
    ),
    'checked_at', now()
  ) INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.outbox_queue_health(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.outbox_queue_health(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.outbox_recent_events(p_limit integer DEFAULT 30)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_company_id uuid := public.current_company_id();
  v_result jsonb;
BEGIN
  IF auth.uid() IS NULL OR v_company_id IS NULL THEN
    RAISE EXCEPTION 'OUTBOX_UNAUTHORIZED: sessão sem empresa ativa.';
  END IF;
  IF NOT public.has_company_permission('can_configure_company') THEN
    RAISE EXCEPTION 'OUTBOX_FORBIDDEN: monitoramento da fila é de quem configura a empresa.';
  END IF;

  SELECT COALESCE(jsonb_agg(ev ORDER BY ev.event_sequence DESC), '[]'::jsonb)
  INTO v_result
  FROM (
    SELECT
      e.id, e.event_type, e.aggregate_type, e.aggregate_id, e.event_sequence,
      e.status, e.attempts, e.last_error, e.created_at, e.delivered_at,
      e.no_subscriber_since,
      COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'delivery_id', d.id,
          'endpoint_id', d.endpoint_id,
          'endpoint_name', ep.name,
          'status', d.status,
          'attempts', d.attempts,
          'max_attempts', d.max_attempts,
          'next_retry_at', d.next_retry_at,
          'last_error', d.last_error,
          'last_error_code', d.last_error_code,
          'last_response_status', d.last_response_status,
          'delivered_at', d.delivered_at
        ) ORDER BY ep.name)
        FROM public.integration_outbox_deliveries d
        JOIN public.webhook_endpoints ep ON ep.id = d.endpoint_id
        WHERE d.outbox_event_id = e.id
      ), '[]'::jsonb) AS deliveries
    FROM public.integration_outbox_events e
    WHERE e.company_id = v_company_id
    ORDER BY e.event_sequence DESC
    LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 30), 100))
  ) ev;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.outbox_recent_events(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.outbox_recent_events(integer) TO authenticated, service_role;

-- 13. Reprocessamento manual autorizado ----------------------------------------
-- Reseta só quem falhou (failed/dead_letter) e reavalia destinatários;
-- quem já confirmou (delivered) nunca recebe de novo.
CREATE OR REPLACE FUNCTION public.reprocess_outbox_event(p_event_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_event public.integration_outbox_events%ROWTYPE;
  v_reset integer := 0;
BEGIN
  SELECT * INTO v_event
  FROM public.integration_outbox_events
  WHERE id = p_event_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'EVENT_NOT_FOUND');
  END IF;

  IF auth.uid() IS NOT NULL THEN
    IF v_event.company_id <> public.current_company_id()
       OR NOT public.has_company_permission('can_configure_company') THEN
      RAISE EXCEPTION 'OUTBOX_FORBIDDEN: reprocessamento é de quem configura a empresa do evento.';
    END IF;
  ELSE
    PERFORM public.assert_server_only_context('reprocess_outbox_event');
  END IF;

  IF v_event.status = 'delivered' THEN
    RETURN jsonb_build_object('ok', true, 'code', 'ALREADY_DELIVERED',
      'event_id', v_event.id, 'status', 'delivered', 'deliveries_reset', 0);
  END IF;

  -- Destinatários atuais (sem limite de idade no reprocessamento manual).
  PERFORM public.materialize_outbox_deliveries_impl(1, v_event.id, v_event.company_id);

  WITH reset AS (
    UPDATE public.integration_outbox_deliveries
    SET status = 'pending', attempts = 0, next_retry_at = now(),
        locked_by = NULL, locked_at = NULL, lock_expires_at = NULL,
        last_error = NULL, last_error_code = NULL, updated_at = now()
    WHERE outbox_event_id = v_event.id
      AND status IN ('failed', 'dead_letter')
    RETURNING id
  )
  SELECT count(*) INTO v_reset FROM reset;

  RETURN jsonb_build_object(
    'ok', true, 'event_id', v_event.id,
    'status', public.recompute_outbox_event_status(v_event.id),
    'deliveries_reset', v_reset
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reprocess_outbox_event(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reprocess_outbox_event(uuid) TO authenticated, service_role;

-- 14. Agendamento condicional versionado ---------------------------------------
-- Não inventa credencial nem finge execução: agenda o que a infraestrutura
-- presente permite e devolve o que falta. Rodar de novo após habilitar
-- pg_cron/pg_net e criar os segredos do Vault (docs/OUTBOX-WEBHOOKS-FASE38.md).
-- Os segredos são lidos do Vault em tempo de execução do job, nunca gravados
-- no comando agendado.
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
  v_scheduled text[] := '{}';
  v_missing text[] := '{}';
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
  v_scheduled := v_scheduled || 'nexapdv-release-expired-reservations';

  IF v_has_vault THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = $1)'
      INTO v_has_url_secret USING 'nexapdv_outbox_processor_url';
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = $1)'
      INTO v_has_token_secret USING 'nexapdv_outbox_processor_token';
  END IF;

  IF NOT v_has_net THEN
    v_missing := v_missing || 'extensão pg_net não habilitada';
  END IF;
  IF NOT v_has_vault THEN
    v_missing := v_missing || 'Vault (vault.decrypted_secrets) indisponível';
  ELSE
    IF NOT v_has_url_secret THEN
      v_missing := v_missing || 'segredo do Vault nexapdv_outbox_processor_url ausente';
    END IF;
    IF NOT v_has_token_secret THEN
      v_missing := v_missing || 'segredo do Vault nexapdv_outbox_processor_token ausente';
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
    v_scheduled := v_scheduled || 'nexapdv-outbox-processor';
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

-- Tenta agendar já na migration; se a infra não existir, só registra aviso.
DO $$
DECLARE
  v_result jsonb;
BEGIN
  v_result := public.schedule_outbox_processor();
  RAISE NOTICE 'Outbox 38.12 agendamento: %', v_result;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Outbox 38.12: agendamento não aplicado (%). Ver docs/OUTBOX-WEBHOOKS-FASE38.md.', SQLERRM;
END $$;

COMMENT ON TABLE public.integration_outbox_deliveries IS
  'Fase 38.12: estado de entrega da Outbox por destinatário (claim com lease, retry/backoff, dead_letter). Quem confirmou nunca recebe de novo.';
COMMENT ON FUNCTION public.claim_outbox_deliveries(text, integer, integer, uuid) IS
  'Fase 38.12: claim atômico (SKIP LOCKED + lease) das entregas vencidas, ordenado por agregado; server-only, devolve o segredo só ao processador.';
