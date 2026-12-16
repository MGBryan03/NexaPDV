-- Status de licença canônico (16/12/2026, print do Miguel no
-- Superadmin: formulário "Ativo" x badge "Pendente" na mesma
-- empresa "Estabelecimento Homologacao E2E").
--
-- Causa raiz: saas_subscriptions.status é texto livre sem CHECK e o
-- banco reconhece mais estados que o front (trialing + aliases
-- ativo/suspenso/bloqueado/cancelado/inativo em
-- get_company_license_state). Valor fora do enum de 4 do front caía
-- no fallback "Pendente" da lista e o <select> sem opção
-- correspondente exibia a primeira opção, "Ativo".
--
-- Correção em camadas (front: src/lib/subscription-state.ts,
-- resolveLicenseState espelhando get_company_license_state):
-- 1. normaliza aliases conhecidos já gravados;
-- 2. CHECK NOT VALID com o conjunto canônico: escrita nova/atualizada
--    fora do conjunto é recusada, linha legada desconhecida não
--    trava a migration e continua visível como "desconhecido" no
--    front até o superadmin escolher um status canônico;
-- 3. superadmin_update_subscription valida o status;
-- 4. superadmin_get_overview devolve trial_ends_at/grace_until/
--    grace_period_days para o front derivar o estado efetivo igual
--    ao banco (antes só status+expires_at: trialing/tolerância
--    eram impossíveis de exibir certo na lista).
-- NÃO aplicar no oficial sem inventário/backup/homologação.

-- 1. Aliases conhecidos -> canônico (mesma tabela do SQL de licença).
UPDATE public.saas_subscriptions
   SET status = CASE lower(trim(status))
                  WHEN 'ativo' THEN 'active'
                  WHEN 'suspenso' THEN 'suspended'
                  WHEN 'bloqueado' THEN 'suspended'
                  WHEN 'canceled' THEN 'suspended'
                  WHEN 'cancelled' THEN 'suspended'
                  WHEN 'cancelado' THEN 'suspended'
                  WHEN 'inativo' THEN 'suspended'
                  ELSE lower(trim(status))
                END,
       updated_at = now()
 WHERE status IS DISTINCT FROM CASE lower(trim(status))
                  WHEN 'ativo' THEN 'active'
                  WHEN 'suspenso' THEN 'suspended'
                  WHEN 'bloqueado' THEN 'suspended'
                  WHEN 'canceled' THEN 'suspended'
                  WHEN 'cancelled' THEN 'suspended'
                  WHEN 'cancelado' THEN 'suspended'
                  WHEN 'inativo' THEN 'suspended'
                  ELSE lower(trim(status))
                END;

-- 2. Conjunto canônico para escritas futuras (legado desconhecido
--    permanece legível e sinalizado, sem mascarar).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'saas_subscriptions_status_canonical'
       AND conrelid = 'public.saas_subscriptions'::regclass
  ) THEN
    ALTER TABLE public.saas_subscriptions
      ADD CONSTRAINT saas_subscriptions_status_canonical
      CHECK (status IN ('active', 'pending_activation', 'trialing', 'past_due', 'suspended'))
      NOT VALID;
  END IF;
END $$;

COMMENT ON CONSTRAINT saas_subscriptions_status_canonical ON public.saas_subscriptions IS
  'Status canônico da licença; NOT VALID preserva legado desconhecido visível no Superadmin até correção explícita.';

-- 3. Uma assinatura por empresa é o modelo canônico, mas o único
--    índice das migrations é PARCIAL (status vigente/pendente):
--    ON CONFLICT (company_id) das RPCs não casa com índice parcial
--    e quebra em banco novo (provado em PGlite); no dev funciona por
--    constraint fora das migrations (drift). Correção: RPCs abaixo
--    não dependem de ON CONFLICT, a leitura escolhe a linha
--    canônica com precedência determinística (vigente > aguardando
--    > suspensa > desconhecida, depois updated_at mais recente) e o
--    índice único total é criado quando não há duplicadas; havendo,
--    a migration avisa em vez de apagar dado em silêncio.
DO $$
DECLARE
  v_dupes integer;
BEGIN
  SELECT count(*) INTO v_dupes FROM (
    SELECT company_id FROM public.saas_subscriptions
     GROUP BY company_id HAVING count(*) > 1
  ) d;
  IF v_dupes = 0 THEN
    CREATE UNIQUE INDEX IF NOT EXISTS uq_saas_subscriptions_company_id
      ON public.saas_subscriptions (company_id);
  ELSE
    RAISE WARNING 'saas_subscriptions: % empresa(s) com mais de uma assinatura; índice único total NÃO criado, resolver duplicadas antes de validar', v_dupes;
  END IF;
END $$;

