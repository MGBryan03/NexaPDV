-- ==============================================================================
-- FASE 37.12 — Revisar Licenciamento e Assinaturas (Backend Enforcement)
-- ==============================================================================

-- 1. Evoluir saas_plans com limites contratuais explícitos (filiais, tolerância, integrações, módulos)
ALTER TABLE public.saas_plans
  ADD COLUMN IF NOT EXISTS max_branches integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS grace_period_days integer NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS integrations_included boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS allowed_modules jsonb NOT NULL DEFAULT '["pdv","products","purchases","sales","customers","cash","finance","reports"]'::jsonb;

-- Atualiza defaults coerentes nos planos existentes (preservando códigos customizados)
UPDATE public.saas_plans
SET
  integrations_included = CASE
    WHEN lower(code) IN ('pro', 'enterprise', 'premium', 'business') OR monthly_price >= 140 THEN true
    ELSE integrations_included
  END,
  max_branches = CASE
    WHEN lower(code) IN ('enterprise', 'premium') OR monthly_price >= 290 THEN greatest(max_branches, 5)
    WHEN lower(code) IN ('pro', 'business') OR monthly_price >= 140 THEN greatest(max_branches, 2)
    ELSE greatest(max_branches, 1)
  END,
  allowed_modules = (
    SELECT jsonb_agg(DISTINCT m)
    FROM unnest(
      ARRAY['pdv','products','purchases','sales','customers','cash','finance','reports','settings','team']
      || CASE WHEN fiscal_included THEN ARRAY['fiscal'] ELSE ARRAY[]::text[] END
      || CASE WHEN (integrations_included OR lower(code) IN ('pro', 'enterprise', 'premium', 'business') OR monthly_price >= 140)
              THEN ARRAY['integrations','omnichannel','api'] ELSE ARRAY[]::text[] END
    ) AS m
  );

-- 2. Função central que calcula o estado contratual e efetivo da licença da empresa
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
BEGIN
  IF _company_id IS NULL THEN
    RETURN jsonb_build_object(
      'valid', false,
      'effective_status', 'invalid_company',
      'can_write_operations', false,
      'can_read_and_export', false,
      'can_sync_offline_pending', false
    );
  END IF;

  SELECT * INTO v_sub FROM public.saas_subscriptions WHERE company_id = _company_id LIMIT 1;

  IF NOT FOUND THEN
    -- Empresa sem registro explícito assume plano essencial padrão
    SELECT * INTO v_plan FROM public.saas_plans WHERE code = 'essencial' LIMIT 1;
    v_raw_status := 'active';
  ELSE
    SELECT * INTO v_plan FROM public.saas_plans WHERE code = v_sub.plan_code LIMIT 1;
    v_raw_status := lower(coalesce(v_sub.status, 'pending_activation'));
  END IF;

  v_grace_days := greatest(0, coalesce(v_plan.grace_period_days, 5));

  IF v_sub.grace_until IS NOT NULL THEN
    v_grace_deadline := v_sub.grace_until;
  ELSIF v_sub.expires_at IS NOT NULL THEN
    v_grace_deadline := v_sub.expires_at + make_interval(days => v_grace_days);
  ELSE
    v_grace_deadline := NULL;
  END IF;

  -- Calcula estado efetivo considerando status, vencimento e período de tolerância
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
    -- Onboarding inicial: permite configuração básica, bloqueia após expiração se definida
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
    'plan_code', coalesce(v_plan.code, v_sub.plan_code, 'essencial'),
    'plan_name', coalesce(v_plan.name, 'Essencial'),
    'raw_status', v_raw_status,
    'effective_status', v_effective_status,
    'can_write_operations', v_can_write,
    'can_read_and_export', true,
    'can_sync_offline_pending', true,
    'expires_at', v_sub.expires_at,
    'grace_until', v_grace_deadline,
    'grace_period_days', v_grace_days,
    'fiscal_included', coalesce(v_plan.fiscal_included, false),
    'integrations_included', coalesce(v_plan.integrations_included, false),
    'allowed_modules', coalesce(v_plan.allowed_modules, '["pdv","products","purchases","sales","customers","cash","finance","reports"]'::jsonb),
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

