ALTER TABLE public.webhook_endpoints
  ADD COLUMN IF NOT EXISTS api_key_id uuid REFERENCES public.api_keys(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS allowed_scopes text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS timeout_ms integer NOT NULL DEFAULT 5000,
  ADD COLUMN IF NOT EXISTS max_payload_bytes integer NOT NULL DEFAULT 65536;

ALTER TABLE public.webhook_endpoints
  DROP CONSTRAINT IF EXISTS webhook_endpoints_timeout_ms_check,
  ADD CONSTRAINT webhook_endpoints_timeout_ms_check CHECK (timeout_ms BETWEEN 1000 AND 10000);

ALTER TABLE public.webhook_endpoints
  DROP CONSTRAINT IF EXISTS webhook_endpoints_max_payload_bytes_check,
  ADD CONSTRAINT webhook_endpoints_max_payload_bytes_check CHECK (max_payload_bytes BETWEEN 1024 AND 262144);

ALTER TABLE public.webhook_deliveries
  ADD COLUMN IF NOT EXISTS response_snippet text,
  ADD COLUMN IF NOT EXISTS error_code text;

ALTER TABLE public.payment_webhook_events
  ADD COLUMN IF NOT EXISTS verified_independently boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.enforce_webhook_endpoint_url_safety()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_url text := trim(COALESCE(NEW.url, ''));
  v_host text;
BEGIN
  IF v_url = '' OR length(v_url) > 512 THEN
    RAISE EXCEPTION 'BLOQUEIO ANTI-SSRF (37.10): URL de webhook inválida ou vazia.';
  END IF;
  IF v_url !~* '^https://' THEN
    RAISE EXCEPTION 'BLOQUEIO ANTI-SSRF (37.10): Apenas HTTPS é permitido para webhooks externos.';
  END IF;
  IF v_url ~* '^https://[^/]*@' THEN
    RAISE EXCEPTION 'BLOQUEIO ANTI-SSRF (37.10): Credenciais embutidas na URL não são permitidas.';
  END IF;

  v_host := lower(regexp_replace(regexp_replace(v_url, '^https://', '', 'i'), '[:/].*$', ''));
  IF v_host = ''
     OR v_host IN ('localhost', '0.0.0.0', '[::1]', '[::]', 'metadata.google.internal')
     OR v_host ~ '\.(local|internal|localhost|arpa)$'
     OR v_host ~ '^127\.' OR v_host ~ '^10\.' OR v_host ~ '^0\.'
     OR v_host ~ '^192\.168\.' OR v_host ~ '^169\.254\.'
     OR v_host ~ '^172\.(1[6-9]|2[0-9]|3[0-1])\.'
     OR v_host ~ '^100\.(6[4-9]|[7-9][0-9]|1[0-1][0-9]|12[0-7])\.'
     OR v_host ~ '^\[(fc|fd|fe80|::ffff:)'
  THEN
    RAISE EXCEPTION 'BLOQUEIO ANTI-SSRF (37.10): Destino interno ou reservado bloqueado (%).', v_host;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_webhook_endpoint_url_safety ON public.webhook_endpoints;
CREATE TRIGGER trg_enforce_webhook_endpoint_url_safety
  BEFORE INSERT OR UPDATE OF url ON public.webhook_endpoints
  FOR EACH ROW EXECUTE FUNCTION public.enforce_webhook_endpoint_url_safety();

DROP FUNCTION IF EXISTS public.process_verified_pix_webhook_tx(text, text, text, numeric, text, text, text, text, jsonb);

CREATE OR REPLACE FUNCTION public.process_verified_pix_webhook_tx(
  p_provider_code text,
  p_provider_event_id text,
  p_txid text,
  p_paid_amount numeric,
  p_currency text DEFAULT 'BRL',
  p_new_status text DEFAULT 'paid',
  p_payer_name text DEFAULT NULL,
  p_payer_document text DEFAULT NULL,
  p_raw_payload jsonb DEFAULT '{}'::jsonb,
  p_expected_company_id uuid DEFAULT NULL,
  p_provider_verified boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_charge record;
  v_provider record;
  v_existing_ev record;
  v_diff numeric;
BEGIN
  PERFORM public.assert_server_only_context('process_verified_pix_webhook_tx');

  SELECT * INTO v_existing_ev FROM public.payment_webhook_events
  WHERE scope = 'tenant_payment' AND provider_code = p_provider_code AND provider_event_id = p_provider_event_id;
  IF FOUND THEN
    RETURN jsonb_build_object('ok', true, 'idempotent_replay', true, 'status', v_existing_ev.processing_status);
  END IF;

  SELECT * INTO v_charge FROM public.pix_charges WHERE txid = p_txid FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.payment_webhook_events (scope, provider_code, provider_event_id, event_type, signature_valid, processing_status, rejection_reason, raw_payload, processed_at)
    VALUES ('tenant_payment', p_provider_code, p_provider_event_id, 'pix.' || p_new_status, true, 'rejected', 'Cobrança txid inexistente', p_raw_payload, now());
    RETURN jsonb_build_object('ok', false, 'error', 'Cobrança Pix não encontrada', 'code', 'CHARGE_NOT_FOUND');
  END IF;

  IF p_expected_company_id IS NOT NULL AND v_charge.company_id <> p_expected_company_id THEN
    INSERT INTO public.payment_webhook_events (scope, company_id, provider_code, provider_event_id, event_type, signature_valid, processing_status, rejection_reason, raw_payload, processed_at)
    VALUES ('tenant_payment', v_charge.company_id, p_provider_code, p_provider_event_id, 'pix.' || p_new_status, true, 'rejected', 'Empresa vinculada divergente', p_raw_payload, now());
    RETURN jsonb_build_object('ok', false, 'error', 'Empresa vinculada divergente', 'code', 'COMPANY_MISMATCH');
  END IF;

  IF v_charge.provider_code IS NOT NULL AND v_charge.provider_code <> '' AND v_charge.provider_code <> p_provider_code THEN
    INSERT INTO public.payment_webhook_events (scope, company_id, provider_code, provider_event_id, event_type, signature_valid, processing_status, rejection_reason, raw_payload, processed_at)
    VALUES ('tenant_payment', v_charge.company_id, p_provider_code, p_provider_event_id, 'pix.' || p_new_status, true, 'rejected', 'Provedor divergente', p_raw_payload, now());
    RETURN jsonb_build_object('ok', false, 'error', 'Provedor divergente para esta cobrança', 'code', 'PROVIDER_MISMATCH');
  END IF;

  SELECT * INTO v_provider FROM public.payment_providers
  WHERE company_id = v_charge.company_id AND provider_code = p_provider_code AND auto_confirm_enabled = true AND environment IN ('sandbox', 'production');
  IF NOT FOUND THEN
    INSERT INTO public.payment_webhook_events (scope, company_id, provider_code, provider_event_id, event_type, signature_valid, processing_status, rejection_reason, raw_payload, processed_at)
    VALUES ('tenant_payment', v_charge.company_id, p_provider_code, p_provider_event_id, 'pix.' || p_new_status, true, 'rejected', 'Provedor desabilitado', p_raw_payload, now());
    RETURN jsonb_build_object('ok', false, 'error', 'Confirmação automática desabilitada', 'code', 'PROVIDER_DISABLED');
  END IF;

  IF p_new_status IN ('paid', 'confirmed', 'approved') AND NOT p_provider_verified
     AND (v_charge.status IN ('expired', 'cancelled', 'refunded') OR (v_charge.expires_at IS NOT NULL AND v_charge.expires_at < now())) THEN
    RETURN jsonb_build_object('ok', false, 'ambiguous', true, 'code', 'AMBIGUOUS_REQUIRES_VERIFICATION', 'company_id', v_charge.company_id, 'charge_status', v_charge.status);
  END IF;

  IF public.payment_status_rank(p_new_status) <= public.payment_status_rank(v_charge.status)
     AND NOT (p_provider_verified AND v_charge.status = 'expired' AND p_new_status IN ('paid', 'confirmed', 'approved')) THEN
    INSERT INTO public.payment_webhook_events (scope, company_id, provider_code, provider_event_id, event_type, signature_valid, processing_status, rejection_reason, raw_payload, processed_at, verified_independently)
    VALUES ('tenant_payment', v_charge.company_id, p_provider_code, p_provider_event_id, 'pix.' || p_new_status, true, 'ignored_out_of_order', 'Evento fora de ordem', p_raw_payload, now(), p_provider_verified);
    RETURN jsonb_build_object('ok', true, 'ignored', true, 'reason', 'out_of_order_event', 'current_status', v_charge.status);
  END IF;

  IF UPPER(COALESCE(p_currency, 'BRL')) <> UPPER(COALESCE(v_charge.currency, 'BRL')) THEN
    INSERT INTO public.payment_webhook_events (scope, company_id, provider_code, provider_event_id, event_type, signature_valid, processing_status, rejection_reason, raw_payload, processed_at)
    VALUES ('tenant_payment', v_charge.company_id, p_provider_code, p_provider_event_id, 'pix.' || p_new_status, true, 'rejected', 'Moeda divergente', p_raw_payload, now());
    RETURN jsonb_build_object('ok', false, 'error', 'Moeda divergente', 'code', 'CURRENCY_MISMATCH');
  END IF;

  v_diff := ROUND(COALESCE(p_paid_amount, 0) - COALESCE(v_charge.amount, 0), 2);
  IF p_new_status IN ('paid', 'confirmed', 'approved') AND ABS(v_diff) > 0.01 THEN
    UPDATE public.pix_charges SET confirmed_amount = p_paid_amount, divergence_amount = v_diff, divergence_reason = 'Divergência de valor' WHERE id = v_charge.id;
    INSERT INTO public.payment_webhook_events (scope, company_id, provider_code, provider_event_id, event_type, signature_valid, processing_status, rejection_reason, raw_payload, processed_at, verified_independently)
    VALUES ('tenant_payment', v_charge.company_id, p_provider_code, p_provider_event_id, 'pix.paid', true, 'rejected', 'Divergência de valor', p_raw_payload, now(), p_provider_verified);
    RETURN jsonb_build_object('ok', false, 'error', 'Divergência de valor registrada', 'code', 'AMOUNT_MISMATCH', 'divergence', v_diff);
  END IF;

  UPDATE public.pix_charges
  SET status = p_new_status,
      confirmed_amount = CASE WHEN p_new_status IN ('paid', 'confirmed', 'approved') THEN p_paid_amount ELSE confirmed_amount END,
      paid_at = CASE WHEN p_new_status IN ('paid', 'confirmed', 'approved') THEN now() ELSE paid_at END,
      payer_name = COALESCE(p_payer_name, payer_name),
      payer_document = COALESCE(p_payer_document, payer_document),
      verified_by_provider = true, state_version = state_version + 1
  WHERE id = v_charge.id;

  UPDATE public.payment_transactions
  SET status = p_new_status, verified_by_provider = true, provider_code = p_provider_code, provider_tx_id = p_provider_event_id, state_version = state_version + 1, updated_at = now()
  WHERE pix_charge_id = v_charge.id;

  INSERT INTO public.payment_state_history (company_id, pix_charge_id, previous_status, new_status, source, provider_event_id, notes)
  VALUES (v_charge.company_id, v_charge.id, v_charge.status, p_new_status, CASE WHEN p_provider_verified THEN 'webhook+api_verify' ELSE 'webhook' END, p_provider_event_id, 'Confirmação validada');

  INSERT INTO public.payment_webhook_events (scope, company_id, provider_code, provider_event_id, event_type, signature_valid, processing_status, raw_payload, processed_at, verified_independently)
  VALUES ('tenant_payment', v_charge.company_id, p_provider_code, p_provider_event_id, 'pix.' || p_new_status, true, 'processed', p_raw_payload, now(), p_provider_verified);

  RETURN jsonb_build_object('ok', true, 'txid', p_txid, 'status', p_new_status, 'company_id', v_charge.company_id, 'verified_independently', p_provider_verified);
END;
$$;

REVOKE ALL ON FUNCTION public.process_verified_pix_webhook_tx(text, text, text, numeric, text, text, text, text, jsonb, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_verified_pix_webhook_tx(text, text, text, numeric, text, text, text, text, jsonb, uuid, boolean) TO service_role;
