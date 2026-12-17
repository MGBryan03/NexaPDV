-- Auditoria Revisão 9 §5.3 — get_company_license_state com vínculo.
-- Antes: qualquer sessão autenticada consultava a licença de QUALQUER
-- empresa (SECURITY DEFINER sem checagem de vínculo). Agora: perfil
-- ativo da própria empresa (qualquer cargo) ou superadmin Nexa;
-- anon sem execute; service_role/postgres internos preservados.
-- §5.4: empresa sem assinatura continua assumindo Essencial ativo
-- (legado) — risco tratado por verificação obrigatória no roteiro
-- de implantação (assinatura explícita do Bar do Naldo conferida no
-- harness), sem fail-safe que quebraria empresas legadas sem registro.

CREATE OR REPLACE FUNCTION public.get_company_license_state(_company_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_sub public.saas_subscriptions%ROWTYPE;
  v_plan public.saas_plans%ROWTYPE;
  v_raw_status text;
  v_effective_status text;
  v_grace_days integer := 5;
  v_grace_deadline timestamptz;
  v_can_write boolean := false;
  v_users_count integer := 0;
  v_registers_count integer := 0;
  v_branches_count integer := 1;
  v_effective_plan_code text;
BEGIN
  -- Revisão 9 §5.3: sessão autenticada só lê a licença da empresa em
  -- que tem perfil ATIVO (qualquer cargo, incl. caixa/gerente — o PDV
  -- depende disto) ou sendo superadmin Nexa (platform_staff
  -- nexa_admin ativo, via is_nexa_admin). anon nunca. Contextos
  -- internos sem auth.uid() (service_role das Edge Functions,
  -- postgres de implantação/manutenção, triggers de sistema) seguem
  -- permitidos; provisionamento reconhecido pelos GUCs existentes
  -- também. Retorno e assinatura inalterados para o frontend.
  -- Bloqueio por estado negado (sem vazar plano/limites), não por
  -- exceção: chamadores internos (triggers/RLS/feature gates) que
  -- avaliam outra empresa precisam de can_write=false, não de erro
  -- que quebraria a política inteira.
  IF coalesce(auth.role(), 'authenticated') = 'anon' THEN
    RETURN jsonb_build_object(
      'valid', false, 'effective_status', 'suspended',
      'can_write_operations', false, 'can_read_and_export', false,
      'can_sync_offline_pending', false, 'allowed_modules', '[]'::jsonb);
  END IF;
  IF auth.uid() IS NOT NULL
     AND NOT public.is_nexa_admin()
     AND coalesce(current_setting('nexa.provisioning', true), 'false') <> 'true'
     AND coalesce(current_setting('nexa.provisioning_roles', true), '') <> coalesce(_company_id::text, '')
     AND NOT EXISTS (
       SELECT 1 FROM public.user_profiles up
        WHERE up.id = auth.uid()
          AND up.company_id = _company_id
          AND lower(coalesce(up.status, 'pendente')) = 'ativo'
     ) THEN
    RETURN jsonb_build_object(
      'valid', false, 'effective_status', 'suspended',
      'can_write_operations', false, 'can_read_and_export', false,
      'can_sync_offline_pending', false, 'allowed_modules', '[]'::jsonb);
  END IF;
  IF _company_id IS NULL THEN
    RETURN jsonb_build_object(
      'valid', false,
      'effective_status', 'invalid_company',
      'can_write_operations', false,
      'can_read_and_export', false,
      'can_sync_offline_pending', false
    );
  END IF;

  SELECT * INTO v_sub FROM public.saas_subscriptions
   WHERE company_id = _company_id
   ORDER BY CASE lower(trim(status))
              WHEN 'active' THEN 0 WHEN 'ativo' THEN 0
              WHEN 'trialing' THEN 0 WHEN 'past_due' THEN 0
              WHEN 'pending_activation' THEN 1
              WHEN 'suspended' THEN 2 WHEN 'suspenso' THEN 2
              WHEN 'bloqueado' THEN 2 WHEN 'canceled' THEN 2
              WHEN 'cancelled' THEN 2 WHEN 'cancelado' THEN 2
              WHEN 'inativo' THEN 2
              ELSE 3
            END,
            updated_at DESC NULLS LAST, id
   LIMIT 1;

  IF NOT FOUND THEN
    SELECT * INTO v_plan FROM public.saas_plans WHERE code = 'essencial' LIMIT 1;
    v_raw_status := 'active';
    v_effective_plan_code := 'essencial';
  ELSE
    v_raw_status := lower(coalesce(v_sub.status, 'pending_activation'));
    v_effective_plan_code := CASE
      WHEN v_sub.scheduled_plan_code IS NOT NULL
       AND v_sub.scheduled_plan_effective_at IS NOT NULL
       AND v_sub.scheduled_plan_effective_at <= now()
      THEN v_sub.scheduled_plan_code ELSE v_sub.plan_code END;
    SELECT * INTO v_plan FROM public.saas_plans WHERE code = v_effective_plan_code LIMIT 1;
    IF NOT FOUND THEN
      SELECT * INTO v_plan FROM public.saas_plans WHERE code = 'essencial' LIMIT 1;
    END IF;
  END IF;

  v_grace_days := greatest(0, coalesce(v_plan.grace_period_days, 5));
  IF v_sub.grace_until IS NOT NULL THEN
    v_grace_deadline := v_sub.grace_until;
  ELSIF v_sub.expires_at IS NOT NULL THEN
    v_grace_deadline := v_sub.expires_at + make_interval(days => v_grace_days);
  ELSE
    v_grace_deadline := NULL;
  END IF;

  IF v_raw_status IN ('suspended', 'suspenso', 'bloqueado', 'canceled', 'cancelado', 'inativo') THEN
    v_effective_status := 'suspended';
    v_can_write := false;
  ELSIF v_raw_status = 'trialing' THEN
    IF v_sub.trial_ends_at IS NOT NULL AND v_sub.trial_ends_at < now() THEN
      IF v_grace_deadline IS NOT NULL AND v_grace_deadline >= now() THEN
        v_effective_status := 'grace_period';
        v_can_write := true;
      ELSE
        v_effective_status := 'expired';
        v_can_write := false;
      END IF;
    ELSE
      v_effective_status := 'trialing';
      v_can_write := true;
    END IF;
  ELSIF v_raw_status IN ('active', 'ativo', 'past_due') THEN
    IF v_sub.expires_at IS NOT NULL AND v_sub.expires_at < now() THEN
      IF v_grace_deadline IS NOT NULL AND v_grace_deadline >= now() THEN
        v_effective_status := 'grace_period';
        v_can_write := true;
      ELSE
        v_effective_status := 'expired';
        v_can_write := false;
      END IF;
    ELSE
      v_effective_status := CASE WHEN v_raw_status = 'past_due' THEN 'grace_period' ELSE 'active' END;
      v_can_write := true;
    END IF;
  ELSIF v_raw_status = 'pending_activation' THEN
    IF v_sub.expires_at IS NOT NULL AND v_sub.expires_at < now() THEN
      v_effective_status := 'expired';
      v_can_write := false;
    ELSE
      v_effective_status := 'pending_activation';
      v_can_write := true;
    END IF;
  ELSE
    v_effective_status := 'suspended';
    v_can_write := false;
  END IF;

  SELECT count(*)::int INTO v_users_count
  FROM public.user_profiles up
  WHERE up.company_id = _company_id
    AND lower(coalesce(up.status, 'ativo')) = 'ativo';

  SELECT count(*)::int INTO v_registers_count
  FROM public.cash_registers cr
  WHERE cr.company_id = _company_id
    AND cr.active = true;

  IF to_regclass('public.company_branches') IS NOT NULL THEN
    EXECUTE 'SELECT greatest(1, count(*)::int) FROM public.company_branches WHERE company_id = $1 AND active = true'
      INTO v_branches_count
      USING _company_id;
  END IF;

  RETURN jsonb_build_object(
    'valid', true,
    'company_id', _company_id,
    'plan_code', coalesce(v_plan.code, v_effective_plan_code, 'essencial'),
    'plan_name', coalesce(v_plan.name, 'Essencial'),
    'scheduled_plan_code', v_sub.scheduled_plan_code,
    'scheduled_plan_effective_at', v_sub.scheduled_plan_effective_at,
    'raw_status', v_raw_status,
    'effective_status', v_effective_status,
    'can_write_operations', v_can_write,
    'can_read_and_export', true,
    'can_sync_offline_pending', true,
    'expires_at', v_sub.expires_at,
    'grace_until', v_grace_deadline,
    'grace_period_days', v_grace_days,
    'fiscal_included', false,
    'integrations_included', coalesce(v_plan.allowed_modules, '[]'::jsonb) @> '["integrations"]'::jsonb,
    'allowed_modules', coalesce(v_plan.allowed_modules, '["pdv","sales","products","cash","settings","team"]'::jsonb),
    'limits', jsonb_build_object(
      'max_users', coalesce(v_plan.max_users, 3),
      'current_users', v_users_count,
      'max_registers', coalesce(v_plan.max_registers, 1),
      'current_registers', v_registers_count,
      'max_branches', coalesce(v_plan.max_branches, 1),
      'current_branches', v_branches_count
    )
  );
END;
$$;
REVOKE ALL ON FUNCTION public.get_company_license_state(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_company_license_state(uuid) TO authenticated, service_role;
COMMENT ON FUNCTION public.get_company_license_state(uuid) IS
  'Estado canônico da licença; sessão autenticada só da empresa do perfil ativo ou superadmin Nexa (platform_staff nexa_admin); anon bloqueado; service_role/postgres internos permitidos (Rev9 §5.3).';