-- 3. is_company_operational passa a considerar status + vencimento + período de tolerância
CREATE OR REPLACE FUNCTION public.is_company_operational(_company_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT coalesce((public.get_company_license_state(_company_id) ->> 'can_write_operations')::boolean, false);
$$;

-- 4. current_company_id mantém vínculo de leitura/exportação mesmo quando licença vence/suspende
-- (nunca apaga nem oculta os registros próprios do cliente)
CREATE OR REPLACE FUNCTION public.current_company_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT up.company_id
  FROM public.user_profiles up
  WHERE up.id = auth.uid()
    AND up.company_id IS NOT NULL
    AND lower(coalesce(up.status, 'pendente')) = 'ativo'
  LIMIT 1;
$$;

-- 5. Validação backend de módulo contratado (plano + situação da assinatura + habilitação)
CREATE OR REPLACE FUNCTION public.has_company_module(p_module text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_company_id uuid := public.current_company_id();
  v_state jsonb;
  v_enabled jsonb;
  v_allowed jsonb;
  v_mod text := lower(trim(coalesce(p_module, '')));
BEGIN
  IF v_company_id IS NULL OR v_mod = '' THEN
    RETURN false;
  END IF;

  v_state := public.get_company_license_state(v_company_id);
  IF NOT coalesce((v_state ->> 'can_write_operations')::boolean, false) THEN
    RETURN false;
  END IF;

  IF v_mod = 'fiscal' AND NOT coalesce((v_state ->> 'fiscal_included')::boolean, false) THEN
    RETURN false;
  END IF;

  IF v_mod IN ('integrations', 'api', 'omnichannel') AND NOT coalesce((v_state ->> 'integrations_included')::boolean, false) THEN
    RETURN false;
  END IF;

  SELECT c.enabled_modules INTO v_enabled FROM public.companies c WHERE c.id = v_company_id;
  v_allowed := coalesce(v_state -> 'allowed_modules', '[]'::jsonb);

  RETURN (
    coalesce(v_enabled, '[]'::jsonb) @> to_jsonb(ARRAY[v_mod])
    AND v_allowed @> to_jsonb(ARRAY[v_mod])
  );
END;
$$;

-- 6. Impedir que a empresa habilite módulos não incluídos no plano contratado
CREATE OR REPLACE FUNCTION public.enforce_company_plan_modules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_state jsonb;
  v_allowed jsonb;
  v_mod text;
BEGIN
  IF public.is_nexa_admin() OR auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF NEW.enabled_modules IS DISTINCT FROM OLD.enabled_modules THEN
    v_state := public.get_company_license_state(NEW.id);
    v_allowed := coalesce(v_state -> 'allowed_modules', '[]'::jsonb);

    FOR v_mod IN SELECT jsonb_array_elements_text(coalesce(NEW.enabled_modules, '[]'::jsonb))
    LOOP
      IF lower(v_mod) = 'fiscal' AND NOT coalesce((v_state ->> 'fiscal_included')::boolean, false) THEN
        RAISE EXCEPTION 'O módulo Fiscal não está incluído no plano contratado (%).', v_state ->> 'plan_name';
      END IF;
      IF lower(v_mod) IN ('integrations', 'api', 'omnichannel') AND NOT coalesce((v_state ->> 'integrations_included')::boolean, false) THEN
        RAISE EXCEPTION 'O módulo de Integrações/API não está incluído no plano contratado (%).', v_state ->> 'plan_name';
      END IF;
      IF NOT (v_allowed @> to_jsonb(ARRAY[lower(v_mod)])) THEN
        RAISE EXCEPTION 'O módulo "%" não faz parte do plano contratado (%).', v_mod, v_state ->> 'plan_name';
      END IF;
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_company_plan_modules ON public.companies;
CREATE TRIGGER trg_enforce_company_plan_modules
  BEFORE UPDATE ON public.companies
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_company_plan_modules();

-- 7. Limite contratual de Usuários (max_users)
CREATE OR REPLACE FUNCTION public.enforce_plan_user_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_state jsonb;
  v_max integer;
  v_current integer;
BEGIN
  IF public.is_nexa_admin() OR auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF NEW.company_id IS NULL OR lower(coalesce(NEW.status, 'pendente')) <> 'ativo' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.company_id = NEW.company_id AND lower(coalesce(OLD.status, '')) = 'ativo' THEN
    RETURN NEW;
  END IF;

  v_state := public.get_company_license_state(NEW.company_id);
  IF NOT coalesce((v_state ->> 'can_write_operations')::boolean, false) THEN
    RAISE EXCEPTION 'Licença vencida ou suspensa: não é possível ativar novos usuários.';
  END IF;

  v_max := coalesce((v_state -> 'limits' ->> 'max_users')::integer, 3);
  SELECT count(*)::int INTO v_current
  FROM public.user_profiles
  WHERE company_id = NEW.company_id
    AND lower(coalesce(status, 'pendente')) = 'ativo'
    AND id <> NEW.id;

  IF (v_current + 1) > v_max THEN
    RAISE EXCEPTION 'Limite contratual de usuários atingido (% de % no plano %). Faça upgrade para adicionar mais usuários.',
      v_current, v_max, v_state ->> 'plan_name';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_plan_user_limit ON public.user_profiles;
CREATE TRIGGER trg_enforce_plan_user_limit
  BEFORE INSERT OR UPDATE ON public.user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_plan_user_limit();

-- 8. Limite contratual de Terminais / Caixas (max_registers)
CREATE OR REPLACE FUNCTION public.enforce_plan_register_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_state jsonb;
  v_max integer;
  v_current integer;
BEGIN
  IF public.is_nexa_admin() OR auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF NEW.company_id IS NULL OR coalesce(NEW.active, true) = false THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.company_id = NEW.company_id AND coalesce(OLD.active, false) = true THEN
    RETURN NEW;
  END IF;

  v_state := public.get_company_license_state(NEW.company_id);
  IF NOT coalesce((v_state ->> 'can_write_operations')::boolean, false) THEN
    RAISE EXCEPTION 'Licença vencida ou suspensa: não é possível ativar novos terminais/caixas.';
  END IF;

  v_max := coalesce((v_state -> 'limits' ->> 'max_registers')::integer, 1);
  SELECT count(*)::int INTO v_current
  FROM public.cash_registers
  WHERE company_id = NEW.company_id
    AND active = true
    AND id <> NEW.id;

  IF (v_current + 1) > v_max THEN
    RAISE EXCEPTION 'Limite contratual de terminais/caixas atingido (% de % no plano %). Faça upgrade para adicionar mais PDVs.',
      v_current, v_max, v_state ->> 'plan_name';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_plan_register_limit ON public.cash_registers;
CREATE TRIGGER trg_enforce_plan_register_limit
  BEFORE INSERT OR UPDATE ON public.cash_registers
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_plan_register_limit();

-- 8B. Limite contratual de Filiais (max_branches, se company_branches existir)
CREATE OR REPLACE FUNCTION public.enforce_plan_branch_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_state jsonb;
  v_max integer;
  v_current integer;
BEGIN
  IF public.is_nexa_admin() OR auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF NEW.company_id IS NULL OR coalesce(NEW.active, true) = false THEN
    RETURN NEW;
  END IF;

  v_state := public.get_company_license_state(NEW.company_id);
  v_max := coalesce((v_state -> 'limits' ->> 'max_branches')::integer, 1);
  SELECT count(*)::int INTO v_current
  FROM public.company_branches
  WHERE company_id = NEW.company_id AND active = true AND id <> NEW.id;

  IF (v_current + 1) > v_max THEN
    RAISE EXCEPTION 'Limite contratual de filiais atingido (% de % no plano %).',
      v_current, v_max, v_state ->> 'plan_name';
  END IF;

  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF to_regclass('public.company_branches') IS NOT NULL THEN
    EXECUTE 'DROP TRIGGER IF EXISTS trg_enforce_plan_branch_limit ON public.company_branches';
    EXECUTE 'CREATE TRIGGER trg_enforce_plan_branch_limit BEFORE INSERT OR UPDATE ON ' || 'public.company_branches FOR EACH ROW EXECUTE FUNCTION public.enforce_plan_branch_limit()';
  END IF;
END $$;

-- 9. Bloqueio de novas operações quando assinatura vence/suspende, preservando:
--    a) Leitura e exportação de dados (SELECT nunca é bloqueado)
--    b) Reconciliação de vendas pendentes feitas offline (synced_from_offline = true ou client_operation_id IS NOT NULL)
CREATE OR REPLACE FUNCTION public.enforce_active_license_for_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_company_id uuid;
  v_state jsonb;
  v_is_offline_sync boolean := false;