-- 4. Overview com os campos do estado efetivo e linha canônica.
CREATE OR REPLACE FUNCTION public.superadmin_get_overview()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_role text := public.get_platform_role();
  v_companies jsonb;
  v_plans jsonb;
  v_announcements jsonb;
  v_logs jsonb;
  v_audits jsonb;
  v_sessions jsonb;
BEGIN
  IF v_role IS NULL THEN RAISE EXCEPTION 'Acesso negado.'; END IF;

  INSERT INTO public.saas_subscriptions (company_id, plan_code, status)
  SELECT c.id, 'essencial', 'active' FROM public.companies c
  WHERE NOT EXISTS (SELECT 1 FROM public.saas_subscriptions s WHERE s.company_id = c.id);

  SELECT coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_companies
  FROM (
    SELECT
      c.id, c.name, c.created_at, s.plan_code,
      coalesce(p.name, 'Essencial') AS plan_name,
      coalesce(p.monthly_price, 0) AS monthly_price,
      s.status, s.expires_at, s.trial_ends_at, s.grace_until,
      p.grace_period_days, s.notes,
      CASE WHEN active_sess.id IS NOT NULL THEN s.owner_name ELSE public.mask_pii_value(s.owner_name, 'name') END AS owner_name,
      CASE WHEN active_sess.id IS NOT NULL THEN s.owner_document ELSE public.mask_pii_value(s.owner_document, 'doc') END AS owner_document,
      CASE WHEN active_sess.id IS NOT NULL THEN s.owner_phone ELSE public.mask_pii_value(s.owner_phone, 'phone') END AS owner_phone,
      CASE WHEN active_sess.id IS NOT NULL THEN s.owner_email ELSE public.mask_pii_value(s.owner_email, 'email') END AS owner_email,
      CASE WHEN active_sess.id IS NOT NULL THEN s.contract_address ELSE public.mask_pii_value(s.contract_address, 'address') END AS contract_address,
      (active_sess.id IS NOT NULL) AS pii_unlocked,
      active_sess.expires_at AS support_session_expires_at,
      s.app_version, s.last_seen_at,
      (SELECT count(*) FROM public.user_profiles up WHERE up.company_id = c.id) AS members_count,
      (SELECT count(*) FROM public.sales sl WHERE sl.company_id = c.id) AS sales_count
    FROM public.companies c
    LEFT JOIN LATERAL (
      SELECT * FROM public.saas_subscriptions sx
       WHERE sx.company_id = c.id
       ORDER BY CASE lower(trim(sx.status))
                  WHEN 'active' THEN 0 WHEN 'ativo' THEN 0
                  WHEN 'trialing' THEN 0 WHEN 'past_due' THEN 0
                  WHEN 'pending_activation' THEN 1
                  WHEN 'suspended' THEN 2 WHEN 'suspenso' THEN 2
                  WHEN 'bloqueado' THEN 2 WHEN 'canceled' THEN 2
                  WHEN 'cancelled' THEN 2 WHEN 'cancelado' THEN 2
                  WHEN 'inativo' THEN 2
                  ELSE 3
                END,
                sx.updated_at DESC NULLS LAST, sx.id
       LIMIT 1
    ) s ON true
    LEFT JOIN public.saas_plans p ON p.code = s.plan_code
    LEFT JOIN LATERAL (
      SELECT id, expires_at FROM public.support_access_sessions sas
      WHERE sas.staff_user_id = auth.uid() AND sas.company_id = c.id
        AND sas.revoked_at IS NULL AND sas.expires_at > now() AND 'view_pii' = ANY(sas.permissions)
      ORDER BY sas.expires_at DESC LIMIT 1
    ) active_sess ON true
    ORDER BY c.created_at DESC
  ) t;

  SELECT coalesce(jsonb_agg(row_to_json(p) ORDER BY p.monthly_price ASC), '[]'::jsonb) INTO v_plans FROM public.saas_plans p;
  SELECT coalesce(jsonb_agg(row_to_json(a) ORDER BY a.created_at DESC), '[]'::jsonb) INTO v_announcements FROM public.saas_announcements a;
  SELECT coalesce(jsonb_agg(row_to_json(l) ORDER BY l.created_at DESC), '[]'::jsonb) INTO v_logs FROM (SELECT * FROM public.saas_system_logs ORDER BY created_at DESC LIMIT 50) l;
  SELECT coalesce(jsonb_agg(row_to_json(au) ORDER BY au.created_at DESC), '[]'::jsonb) INTO v_audits FROM (SELECT * FROM public.superadmin_audit_logs ORDER BY created_at DESC LIMIT 80) au;
  SELECT coalesce(jsonb_agg(row_to_json(ss) ORDER BY ss.created_at DESC), '[]'::jsonb) INTO v_sessions FROM (
    SELECT sas.*, c.name AS company_name FROM public.support_access_sessions sas
    LEFT JOIN public.companies c ON c.id = sas.company_id
    WHERE sas.staff_user_id = auth.uid() OR v_role = 'nexa_admin'
    ORDER BY sas.created_at DESC LIMIT 30
  ) ss;

  RETURN jsonb_build_object(
    'platform_role', v_role, 'aal', coalesce(auth.jwt() ->> 'aal', 'aal1'),
    'companies', v_companies, 'plans', v_plans, 'announcements', v_announcements,
    'logs', v_logs, 'audits', v_audits, 'support_sessions', v_sessions
  );
