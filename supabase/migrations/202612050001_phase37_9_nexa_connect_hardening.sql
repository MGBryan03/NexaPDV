-- 1. Metadados de rotação e revogação segura em api_keys
ALTER TABLE public.api_keys
  ADD COLUMN IF NOT EXISTS rotated_from_id uuid REFERENCES public.api_keys(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS revoked_at timestamptz,
  ADD COLUMN IF NOT EXISTS revoked_reason text;

-- 2. Auditoria persistente de requisições rejeitadas e eventos de integração
CREATE TABLE IF NOT EXISTS public.api_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
  api_key_id uuid REFERENCES public.api_keys(id) ON DELETE SET NULL,
  endpoint text NOT NULL,
  method text NOT NULL,
  status_code integer NOT NULL,
  rejection_code text,
  client_ip text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_api_audit_logs_company_created
  ON public.api_audit_logs (company_id, created_at DESC);

ALTER TABLE public.api_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "api_audit_logs_tenant_select" ON public.api_audit_logs;
CREATE POLICY "api_audit_logs_tenant_select" ON public.api_audit_logs
  FOR SELECT USING (
    company_id IN (
      SELECT company_id FROM public.user_profiles
      WHERE id = auth.uid() AND status = 'ativo' AND role IN ('owner', 'admin', 'manager')
    )
  );

-- 3. Janela persistente de Rate Limit por minuto (por API Key)
CREATE TABLE IF NOT EXISTS public.api_rate_limit_buckets (
  api_key_id uuid NOT NULL REFERENCES public.api_keys(id) ON DELETE CASCADE,
  window_minute timestamptz NOT NULL,
  request_count integer NOT NULL DEFAULT 1,
  PRIMARY KEY (api_key_id, window_minute)
);

ALTER TABLE public.api_rate_limit_buckets ENABLE ROW LEVEL SECURITY;

-- 4. Aplicação efetiva e atômica do rate_limit_per_min configurado na chave
CREATE OR REPLACE FUNCTION public.consume_api_rate_limit_tx(
  p_api_key_id uuid,
  p_limit_per_min integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit integer := GREATEST(1, LEAST(5000, COALESCE(p_limit_per_min, 120)));
  v_window timestamptz := date_trunc('minute', now());
  v_count integer;
  v_retry_after integer;
BEGIN
  INSERT INTO public.api_rate_limit_buckets (api_key_id, window_minute, request_count)
  VALUES (p_api_key_id, v_window, 1)
  ON CONFLICT (api_key_id, window_minute)
  DO UPDATE SET request_count = public.api_rate_limit_buckets.request_count + 1
  RETURNING request_count INTO v_count;

  -- Limpeza oportunista de janelas antigas (> 10 min)
  DELETE FROM public.api_rate_limit_buckets
  WHERE api_key_id = p_api_key_id
    AND window_minute < (v_window - interval '10 minutes');

  v_retry_after := GREATEST(1, EXTRACT(EPOCH FROM ((v_window + interval '1 minute') - now()))::integer);

  RETURN jsonb_build_object(
    'allowed', v_count <= v_limit,
    'limit', v_limit,
    'current', v_count,
    'remaining', GREATEST(0, v_limit - v_count),
    'retry_after_sec', v_retry_after
  );
END;
$$;

-- 5. Rotação segura de API Key (revoga a anterior sem perder o vínculo histórico)
CREATE OR REPLACE FUNCTION public.rotate_api_key_tx(
  p_company_id uuid,
  p_old_key_id uuid,
  p_new_key_hash text,
  p_new_key_prefix text,
  p_expires_at timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old record;
  v_new_id uuid;
BEGIN
  SELECT * INTO v_old
  FROM public.api_keys
  WHERE id = p_old_key_id
    AND company_id = p_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'API_KEY_NOT_FOUND';
  END IF;

  UPDATE public.api_keys
  SET active = false,
      revoked_at = now(),
      revoked_reason = 'rotated'
  WHERE id = p_old_key_id;

  INSERT INTO public.api_keys (
    company_id,
    name,
    key_hash,
    key_prefix,
    scopes,
    active,
    expires_at,
    rate_limit_per_min,
    rotated_from_id
  )
  VALUES (
    p_company_id,
    v_old.name,
    p_new_key_hash,
    p_new_key_prefix,
    v_old.scopes,
    true,
    COALESCE(p_expires_at, v_old.expires_at),
    v_old.rate_limit_per_min,
    p_old_key_id
  )
  RETURNING id INTO v_new_id;

  RETURN jsonb_build_object(
    'ok', true,
    'old_key_id', p_old_key_id,
    'new_key_id', v_new_id,
    'name', v_old.name,
    'scopes', v_old.scopes,
    'rate_limit_per_min', v_old.rate_limit_per_min
  );
END;
$$;

REVOKE ALL ON FUNCTION public.consume_api_rate_limit_tx(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_api_rate_limit_tx(uuid, integer) TO service_role;

REVOKE ALL ON FUNCTION public.rotate_api_key_tx(uuid, uuid, text, text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rotate_api_key_tx(uuid, uuid, text, text, timestamptz) TO service_role;

-- 4. Aplicação efetiva e atômica do rate_limit_per_min configurado na chave
CREATE OR REPLACE FUNCTION public.consume_api_rate_limit_tx(
  p_api_key_id uuid,
  p_limit_per_min integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit integer := GREATEST(1, LEAST(5000, COALESCE(p_limit_per_min, 120)));
  v_window timestamptz := date_trunc('minute', now());
  v_count integer;
  v_retry_after integer;
BEGIN
  INSERT INTO public.api_rate_limit_buckets (api_key_id, window_minute, request_count)
  VALUES (p_api_key_id, v_window, 1)
  ON CONFLICT (api_key_id, window_minute)
  DO UPDATE SET request_count = public.api_rate_limit_buckets.request_count + 1
  RETURNING request_count INTO v_count;

  -- Limpeza oportunista de janelas antigas (> 10 min)
  DELETE FROM public.api_rate_limit_buckets
  WHERE api_key_id = p_api_key_id
    AND window_minute < (v_window - interval '10 minutes');

  v_retry_after := GREATEST(1, EXTRACT(EPOCH FROM ((v_window + interval '1 minute') - now()))::integer);

  RETURN jsonb_build_object(
    'allowed', v_count <= v_limit,
    'limit', v_limit,
    'current', v_count,
    'remaining', GREATEST(0, v_limit - v_count),
    'retry_after_sec', v_retry_after
  );
END;
$$;

-- 5. Rotação segura de API Key (revoga a anterior sem perder o vínculo histórico)
CREATE OR REPLACE FUNCTION public.rotate_api_key_tx(
  p_company_id uuid,
  p_old_key_id uuid,
  p_new_key_hash text,
  p_new_key_prefix text,
  p_expires_at timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old record;
  v_new_id uuid;
BEGIN
  SELECT * INTO v_old
  FROM public.api_keys
  WHERE id = p_old_key_id
    AND company_id = p_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'API_KEY_NOT_FOUND';
  END IF;

  UPDATE public.api_keys
  SET active = false,
      revoked_at = now(),
      revoked_reason = 'rotated'
  WHERE id = p_old_key_id;

  INSERT INTO public.api_keys (
    company_id,
    name,
    key_hash,
    key_prefix,
    scopes,
    active,
    expires_at,
    rate_limit_per_min,
    rotated_from_id
  )
  VALUES (
    p_company_id,
    v_old.name,
    p_new_key_hash,
    p_new_key_prefix,
    v_old.scopes,
    true,
    COALESCE(p_expires_at, v_old.expires_at),
    v_old.rate_limit_per_min,
    p_old_key_id
  )
  RETURNING id INTO v_new_id;

  RETURN jsonb_build_object(
    'ok', true,
    'old_key_id', p_old_key_id,
    'new_key_id', v_new_id,
    'name', v_old.name,
    'scopes', v_old.scopes,
    'rate_limit_per_min', v_old.rate_limit_per_min
  );
END;
$$;

REVOKE ALL ON FUNCTION public.consume_api_rate_limit_tx(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_api_rate_limit_tx(uuid, integer) TO service_role;

REVOKE ALL ON FUNCTION public.rotate_api_key_tx(uuid, uuid, text, text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rotate_api_key_tx(uuid, uuid, text, text, timestamptz) TO service_role;