BEGIN
  IF public.is_nexa_admin() OR auth.role() = 'service_role' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  v_company_id := COALESCE(
    NULLIF(to_jsonb(NEW) ->> 'company_id', '')::uuid,
    NULLIF(to_jsonb(OLD) ->> 'company_id', '')::uuid
  );

  IF v_company_id IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_TABLE_NAME = 'sales' AND TG_OP = 'INSERT' THEN
    IF coalesce((to_jsonb(NEW) ->> 'synced_from_offline')::boolean, false) = true
       OR NULLIF(to_jsonb(NEW) ->> 'client_operation_id', '') IS NOT NULL THEN
      v_is_offline_sync := true;
    END IF;
  ELSIF TG_TABLE_NAME = 'sale_items' AND TG_OP = 'INSERT' THEN
    IF EXISTS (
      SELECT 1 FROM public.sales s
      WHERE s.id = (to_jsonb(NEW) ->> 'sale_id')::uuid
        AND (s.synced_from_offline = true OR s.client_operation_id IS NOT NULL)
    ) THEN
      v_is_offline_sync := true;
    END IF;
  END IF;

  IF v_is_offline_sync THEN
    RETURN NEW;
  END IF;

  v_state := public.get_company_license_state(v_company_id);
  IF NOT coalesce((v_state ->> 'can_write_operations')::boolean, false) THEN
    RAISE EXCEPTION 'Licença %: novas operações estão bloqueadas. Seus dados estão preservados para consulta e exportação; regularize a assinatura para reativar.',
      coalesce(v_state ->> 'effective_status', 'suspensa');
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['sales', 'sale_items', 'products', 'customers', 'cash_sessions', 'financial_entries', 'fiscal_documents']
  LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS trg_enforce_active_license_write ON public.%I;', t);
      EXECUTE format(
        'CREATE TRIGGER trg_enforce_active_license_write BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.enforce_active_license_for_write();',
        t
      );
    END IF;
  END LOOP;
END $$;

-- 10. Validação backend de permissões de integrações / API
CREATE OR REPLACE FUNCTION public.validate_integration_license(_company_id uuid, _required_scope text DEFAULT 'integrations')
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_state jsonb := public.get_company_license_state(_company_id);
  v_can_write boolean := coalesce((v_state ->> 'can_write_operations')::boolean, false);
  v_integrations boolean := coalesce((v_state ->> 'integrations_included')::boolean, false);
BEGIN
  IF NOT v_can_write THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', 'Assinatura vencida ou suspensa.',
      'effective_status', v_state ->> 'effective_status'
    );
  END IF;

  IF NOT v_integrations THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', format('Integrações e API externa não estão incluídas no plano %s.', v_state ->> 'plan_name'),
      'plan_code', v_state ->> 'plan_code'
    );
  END IF;

  RETURN jsonb_build_object(
    'allowed', true,
    'effective_status', v_state ->> 'effective_status',
    'plan_code', v_state ->> 'plan_code'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_company_license_state(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.validate_integration_license(uuid, text) TO authenticated, service_role;
