-- Etapa 37.11: Proteção do Super Admin, Segregação Plataforma vs Tenant, MFA, Minimização PII e Sessões de Suporte Auditadas

-- 1. Tabela dedicada da equipe da plataforma Nexa (separada dos perfis de estabelecimento)
CREATE TABLE IF NOT EXISTS public.platform_staff (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  platform_role text NOT NULL CHECK (platform_role IN ('nexa_admin', 'nexa_support')),
  mfa_enforced boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  notes text,
  granted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.platform_staff ENABLE ROW LEVEL SECURITY;

-- Backfill seguro dos superadmins existentes para 'nexa_admin'
INSERT INTO public.platform_staff (user_id, platform_role, active, notes)
SELECT id, 'nexa_admin', true, 'Migrado automaticamente da Etapa 37.11'
FROM public.user_profiles
WHERE is_superadmin = true
ON CONFLICT (user_id) DO NOTHING;

-- Impede escalonamento de privilégio via user_profiles.is_superadmin
CREATE OR REPLACE FUNCTION public.prevent_superadmin_flag_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF coalesce(NEW.is_superadmin, false) IS DISTINCT FROM coalesce(OLD.is_superadmin, false) THEN
    IF auth.role() <> 'service_role' AND NOT EXISTS (
      SELECT 1 FROM public.platform_staff
      WHERE user_id = auth.uid() AND platform_role = 'nexa_admin' AND active = true
    ) THEN
      RAISE EXCEPTION 'Alteração de privilégio de plataforma bloqueada.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_superadmin_escalation ON public.user_profiles;
CREATE TRIGGER trg_prevent_superadmin_escalation
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_superadmin_flag_escalation();

-- 2. Funções de verificação de papel da plataforma
CREATE OR REPLACE FUNCTION public.get_platform_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT COALESCE(
    (SELECT platform_role FROM public.platform_staff WHERE user_id = auth.uid() AND active = true LIMIT 1),
    (SELECT CASE WHEN is_superadmin THEN 'nexa_admin' ELSE NULL END FROM public.user_profiles WHERE id = auth.uid() LIMIT 1)
  );
$$;

CREATE OR REPLACE FUNCTION public.is_nexa_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT public.get_platform_role() = 'nexa_admin';
$$;

CREATE OR REPLACE FUNCTION public.is_nexa_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT public.get_platform_role() IN ('nexa_admin', 'nexa_support');
$$;

CREATE OR REPLACE FUNCTION public.is_superadmin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT public.is_nexa_admin();
$$;

-- Policies restritivas em platform_staff
DROP POLICY IF EXISTS "platform_staff_select_own_or_admin" ON public.platform_staff;
CREATE POLICY "platform_staff_select_own_or_admin"
  ON public.platform_staff FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_nexa_admin());

-- 3. Tabela de Sessões de Suporte Temporárias (com motivo, prazo e permissões específicas)
CREATE TABLE IF NOT EXISTS public.support_access_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  staff_email text NOT NULL,
  staff_role text NOT NULL CHECK (staff_role IN ('nexa_admin', 'nexa_support')),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (length(trim(reason)) >= 15),
  permissions text[] NOT NULL DEFAULT ARRAY['diagnostics']::text[],
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_sessions_staff_active
  ON public.support_access_sessions (staff_user_id, company_id, expires_at DESC)
  WHERE revoked_at IS NULL;

ALTER TABLE public.support_access_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "support_sessions_staff_read" ON public.support_access_sessions;
CREATE POLICY "support_sessions_staff_read"
  ON public.support_access_sessions FOR SELECT TO authenticated
  USING (staff_user_id = auth.uid() OR public.is_nexa_admin());

