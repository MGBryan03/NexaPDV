-- ==============================================================================
-- NEXAPDV v1.20.0 - AUDITORIA REVISAO 13 (18/12/2026)
-- Corrida no check_rate_limit revelada pelo cenario legitimo de
-- cancelamento concorrente (mesmo operador, duas conexoes, mesma
-- chave de idempotencia): SELECT ... FOR UPDATE sem linha nao trava
-- nada e os dois INSERTs colidem em rate_limits_pkey, derrubando um
-- cancelamento legitimo com erro cru de unicidade.
-- Correcao cirurgica: lock consultivo transacional por (usuario,
-- acao) antes da leitura, serializando apenas esse contador.
-- Semantica, limites e mensagens inalterados. Nenhuma protecao
-- enfraquecida: caixa de outro operador continua bloqueado (70).
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.check_rate_limit(
  _action text,
  _max_requests integer,
  _window_seconds integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_rec record;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Não autenticado';
  END IF;

  -- Rev13: serializa o contador deste usuario/acao ate o fim da
  -- transacao; sem isto, duas conexoes simultaneas sem linha previa
  -- inserem ao mesmo tempo e uma morre em rate_limits_pkey.
  PERFORM pg_advisory_xact_lock(
    hashtextextended(v_uid::text || ':' || _action, 0)
  );

  SELECT * INTO v_rec
  FROM public.rate_limits
  WHERE user_id = v_uid AND action = _action
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.rate_limits (user_id, action, window_start, request_count)
    VALUES (v_uid, _action, now(), 1);
    RETURN;
  END IF;

  IF now() - v_rec.window_start > make_interval(secs => _window_seconds) THEN
    UPDATE public.rate_limits
    SET window_start = now(), request_count = 1
    WHERE user_id = v_uid AND action = _action;
  ELSE
    IF v_rec.request_count >= _max_requests THEN
      INSERT INTO public.security_logs (user_id, company_id, event_type, details)
      VALUES (v_uid, public.auth_company_id(), 'RATE_LIMIT_EXCEEDED', 'Ação bloqueada por excesso de requisições: ' || _action);
      RAISE EXCEPTION 'Muitas requisições em pouco tempo. Aguarde alguns segundos.';
    END IF;
    UPDATE public.rate_limits
    SET request_count = request_count + 1
    WHERE user_id = v_uid AND action = _action;
  END IF;
END;
$$;