END;
$$;

-- 5. Escrita do superadmin só aceita status canônico, sem ON CONFLICT.
CREATE OR REPLACE FUNCTION public.superadmin_update_subscription(
  _company_id uuid, _status text, _plan_code text, _expires_at timestamptz, _notes text, _justification text,
  _owner_name text DEFAULT NULL, _owner_document text DEFAULT NULL, _owner_phone text DEFAULT NULL,
  _owner_email text DEFAULT NULL, _contract_address text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_prev public.saas_subscriptions%ROWTYPE;
BEGIN
  -- Status canônico único (16/12/2026): a RPC não grava mais valor
  -- fora do conjunto que front/banco sabem exibir e aplicar.
  IF lower(trim(coalesce(_status, ''))) NOT IN
       ('active', 'pending_activation', 'trialing', 'past_due', 'suspended') THEN
    RAISE EXCEPTION 'Status de licença fora do conjunto canônico: %', coalesce(_status, '(vazio)');
  END IF;
  _status := lower(trim(_status));
  IF NOT public.is_nexa_admin() THEN
    RAISE EXCEPTION 'Apenas Administrador Nexa pode alterar planos, ativações, renovações ou suspensões.';
  END IF;
  IF length(trim(coalesce(_justification, ''))) < 10 THEN
    RAISE EXCEPTION 'Justificativa obrigatória (mínimo 10 caracteres) para auditoria.';
  END IF;

  SELECT * INTO v_prev FROM public.saas_subscriptions WHERE company_id = _company_id;

  UPDATE public.saas_subscriptions SET
    plan_code = coalesce(_plan_code, plan_code), status = _status, expires_at = _expires_at, notes = _notes,
    owner_name = COALESCE(nullif(trim(coalesce(_owner_name, '')), ''), owner_name),
    owner_document = COALESCE(nullif(trim(coalesce(_owner_document, '')), ''), owner_document),
    owner_phone = COALESCE(nullif(trim(coalesce(_owner_phone, '')), ''), owner_phone),
    owner_email = COALESCE(nullif(trim(coalesce(_owner_email, '')), ''), owner_email),
    contract_address = COALESCE(nullif(trim(coalesce(_contract_address, '')), ''), contract_address),
    updated_at = now()
  WHERE id = (
    SELECT id FROM public.saas_subscriptions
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
     LIMIT 1
  );

  IF NOT FOUND THEN
    INSERT INTO public.saas_subscriptions (
      company_id, plan_code, status, expires_at, notes, owner_name, owner_document, owner_phone, owner_email, contract_address, updated_at
    ) VALUES (
      _company_id, coalesce(_plan_code, 'essencial'), _status, _expires_at, _notes,
      nullif(trim(coalesce(_owner_name, '')), ''), nullif(trim(coalesce(_owner_document, '')), ''),
      nullif(trim(coalesce(_owner_phone, '')), ''), nullif(trim(coalesce(_owner_email, '')), ''),
      nullif(trim(coalesce(_contract_address, '')), ''), now()
    );
  END IF;

  INSERT INTO public.superadmin_audit_logs (
    admin_user_id, admin_email, target_company_id, action, justification, metadata
  ) VALUES (
    auth.uid(), coalesce(auth.jwt() ->> 'email', 'nexa_admin'), _company_id, 'UPDATE_SUBSCRIPTION_' || upper(_status), trim(_justification),
    jsonb_build_object('previous_status', v_prev.status, 'new_status', _status, 'previous_plan', v_prev.plan_code, 'new_plan', _plan_code, 'previous_expires_at', v_prev.expires_at, 'new_expires_at', _expires_at)
  );
END;
$$;

-- 6. Estado da licença lê a mesma linha canônica (antes LIMIT 1
--    sem ordem: duplicada legada podia divergir da lista).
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

  -- Linha canônica determinística se houver duplicadas legadas:
  -- vigente > aguardando > suspensa > desconhecida, mais recente.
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
    -- Fiscal fora de todos os planos até homologação (15/12/2026).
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