-- Helper interno para mascarar PII quando não há sessão de suporte ativa
CREATE OR REPLACE FUNCTION public.mask_pii_value(_val text, _kind text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v text := trim(coalesce(_val, ''));
BEGIN
  IF v = '' THEN RETURN NULL; END IF;
  IF _kind = 'email' AND position('@' IN v) > 2 THEN
    RETURN left(v, 2) || '***@' || split_part(v, '@', 2);
  ELSIF _kind = 'phone' AND length(v) >= 6 THEN
    RETURN left(v, 4) || '****' || right(v, 2);
  ELSIF _kind = 'doc' AND length(v) >= 5 THEN
    RETURN '***.' || substr(v, 4, 3) || '.***-' || right(v, 2);
  ELSE
    RETURN '[Protegido — requer sessão de suporte]';
  END IF;
END;
$$;

-- 4. Verificação de contexto administrativo + MFA (AAL2) + registro de acesso
CREATE OR REPLACE FUNCTION public.superadmin_verify_access(_record_audit boolean DEFAULT true)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_role text := public.get_platform_role();
  v_aal text := coalesce(auth.jwt() ->> 'aal', 'aal1');
  v_mfa_enforced boolean := false;
  v_tenant_company_id uuid;
BEGIN
  IF v_role IS NULL THEN
    RAISE EXCEPTION 'Acesso restrito à equipe autorizada da plataforma Nexa.';
  END IF;

  SELECT coalesce(mfa_enforced, false) INTO v_mfa_enforced
  FROM public.platform_staff WHERE user_id = auth.uid() AND active = true;

  SELECT company_id INTO v_tenant_company_id
  FROM public.user_profiles WHERE id = auth.uid();

  IF v_mfa_enforced AND v_aal <> 'aal2' THEN
    RAISE EXCEPTION 'Autenticação em dois fatores (MFA/AAL2) obrigatória para este administrador.';
  END IF;

  IF _record_audit THEN
    INSERT INTO public.superadmin_audit_logs (
      admin_user_id, admin_email, target_company_id, action, justification, metadata
    ) VALUES (
      auth.uid(),
      coalesce(auth.jwt() ->> 'email', v_role),
      NULL,
      'ADMIN_PORTAL_ACCESS',
      'Acesso autenticado ao console administrativo Nexa',
      jsonb_build_object('platform_role', v_role, 'aal', v_aal, 'has_tenant_binding', v_tenant_company_id IS NOT NULL)
    );
  END IF;

  RETURN jsonb_build_object(
    'platform_role', v_role,
    'aal', v_aal,
    'mfa_verified', v_aal = 'aal2',
    'mfa_enforced', v_mfa_enforced,
    'has_tenant_binding', v_tenant_company_id IS NOT NULL
  );
END;
$$;

-- 5. Overview com PII mascarado por padrão (revelado apenas com sessão de suporte ativa)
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
  WHERE NOT EXISTS (SELECT 1 FROM public.saas_subscriptions s WHERE s.company_id = c.id)
  ON CONFLICT (company_id) DO NOTHING;

  SELECT coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_companies
  FROM (
    SELECT
      c.id, c.name, c.created_at, s.plan_code,
      coalesce(p.name, 'Essencial') AS plan_name,
      coalesce(p.monthly_price, 0) AS monthly_price,
      s.status, s.expires_at, s.notes,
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
    LEFT JOIN public.saas_subscriptions s ON s.company_id = c.id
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

-- 6. Iniciar e revogar Sessão de Suporte Temporária com motivo, prazo e escopo específico
CREATE OR REPLACE FUNCTION public.request_support_access_session(
  _company_id uuid,
  _reason text,
  _permissions text[] DEFAULT ARRAY['diagnostics', 'view_pii']::text[],
  _duration_minutes integer DEFAULT 30
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_role text := public.get_platform_role();
  v_allowed_perms text[] := ARRAY['diagnostics', 'view_pii', 'view_members', 'billing_support'];
  v_clean_perms text[];
  v_mins integer := greatest(15, least(120, coalesce(_duration_minutes, 30)));
  v_session public.support_access_sessions%ROWTYPE;
BEGIN
  IF v_role IS NULL THEN RAISE EXCEPTION 'Acesso negado.'; END IF;
  IF length(trim(coalesce(_reason, ''))) < 15 THEN
    RAISE EXCEPTION 'Informe um motivo detalhado (mínimo 15 caracteres) para abrir acesso de suporte.';
  END IF;

  SELECT coalesce(array_agg(p), ARRAY['diagnostics']::text[]) INTO v_clean_perms
  FROM unnest(coalesce(_permissions, ARRAY['diagnostics']::text[])) p
  WHERE p = ANY(v_allowed_perms);

  IF array_length(v_clean_perms, 1) IS NULL THEN v_clean_perms := ARRAY['diagnostics']::text[]; END IF;

  INSERT INTO public.support_access_sessions (
    staff_user_id, staff_email, staff_role, company_id, reason, permissions, expires_at
  ) VALUES (
    auth.uid(), coalesce(auth.jwt() ->> 'email', v_role), v_role, _company_id,
    trim(_reason), v_clean_perms, now() + make_interval(mins => v_mins)
  ) RETURNING * INTO v_session;

  INSERT INTO public.superadmin_audit_logs (
    admin_user_id, admin_email, target_company_id, action, justification, metadata
  ) VALUES (
    auth.uid(), coalesce(auth.jwt() ->> 'email', v_role), _company_id, 'START_SUPPORT_SESSION', trim(_reason),
    jsonb_build_object('session_id', v_session.id, 'staff_role', v_role, 'permissions', v_clean_perms, 'duration_minutes', v_mins, 'expires_at', v_session.expires_at)
  );

  RETURN row_to_json(v_session)::jsonb;
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_support_access_session(_session_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_role text := public.get_platform_role();
  v_sess public.support_access_sessions%ROWTYPE;
BEGIN
  IF v_role IS NULL THEN RAISE EXCEPTION 'Acesso negado.'; END IF;
  SELECT * INTO v_sess FROM public.support_access_sessions WHERE id = _session_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Sessão de suporte não encontrada.'; END IF;
  IF v_sess.staff_user_id <> auth.uid() AND v_role <> 'nexa_admin' THEN
    RAISE EXCEPTION 'Sem permissão para encerrar esta sessão de suporte.';
  END IF;

  UPDATE public.support_access_sessions SET revoked_at = now() WHERE id = _session_id AND revoked_at IS NULL;

  INSERT INTO public.superadmin_audit_logs (
    admin_user_id, admin_email, target_company_id, action, justification, metadata
  ) VALUES (
    auth.uid(), coalesce(auth.jwt() ->> 'email', v_role), v_sess.company_id, 'REVOKE_SUPPORT_SESSION',
    'Encerramento antecipado de sessão de suporte', jsonb_build_object('session_id', _session_id, 'staff_role', v_role)
  );
END;
$$;

-- 7. Inspeção da empresa exige Sessão de Suporte ativa
CREATE OR REPLACE FUNCTION public.superadmin_inspect_company(_company_id uuid, _justification text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_role text := public.get_platform_role();
  v_sess public.support_access_sessions%ROWTYPE;
  v_company jsonb;
  v_members jsonb := '[]'::jsonb;
BEGIN
  IF v_role IS NULL THEN RAISE EXCEPTION 'Acesso negado.'; END IF;
  IF length(trim(coalesce(_justification, ''))) < 15 THEN
    RAISE EXCEPTION 'Informe uma justificativa detalhada (mínimo 15 caracteres) antes de acessar dados do cliente.';
  END IF;

  SELECT * INTO v_sess FROM public.support_access_sessions
  WHERE staff_user_id = auth.uid() AND company_id = _company_id AND revoked_at IS NULL AND expires_at > now()
  ORDER BY expires_at DESC LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Inicie uma Sessão de Suporte temporária com motivo e prazo antes de inspecionar dados do cliente.';
  END IF;

  SELECT jsonb_build_object(
    'id', c.id, 'name', c.name, 'created_at', c.created_at,
    'cnpj', CASE WHEN 'view_pii' = ANY(v_sess.permissions) THEN c.cnpj ELSE public.mask_pii_value(c.cnpj, 'doc') END
  ) INTO v_company FROM public.companies c WHERE c.id = _company_id;

  IF 'view_members' = ANY(v_sess.permissions) OR 'view_pii' = ANY(v_sess.permissions) THEN
    SELECT coalesce(jsonb_agg(row_to_json(m)), '[]'::jsonb) INTO v_members FROM (
      SELECT id AS user_id, full_name, role, status, created_at,
        CASE WHEN 'view_pii' = ANY(v_sess.permissions) THEN email ELSE public.mask_pii_value(email, 'email') END AS email
      FROM public.user_profiles WHERE company_id = _company_id
    ) m;
  END IF;

  INSERT INTO public.superadmin_audit_logs (
    admin_user_id, admin_email, target_company_id, action, justification, metadata
  ) VALUES (
    auth.uid(), coalesce(auth.jwt() ->> 'email', v_role), _company_id, 'INSPECT_COMPANY_DATA', trim(_justification),
    jsonb_build_object('session_id', v_sess.id, 'permissions', v_sess.permissions, 'expires_at', v_sess.expires_at)
  );

  RETURN jsonb_build_object('company', v_company, 'members', v_members,
    'support_session', jsonb_build_object('id', v_sess.id, 'permissions', v_sess.permissions, 'expires_at', v_sess.expires_at));
END;
$$;

-- 8. Assinaturas e planos exclusivos de Administrador Nexa com diff completo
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
  IF NOT public.is_nexa_admin() THEN
    RAISE EXCEPTION 'Apenas Administrador Nexa pode alterar planos, ativações, renovações ou suspensões.';
  END IF;
  IF length(trim(coalesce(_justification, ''))) < 10 THEN
    RAISE EXCEPTION 'Justificativa obrigatória (mínimo 10 caracteres) para auditoria.';
  END IF;

  SELECT * INTO v_prev FROM public.saas_subscriptions WHERE company_id = _company_id;

  INSERT INTO public.saas_subscriptions (
    company_id, plan_code, status, expires_at, notes, owner_name, owner_document, owner_phone, owner_email, contract_address, updated_at
  ) VALUES (
    _company_id, coalesce(_plan_code, 'essencial'), _status, _expires_at, _notes,
    nullif(trim(coalesce(_owner_name, '')), ''), nullif(trim(coalesce(_owner_document, '')), ''),
    nullif(trim(coalesce(_owner_phone, '')), ''), nullif(trim(coalesce(_owner_email, '')), ''),
    nullif(trim(coalesce(_contract_address, '')), ''), now()
  ) ON CONFLICT (company_id) DO UPDATE SET
    plan_code = coalesce(_plan_code, saas_subscriptions.plan_code), status = _status, expires_at = _expires_at, notes = _notes,
    owner_name = COALESCE(nullif(trim(coalesce(_owner_name, '')), ''), saas_subscriptions.owner_name),
    owner_document = COALESCE(nullif(trim(coalesce(_owner_document, '')), ''), saas_subscriptions.owner_document),
    owner_phone = COALESCE(nullif(trim(coalesce(_owner_phone, '')), ''), saas_subscriptions.owner_phone),
    owner_email = COALESCE(nullif(trim(coalesce(_owner_email, '')), ''), saas_subscriptions.owner_email),
    contract_address = COALESCE(nullif(trim(coalesce(_contract_address, '')), ''), saas_subscriptions.contract_address),
    updated_at = now();

  INSERT INTO public.superadmin_audit_logs (
    admin_user_id, admin_email, target_company_id, action, justification, metadata
  ) VALUES (
    auth.uid(), coalesce(auth.jwt() ->> 'email', 'nexa_admin'), _company_id, 'UPDATE_SUBSCRIPTION_' || upper(_status), trim(_justification),
    jsonb_build_object('previous_status', v_prev.status, 'new_status', _status, 'previous_plan', v_prev.plan_code, 'new_plan', _plan_code, 'previous_expires_at', v_prev.expires_at, 'new_expires_at', _expires_at)
  );
END;
$$;

-- 9. Auditoria automática de mudanças em saas_plans e saas_billing_settings
CREATE OR REPLACE FUNCTION public.audit_saas_config_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    INSERT INTO public.superadmin_audit_logs (admin_user_id, admin_email, target_company_id, action, justification, metadata)
    VALUES (auth.uid(), coalesce(auth.jwt() ->> 'email', 'nexa_admin'), NULL,
      'CONFIG_CHANGE_' || upper(TG_TABLE_NAME) || '_' || upper(TG_OP),
      'Alteração de configuração da plataforma (' || TG_TABLE_NAME || ')',
      jsonb_build_object('table', TG_TABLE_NAME, 'operation', TG_OP, 'record_id', COALESCE(to_jsonb(NEW) ->> 'id', to_jsonb(OLD) ->> 'id')));
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_saas_plans ON public.saas_plans;
CREATE TRIGGER trg_audit_saas_plans AFTER INSERT OR UPDATE OR DELETE ON public.saas_plans FOR EACH ROW EXECUTE FUNCTION public.audit_saas_config_changes();

DROP TRIGGER IF EXISTS trg_audit_saas_billing_settings ON public.saas_billing_settings;
CREATE TRIGGER trg_audit_saas_billing_settings AFTER INSERT OR UPDATE OR DELETE ON public.saas_billing_settings FOR EACH ROW EXECUTE FUNCTION public.audit_saas_config_changes();

GRANT EXECUTE ON FUNCTION public.get_platform_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_nexa_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_nexa_staff() TO authenticated;
GRANT EXECUTE ON FUNCTION public.superadmin_verify_access(boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_support_access_session(uuid, text, text[], integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_support_access_session(uuid) TO authenticated;
