-- Auditoria Revisão 3 §10-A (15/12/2026, ordem do Miguel) — ajustes
-- de código 1–6 no banco (7 = check-env/release, 8 = CI, fora daqui).
-- Escopo v1.20.0 congelado: só correções de segurança/bloqueios.
--
-- §6.1 CRÍTICA: promoção automática de Super Admin por e-mail removida
-- (trg_promote_official_superadmin). Autoridade única =
-- platform_staff (UUID autenticado + platform_role nexa_admin +
-- active), concedida por operação administrativa controlada.
-- E-mail é contato, não autorização. user_profiles.is_superadmin
-- vira ESPELHO derivado de platform_staff (trigger força o valor;
-- ninguém concede privilégio escrevendo na flag) para leitores
-- legados enxergarem a verdade — revogar em platform_staff remove
-- os privilégios de verdade, inclusive no espelho.
-- §6.2 CRÍTICA: provision_default_company_roles restrita ao processo
-- interno de criação de empresa ou admin autorizado daquela empresa
-- (EXECUTE revogado de authenticated; list_company_roles, SECURITY
-- DEFINER do dono, continua semeando a própria empresa).
-- §6.3/§6.4 offline: checkout real reconcilia venda legítima
-- anterior ao vencimento/suspensão/renovação; renovação marca a
-- autorização anterior como SUPERSEDIDA (não revogada) e venda
-- pendente criada antes da supersessão sincroniza, venda nova com
-- autorização antiga bloqueia; emissão transacional via RPC
-- (issue_offline_authorization, só service_role da Edge); teto de
-- vendas por autorização controlado no banco com lock.
-- §6.4 subfunções de plano no backend: estoque_avancado,
-- pagamentos_divididos, permissoes_avancadas e
-- personalizacao_comprovantes rejeitados fora do plano em
-- RPC/trigger, não só na UI. Fiscal segue bloqueado para todos
-- (documento real), módulo fiscal só superadmin Nexa.

-- =====================================================================
-- 1. §6.1/§6.2 — Autoridade única: platform_staff.
-- =====================================================================
DROP TRIGGER IF EXISTS trg_promote_official_superadmin ON public.user_profiles;
DROP FUNCTION IF EXISTS public.trg_fn_promote_official_superadmin();

CREATE OR REPLACE FUNCTION public.get_platform_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  -- Sem fallback em user_profiles.is_superadmin (Revisão 3 §6.1):
  -- revogar/desativar em platform_staff remove o papel na hora.
  SELECT platform_role
    FROM public.platform_staff
   WHERE user_id = auth.uid() AND active = true
   LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_nexa_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$ SELECT coalesce(public.get_platform_role() = 'nexa_admin', false); $$;

CREATE OR REPLACE FUNCTION public.is_nexa_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$ SELECT coalesce(public.get_platform_role() IN ('nexa_admin', 'nexa_support'), false); $$;

CREATE OR REPLACE FUNCTION public.is_superadmin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$ SELECT public.is_nexa_admin(); $$;

COMMENT ON FUNCTION public.is_nexa_superadmin_actor() IS
  'Superadmin total: sessão autenticada com platform_staff nexa_admin ativo (única fonte, Revisão 3 §6.1) e perfil ativo. E-mail e user_profiles.is_superadmin não concedem nada.';

-- Tentativa de elevação pela flag: bloqueada para usuário comum.
-- Mudança que apenas espelha platform_staff (concessão/revogação
-- legítima) é permitida; service_role/manutenção são normalizados
-- pelo trigger-espelho abaixo.
CREATE OR REPLACE FUNCTION public.prevent_superadmin_flag_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_mirror boolean := EXISTS (
    SELECT 1 FROM public.platform_staff
     WHERE user_id = NEW.id AND platform_role = 'nexa_admin' AND active = true
  );
BEGIN
  IF coalesce(NEW.is_superadmin, false) IS DISTINCT FROM coalesce(OLD.is_superadmin, false)
     AND coalesce(NEW.is_superadmin, false) IS DISTINCT FROM v_mirror
     AND auth.role() <> 'service_role'
     AND NOT (session_user IN ('postgres', 'supabase_admin') AND auth.uid() IS NULL)
     AND NOT EXISTS (
       SELECT 1 FROM public.platform_staff
        WHERE user_id = auth.uid() AND platform_role = 'nexa_admin' AND active = true
     ) THEN
    RAISE EXCEPTION 'BLOQUEIO (Revisão 3 §6.1): privilégio de plataforma só via platform_staff (operação administrativa controlada); e-mail e flag do perfil não concedem Super Admin.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_superadmin_escalation ON public.user_profiles;
CREATE TRIGGER trg_prevent_superadmin_escalation
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_superadmin_flag_escalation();

-- Guard de perfil: mesma exceção para a sincronização do espelho
-- (revogação, inclusive autorrevogação, não pode travar no guard).
CREATE OR REPLACE FUNCTION public.guard_user_profile_security()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF current_setting('app.trusted_member_update', true) = 'true' THEN
    RETURN NEW;
  END IF;
  IF auth.uid() IS NULL OR public.is_superadmin() THEN
    RETURN NEW;
  END IF;
  -- Sincronização do espelho is_superadmin a partir de platform_staff,
  -- sem tocar nenhum outro campo crítico.
  IF NEW.company_id IS NOT DISTINCT FROM OLD.company_id
     AND NEW.role IS NOT DISTINCT FROM OLD.role
     AND NEW.role_id IS NOT DISTINCT FROM OLD.role_id
     AND NEW.status IS NOT DISTINCT FROM OLD.status
     AND coalesce(NEW.is_superadmin, false) = EXISTS (
       SELECT 1 FROM public.platform_staff
        WHERE user_id = NEW.id AND platform_role = 'nexa_admin' AND active = true
     ) THEN
    RETURN NEW;
  END IF;
  IF NEW.id <> auth.uid() THEN
    RAISE EXCEPTION 'Acesso negado: não é permitido alterar perfil de outro usuário.';
  END IF;
  IF NEW.company_id IS DISTINCT FROM OLD.company_id
     OR NEW.role IS DISTINCT FROM OLD.role
     OR NEW.role_id IS DISTINCT FROM OLD.role_id
     OR NEW.status IS DISTINCT FROM OLD.status
     OR NEW.is_superadmin IS DISTINCT FROM OLD.is_superadmin THEN
    RAISE EXCEPTION 'Violação de segurança: alteração não autorizada de privilégios ou vínculo de empresa.';
  END IF;
  RETURN NEW;
END;
$function$;

-- Espelho derivado: qualquer escrita em is_superadmin é normalizada
-- para a verdade de platform_staff. Nome trg_zz_* = roda depois dos
-- guards, que barram a tentativa do usuário comum com erro claro.
CREATE OR REPLACE FUNCTION public.sync_user_profile_superadmin_mirror()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.is_superadmin := EXISTS (
    SELECT 1 FROM public.platform_staff
     WHERE user_id = NEW.id AND platform_role = 'nexa_admin' AND active = true
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_zz_superadmin_mirror ON public.user_profiles;
CREATE TRIGGER trg_zz_superadmin_mirror
  BEFORE INSERT OR UPDATE OF is_superadmin, id ON public.user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_user_profile_superadmin_mirror();

-- Conceder/revogar em platform_staff sincroniza o espelho na mesma
-- transação (revogação efetiva em todos os leitores legados).
CREATE OR REPLACE FUNCTION public.sync_platform_staff_superadmin_mirror()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := coalesce(NEW.user_id, OLD.user_id);
BEGIN
  UPDATE public.user_profiles
     SET is_superadmin = EXISTS (
       SELECT 1 FROM public.platform_staff
        WHERE user_id = v_uid AND platform_role = 'nexa_admin' AND active = true
     )
   WHERE id = v_uid;
  RETURN coalesce(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_platform_staff_superadmin_mirror ON public.platform_staff;
CREATE TRIGGER trg_platform_staff_superadmin_mirror
  AFTER INSERT OR UPDATE OR DELETE ON public.platform_staff
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_platform_staff_superadmin_mirror();

-- Backfill do espelho: quem só tinha a flag (sem platform_staff)
-- perde o privilégio; quem tem registro legítimo mantém. Nenhuma
-- concessão nova é criada aqui — concessão é operação administrativa
-- controlada (INSERT em platform_staff por service_role/manutenção).
UPDATE public.user_profiles up
   SET is_superadmin = EXISTS (
     SELECT 1 FROM public.platform_staff ps
      WHERE ps.user_id = up.id AND ps.platform_role = 'nexa_admin' AND ps.active = true
   )
 WHERE coalesce(up.is_superadmin, false) IS DISTINCT FROM EXISTS (
     SELECT 1 FROM public.platform_staff ps
      WHERE ps.user_id = up.id AND ps.platform_role = 'nexa_admin' AND ps.active = true
   );

-- RPC legada que lia a flag direto: passa a exigir platform_staff.
CREATE OR REPLACE FUNCTION public.superadmin_set_company_segment(
  p_company_id uuid,
  p_segment text,
  p_modules jsonb,
  p_activate_owner boolean DEFAULT true
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.is_nexa_admin() THEN
    RAISE EXCEPTION 'Acesso negado: apenas o Superadmin (platform_staff) pode alterar contratos.';
  END IF;
  UPDATE public.companies
  SET business_segment = p_segment,
      enabled_modules = p_modules
  WHERE id = p_company_id;
  IF p_activate_owner THEN
    UPDATE public.user_profiles
    SET status = 'ativo'
    WHERE company_id = p_company_id AND role IN ('owner', 'proprietario', 'admin');
  END IF;
END;
$$;

-- =====================================================================
-- 2. §6.2 — Provisionamento de cargos restrito (função recriada com
--    checagem interna; trigger de criação liga o contexto interno).
-- =====================================================================

CREATE OR REPLACE FUNCTION public.provision_default_company_roles(p_company_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_company_id IS NULL THEN
    RETURN;
  END IF;

  -- Revisão 3 §6.2 (CRÍTICA): SECURITY DEFINER não é porta aberta.
  -- Só processo interno (trigger de criação de empresa, que liga o
  -- GUC transacional com o id exato), admin autorizado DAQUELA
  -- empresa, superadmin Nexa, service_role ou manutenção direta.
  -- Usuário de outra empresa não provisiona/altera cargos alheios.
  IF NOT (
    coalesce(current_setting('nexa.provisioning_roles', true), '') = p_company_id::text
    OR public.is_nexa_superadmin_actor()
    OR auth.role() = 'service_role'
    OR (session_user IN ('postgres', 'supabase_admin') AND auth.uid() IS NULL
        AND coalesce(auth.role(), '') NOT IN ('authenticated', 'anon'))
    OR EXISTS (
      SELECT 1
        FROM public.user_profiles up
        LEFT JOIN public.company_roles cr
          ON cr.id = up.role_id AND cr.company_id = up.company_id
       WHERE up.id = auth.uid()
         AND up.company_id = p_company_id
         AND lower(coalesce(up.status, 'pendente')) = 'ativo'
         AND (lower(coalesce(up.role, '')) IN ('proprietario', 'owner', 'admin')
              OR lower(coalesce(cr.slug, '')) IN ('proprietario', 'owner')
              OR lower(coalesce(cr.manage_users_mode, 'none')) IN ('all', 'limited'))
    )
  ) THEN
    RAISE EXCEPTION 'BLOQUEIO (Revisão 3 §6.2): provisionamento de cargos restrito ao processo interno de criação ou a admin autorizado desta empresa.'
      USING ERRCODE = '42501';
  END IF;

  -- Marca o contexto interno para o gate de permissoes_avancadas
  -- reconhecer a semeadura dos cargos de sistema (não é cargo
  -- personalizado) mesmo em empresa Essencial.
  PERFORM set_config('nexa.provisioning_roles', p_company_id::text, true);

  -- NOT EXISTS em vez de ON CONFLICT: a unique (company_id, slug)
  -- existe no dev mas não é criada pelas migrations (drift); assim o
  -- provisionamento é idempotente nos dois mundos.
  INSERT INTO public.company_roles (
    company_id, slug, name, is_system,
    can_sell, can_manage_products, can_move_stock, can_view_costs,
    can_view_profits, can_configure_company,
    cancel_sale_mode, refund_sale_mode, discount_mode, max_discount_percent,
    close_cash_mode, manage_users_mode,
    can_open_cash, can_perform_inventory, can_manage_suppliers,
    can_pay_suppliers, fiscal_settings_mode, can_manage_subscription
  )
  SELECT p_company_id, v.slug, v.name, true,
         v.can_sell, v.can_manage_products, v.can_move_stock, v.can_view_costs,
         v.can_view_profits, v.can_configure_company,
         v.cancel_sale_mode, v.refund_sale_mode, v.discount_mode,
         v.max_discount_percent, v.close_cash_mode, v.manage_users_mode,
         v.can_open_cash, v.can_perform_inventory, v.can_manage_suppliers,
         v.can_pay_suppliers, v.fiscal_settings_mode, v.can_manage_subscription
    FROM (VALUES
      ('proprietario', 'Proprietário',
       true, true, true, true, true, true,
       'direct', 'direct', 'all', 100, 'any', 'all',
       true, true, true, true, 'direct', true),
      ('gerente', 'Gerente',
       true, true, true, true, false, false,
       'direct', 'direct', 'all', 100, 'any', 'limited',
       false, false, false, false, 'none', false),
      ('caixa', 'Caixa',
       true, false, false, false, false, false,
       'pin', 'pin', 'limited', 10, 'own', 'none',
       false, false, false, false, 'none', false),
      ('estoquista', 'Estoquista',
       false, true, true, false, false, false,
       'none', 'none', 'none', 0, 'none', 'none',
       false, false, false, false, 'none', false),
      ('financeiro', 'Financeiro',
       false, false, false, true, true, false,
       'none', 'none', 'none', 0, 'none', 'none',
       false, false, false, true, 'none', false)
    ) AS v(slug, name, can_sell, can_manage_products, can_move_stock,
           can_view_costs, can_view_profits, can_configure_company,
           cancel_sale_mode, refund_sale_mode, discount_mode,
           max_discount_percent, close_cash_mode, manage_users_mode,
           can_open_cash, can_perform_inventory, can_manage_suppliers,
           can_pay_suppliers, fiscal_settings_mode, can_manage_subscription)
   WHERE NOT EXISTS (
     SELECT 1 FROM public.company_roles r
      WHERE r.company_id = p_company_id AND lower(r.slug) = v.slug
   );
END;
$$;

REVOKE ALL ON FUNCTION public.provision_default_company_roles(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.provision_default_company_roles(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.seed_default_company_roles(_comp_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.provision_default_company_roles(_comp_id);
END;
$$;

REVOKE ALL ON FUNCTION public.seed_default_company_roles(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.seed_default_company_roles(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.trg_companies_provision_roles()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Processo interno de criação de empresa: contexto transacional
  -- com o id exato da empresa recém-criada.
  PERFORM set_config('nexa.provisioning_roles', NEW.id::text, true);
  PERFORM public.provision_default_company_roles(NEW.id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_companies_provision_roles ON public.companies;
CREATE TRIGGER trg_companies_provision_roles
  AFTER INSERT ON public.companies
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_companies_provision_roles();

-- =====================================================================
-- 3. §6.3 — Offline: supersessão na renovação, teto por autorização,
--    emissão transacional.
-- =====================================================================
ALTER TABLE public.offline_authorizations
  ADD COLUMN IF NOT EXISTS superseded_at timestamptz;

-- Renovações anteriores marcadas como revogação SUPERSEDED passam a
-- ser supersessão (venda pendente legítima daquela janela reconcilia).
UPDATE public.offline_authorizations
   SET superseded_at = revoked_at,
       revoked_at = NULL,
       revoked_reason = NULL
 WHERE revoked_reason = 'SUPERSEDED_BY_NEW_ISSUANCE'
   AND superseded_at IS NULL;

CREATE OR REPLACE FUNCTION public.assert_offline_sale_authorization(
  p_company_id uuid,
  p_terminal_id text,
  p_offline_auth_jti uuid,
  p_user_id uuid,
  p_offline_created_at timestamptz
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_auth record;
  v_terminal text := NULLIF(trim(coalesce(p_terminal_id, '')), '');
  v_created timestamptz := coalesce(p_offline_created_at, now());
  v_max_sales integer;
  v_used integer;
BEGIN
  IF v_terminal IS NULL THEN
    RAISE EXCEPTION 'BLOQUEIO (Revisão 2 §5.2): venda sincronizada do offline sem terminal identificado; sincronização recusada.'
      USING ERRCODE = '42501';
  END IF;
  IF p_offline_auth_jti IS NULL THEN
    RAISE EXCEPTION 'BLOQUEIO (Revisão 2 §5.2): venda sincronizada do offline sem autorização offline (offline_auth_jti ausente); venda nova não pode usar a exceção offline.'
      USING ERRCODE = '42501';
  END IF;

  -- FOR UPDATE serializa sincronizações concorrentes da mesma
  -- autorização: o teto de vendas abaixo é conferido sem corrida.
  SELECT oa.company_id, oa.user_id, oa.terminal_id, oa.issued_at,
         oa.expires_at, oa.revoked_at, oa.superseded_at, oa.limits
    INTO v_auth
    FROM public.offline_authorizations oa
   WHERE oa.jti = p_offline_auth_jti
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'BLOQUEIO (Revisão 2 §5.2): autorização offline inexistente ou adulterada (jti não reconhecido); sincronização recusada.'
      USING ERRCODE = '42501';
  END IF;
  IF v_auth.company_id IS DISTINCT FROM p_company_id THEN
    RAISE EXCEPTION 'BLOQUEIO (Revisão 2 §5.2): autorização offline pertence a outra empresa; sincronização recusada.'
      USING ERRCODE = '42501';
  END IF;
  IF v_auth.terminal_id IS DISTINCT FROM v_terminal THEN
    RAISE EXCEPTION 'BLOQUEIO (Revisão 2 §5.2): autorização offline emitida para outro terminal; sincronização recusada.'
      USING ERRCODE = '42501';
  END IF;
  IF p_user_id IS NOT NULL AND v_auth.user_id IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'BLOQUEIO (Revisão 2 §5.2): autorização offline emitida para outro usuário; sincronização recusada.'
      USING ERRCODE = '42501';
  END IF;
  IF v_auth.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'BLOQUEIO (Revisão 2 §5.2): autorização offline revogada; sincronização recusada (reconciliação somente com autorização da Nexa).'
      USING ERRCODE = '42501';
  END IF;
  -- Revisão 3 §6.3: renovação supersede a anterior sem invalidar
  -- venda legítima pendente criada até a supersessão; venda NOVA
  -- criada depois dela com a autorização antiga bloqueia.
  IF v_auth.superseded_at IS NOT NULL AND v_created > v_auth.superseded_at THEN
    RAISE EXCEPTION 'BLOQUEIO (Revisão 3 §6.3): autorização offline substituída por renovação; venda nova deve usar a autorização vigente (venda pendente anterior à renovação reconcilia).'
      USING ERRCODE = '42501';
  END IF;
  IF v_created < v_auth.issued_at - interval '5 minutes'
     OR v_created > v_auth.expires_at THEN
    RAISE EXCEPTION 'BLOQUEIO (Revisão 2 §5.2): venda fora da janela de validade da autorização offline; sincronização recusada.'
      USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.offline_terminals ot
     WHERE ot.company_id = p_company_id
       AND ot.terminal_id = v_terminal
       AND ot.status = 'active'
  ) THEN
    RAISE EXCEPTION 'BLOQUEIO (Revisão 2 §5.2): terminal offline não provisionado ou inativo para esta empresa; sincronização recusada.'
      USING ERRCODE = '42501';
  END IF;

  -- Revisão 3 §6.3: teto máximo de vendas por autorização. Fonte:
  -- limits.max_offline_sales da emissão; fallback teto da empresa;
  -- teto duro 500. Excedente bloqueia para tratamento autorizado
  -- (superadmin/reconciliação assistida), nunca entra em silêncio.
  v_max_sales := LEAST(500, GREATEST(1, coalesce(
    NULLIF(v_auth.limits ->> 'max_offline_sales', '')::integer,
    (SELECT c.offline_max_sales FROM public.companies c WHERE c.id = p_company_id),
    200
  )));
  SELECT count(*)::integer INTO v_used
    FROM public.sales s
   WHERE s.offline_auth_jti = p_offline_auth_jti;
  IF v_used >= v_max_sales THEN
    RAISE EXCEPTION 'BLOQUEIO (Revisão 3 §6.3): limite máximo de vendas desta autorização offline atingido (%/%); sincronização recusada para tratamento autorizado da Nexa.', v_used, v_max_sales
      USING ERRCODE = '42501';
  END IF;
END;
$$;

COMMENT ON FUNCTION public.assert_offline_sale_authorization(uuid, text, uuid, uuid, timestamptz) IS
  'Revisão 2 §5.2 + Revisão 3 §6.3: valida autorização offline (empresa, terminal, usuário, revogação, supersessão por renovação, janela, terminal ativo, teto de vendas com lock).';

REVOKE ALL ON FUNCTION public.assert_offline_sale_authorization(uuid, text, uuid, uuid, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assert_offline_sale_authorization(uuid, text, uuid, uuid, timestamptz)
  TO authenticated, service_role;

-- Emissão transacional (Edge nexapdv-offline-auth, service_role):
-- registra a nova autorização, supersede as anteriores do mesmo
-- terminal/usuário e provisiona o terminal NA MESMA transação.
-- Qualquer erro desfaz tudo — autorização não persistida nunca é
-- emitida como válida (a Edge só assina/retorna após o sucesso).
CREATE OR REPLACE FUNCTION public.issue_offline_authorization(
  p_jti uuid,
  p_company_id uuid,
  p_user_id uuid,
  p_terminal_id text,
  p_key_id text,
  p_permissions jsonb,
  p_limits jsonb,
  p_issued_at timestamptz,
  p_expires_at timestamptz,
  p_signature text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.role() <> 'service_role'
     AND NOT (session_user IN ('postgres', 'supabase_admin') AND auth.uid() IS NULL
              AND coalesce(auth.role(), '') NOT IN ('authenticated', 'anon')) THEN
    RAISE EXCEPTION 'BLOQUEIO (Revisão 3 §6.3): emissão de autorização offline é operação do servidor (Edge), não do cliente.'
      USING ERRCODE = '42501';
  END IF;
  IF p_jti IS NULL OR p_company_id IS NULL OR p_user_id IS NULL
     OR NULLIF(trim(coalesce(p_terminal_id, '')), '') IS NULL
     OR p_expires_at IS NULL OR p_expires_at <= coalesce(p_issued_at, now())
     OR NULLIF(trim(coalesce(p_signature, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Autorização offline inválida para emissão.';
  END IF;

  INSERT INTO public.offline_authorizations (
    jti, company_id, user_id, terminal_id, key_id, permissions,
    limits, issued_at, expires_at, signature
  ) VALUES (
    p_jti, p_company_id, p_user_id, trim(p_terminal_id),
    coalesce(NULLIF(trim(coalesce(p_key_id, '')), ''), 'nexa-offline-p256-v1'),
    coalesce(p_permissions, '{}'::jsonb), coalesce(p_limits, '{}'::jsonb),
    coalesce(p_issued_at, now()), p_expires_at, p_signature
  );

  -- Renovação: anteriores viram supersedidas (pendentes legítimas
  -- anteriores reconciliam; venda nova com a antiga bloqueia).
  UPDATE public.offline_authorizations
     SET superseded_at = coalesce(p_issued_at, now())
   WHERE company_id = p_company_id
     AND user_id = p_user_id
     AND terminal_id = trim(p_terminal_id)
     AND jti <> p_jti
     AND revoked_at IS NULL
     AND superseded_at IS NULL;

  INSERT INTO public.offline_terminals (
    company_id, terminal_id, max_offline_hours, last_online_at, status
  ) VALUES (
    p_company_id, trim(p_terminal_id), 24, coalesce(p_issued_at, now()), 'active'
  )
  ON CONFLICT (company_id, terminal_id) DO UPDATE
    SET max_offline_hours = 24,
        last_online_at = EXCLUDED.last_online_at,
        status = 'active',
        updated_at = now();

  RETURN p_jti;
END;
$$;

REVOKE ALL ON FUNCTION public.issue_offline_authorization(uuid, uuid, uuid, text, text, jsonb, jsonb, timestamptz, timestamptz, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.issue_offline_authorization(uuid, uuid, uuid, text, text, jsonb, jsonb, timestamptz, timestamptz, text)
  TO service_role;

-- =====================================================================
-- 4. §6.4 — Subfunções exclusivas de plano validadas no backend.
--    assert_plan_subfeature NÃO tem bypass de service_role (Edge/API
--    também respeita o plano); só superadmin Nexa legítimo e
--    manutenção direta. Licença suspensa continua bloqueando
--    operação nova pela política única (company_feature_enabled).
-- =====================================================================
CREATE OR REPLACE FUNCTION public.assert_plan_subfeature(
  p_company_id uuid,
  p_feature text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_nexa_superadmin_actor() THEN
    RETURN;
  END IF;
  IF session_user IN ('postgres', 'supabase_admin') AND auth.uid() IS NULL
     AND coalesce(auth.role(), '') NOT IN ('service_role', 'authenticated', 'anon') THEN
    RETURN;
  END IF;
  IF p_company_id IS NULL
     OR NOT public.company_feature_enabled(p_company_id, p_feature) THEN
    RAISE EXCEPTION 'BLOQUEIO (Revisão 3 §6.4): funcionalidade "%" não incluída no plano contratado desta empresa; operação rejeitada no backend.', p_feature
      USING ERRCODE = '42501';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.assert_plan_subfeature(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assert_plan_subfeature(uuid, text)
  TO authenticated, service_role;

-- pagamentos_divididos: segundo pagamento da mesma venda (insert
-- direto via API também) exige o plano. Reconciliação offline
-- preserva o que foi cobrado no terminal.
CREATE OR REPLACE FUNCTION public.enforce_split_payments_plan()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_synced boolean;
BEGIN
  SELECT coalesce(s.synced_from_offline, false) INTO v_synced
    FROM public.sales s WHERE s.id = NEW.sale_id;
  IF coalesce(v_synced, false) THEN
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM public.sale_payments sp WHERE sp.sale_id = NEW.sale_id) THEN
    PERFORM public.assert_plan_subfeature(NEW.company_id, 'pagamentos_divididos');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_split_payments_plan ON public.sale_payments;
CREATE TRIGGER trg_split_payments_plan
  BEFORE INSERT ON public.sale_payments
  FOR EACH ROW EXECUTE FUNCTION public.enforce_split_payments_plan();

-- permissoes_avancadas: criar cargo personalizado ou alterar a
-- matriz de permissões de qualquer cargo exige Pro+. Semeadura dos
-- cargos de sistema (provisionamento interno) e exclusão (limpeza
-- pós-downgrade) não são bloqueadas.
CREATE OR REPLACE FUNCTION public.enforce_advanced_permissions_plan()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF coalesce(current_setting('nexa.provisioning_roles', true), '')
       = NEW.company_id::text THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    PERFORM public.assert_plan_subfeature(NEW.company_id, 'permissoes_avancadas');
    RETURN NEW;
  END IF;
  -- UPDATE: só mudança de matriz de permissões é funcionalidade Pro+;
  -- renomear cargo personalizado continua permitido.
  IF (NEW.can_sell, NEW.can_manage_products, NEW.can_move_stock,
      NEW.can_view_costs, NEW.can_view_profits, NEW.can_configure_company,
      NEW.cancel_sale_mode, NEW.refund_sale_mode, NEW.discount_mode,
      NEW.max_discount_percent, NEW.close_cash_mode, NEW.manage_users_mode,
      NEW.can_open_cash, NEW.can_perform_inventory, NEW.can_manage_suppliers,
      NEW.can_pay_suppliers, NEW.fiscal_settings_mode,
      NEW.can_manage_subscription)
     IS DISTINCT FROM
     (OLD.can_sell, OLD.can_manage_products, OLD.can_move_stock,
      OLD.can_view_costs, OLD.can_view_profits, OLD.can_configure_company,
      OLD.cancel_sale_mode, OLD.refund_sale_mode, OLD.discount_mode,
      OLD.max_discount_percent, OLD.close_cash_mode, OLD.manage_users_mode,
      OLD.can_open_cash, OLD.can_perform_inventory, OLD.can_manage_suppliers,
      OLD.can_pay_suppliers, OLD.fiscal_settings_mode,
      OLD.can_manage_subscription) THEN
    PERFORM public.assert_plan_subfeature(NEW.company_id, 'permissoes_avancadas');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_advanced_permissions_plan ON public.company_roles;
CREATE TRIGGER trg_advanced_permissions_plan
  BEFORE INSERT OR UPDATE ON public.company_roles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_advanced_permissions_plan();

-- estoque_avancado: lotes/validade (inventário físico é no
-- adjust_stock recriado abaixo).
CREATE OR REPLACE FUNCTION public.enforce_advanced_stock_plan()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.assert_plan_subfeature(NEW.company_id, 'estoque_avancado');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_advanced_stock_plan ON public.product_batches;
CREATE TRIGGER trg_advanced_stock_plan
  BEFORE INSERT OR UPDATE ON public.product_batches
  FOR EACH ROW EXECUTE FUNCTION public.enforce_advanced_stock_plan();

-- personalizacao_comprovantes: logo, largura do papel, mensagem de
-- rodapé e código de barras do cupom são Pro+. Identidade básica
-- (nome, CNPJ, endereço, telefone, Pix), impressora e numeração
-- continuam no Essencial (comprovante não fiscal básico do card).
CREATE OR REPLACE FUNCTION public.enforce_receipt_customization_plan()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_customized boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_customized :=
      NULLIF(trim(coalesce(NEW.logo_url, '')), '') IS NOT NULL
      OR coalesce(NEW.paper_width, '58mm') <> '58mm'
      OR coalesce(NEW.footer_message, 'Obrigado pela preferência!')
           NOT IN ('Obrigado pela preferência!', 'Obrigado e volte sempre!')
      OR coalesce(NEW.show_barcode, true) IS DISTINCT FROM true;
  ELSE
    v_customized :=
      NEW.logo_url IS DISTINCT FROM OLD.logo_url
      OR NEW.paper_width IS DISTINCT FROM OLD.paper_width
      OR NEW.footer_message IS DISTINCT FROM OLD.footer_message
      OR NEW.show_barcode IS DISTINCT FROM OLD.show_barcode;
  END IF;
  IF v_customized THEN
    PERFORM public.assert_plan_subfeature(NEW.company_id, 'personalizacao_comprovantes');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_receipt_customization_plan ON public.receipt_settings;
CREATE TRIGGER trg_receipt_customization_plan
  BEFORE INSERT OR UPDATE ON public.receipt_settings
  FOR EACH ROW EXECUTE FUNCTION public.enforce_receipt_customization_plan();

-- =====================================================================
-- 5. Funções recriadas com os gates acima (has_company_permission
--    sem flag, adjust_stock com estoque_avancado, checkout real com
--    reconciliação offline + pagamentos_divididos).
-- =====================================================================

CREATE OR REPLACE FUNCTION public.has_company_permission(p_perm text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile record;
  v_role record;
BEGIN
  SELECT id, company_id, role, role_id, status
  INTO v_profile
  FROM public.user_profiles
  WHERE id = auth.uid();

  IF NOT FOUND
     OR lower(coalesce(v_profile.status, 'pendente')) <> 'ativo'
     OR v_profile.company_id IS NULL
  THEN
    RETURN false;
  END IF;

  -- Superadmin Nexa: matriz total, sem depender de plano/licença/cargo.
  IF public.is_nexa_superadmin_actor() THEN
    RETURN true;
  END IF;

  IF NOT public.is_company_operational(v_profile.company_id) THEN
    RETURN false;
  END IF;

  -- Revisão 3 §6.1: is_superadmin do perfil NÃO concede nada; só
  -- platform_staff (is_nexa_superadmin_actor, acima) ou cargo da empresa.
  IF lower(coalesce(v_profile.role, '')) IN ('admin', 'proprietario', 'owner') THEN
    RETURN true;
  END IF;

  IF v_profile.role_id IS NOT NULL THEN
    SELECT * INTO v_role FROM public.company_roles
    WHERE id = v_profile.role_id AND company_id = v_profile.company_id;
  ELSE
    SELECT * INTO v_role FROM public.company_roles
    WHERE company_id = v_profile.company_id AND lower(slug) = lower(coalesce(v_profile.role, ''))
    LIMIT 1;
  END IF;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF lower(v_role.slug) IN ('proprietario', 'owner') THEN
    RETURN true;
  END IF;

  CASE p_perm
    WHEN 'can_sell' THEN RETURN v_role.can_sell;
    WHEN 'can_view_costs' THEN RETURN v_role.can_view_costs;
    WHEN 'can_manage_products' THEN RETURN v_role.can_manage_products;
    WHEN 'apply_discount' THEN RETURN lower(v_role.discount_mode) IN ('limited', 'all', 'unlimited');
    WHEN 'cancel_sale' THEN RETURN lower(v_role.cancel_sale_mode) IN ('pin', 'direct', 'auth_required', 'all');
    WHEN 'refund_sale' THEN RETURN lower(v_role.refund_sale_mode) IN ('pin', 'direct', 'auth_required', 'all');
    WHEN 'can_open_cash' THEN RETURN v_role.can_open_cash;
    WHEN 'close_cash' THEN RETURN lower(v_role.close_cash_mode) IN ('own', 'any', 'all', 'full');
    WHEN 'can_perform_inventory' THEN RETURN v_role.can_perform_inventory;
    WHEN 'can_move_stock' THEN RETURN v_role.can_move_stock OR v_role.can_perform_inventory;
    WHEN 'can_manage_suppliers' THEN RETURN v_role.can_manage_suppliers;
    WHEN 'can_view_profits' THEN RETURN v_role.can_view_profits;
    WHEN 'can_pay_suppliers' THEN RETURN v_role.can_pay_suppliers;
    WHEN 'manage_users' THEN RETURN lower(v_role.manage_users_mode) IN ('limited', 'all');
    WHEN 'can_configure_company' THEN RETURN v_role.can_configure_company;
    WHEN 'fiscal_settings' THEN RETURN lower(v_role.fiscal_settings_mode) IN ('pin', 'direct');
    WHEN 'can_manage_subscription' THEN RETURN v_role.can_manage_subscription;
    ELSE RETURN false;
  END CASE;
END;
$$;

GRANT EXECUTE ON FUNCTION public.has_company_permission(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.adjust_stock(
  _product uuid,
  _kind text,
  _qty numeric,
  _reason text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _comp uuid := public.current_company_id();
  v_current numeric(14,4);
  v_qty numeric(14,4) := ROUND(COALESCE(_qty, 0), 4);
  v_kind text := lower(trim(COALESCE(_kind, '')));
BEGIN
  IF auth.uid() IS NULL OR _comp IS NULL THEN
    RAISE EXCEPTION 'Empresa não identificada.';
  END IF;
  -- Revisão 2 §5.3: ajuste de estoque é operação nova; com licença
  -- suspensa/vencida só consulta/exportação/reconciliação.
  IF NOT public.is_nexa_superadmin_actor()
     AND NOT public.company_license_can_write(_comp) THEN
    RAISE EXCEPTION 'BLOQUEIO (Revisão 2 §5.3): licença suspensa/vencida — modo somente consulta; ajuste de estoque bloqueado sem autorização excepcional da Nexa.'
      USING ERRCODE = '42501';
  END IF;
  -- Revisão 3 §6.4: inventário físico (contagem/ajuste absoluto) é
  -- estoque_avancado (Pro+); entrada/saída/perda/avaria são estoque
  -- básico do Essencial. Backend decide, não só a aba da UI.
  IF v_kind IN ('adjust', 'ajuste', 'inventory', 'inventario') THEN
    PERFORM public.assert_plan_subfeature(_comp, 'estoque_avancado');
  END IF;
  IF NOT public.has_company_permission('can_move_stock') THEN
    RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (38.2): Permissão can_move_stock exigida para movimentar estoque.';
  END IF;
  IF NULLIF(trim(coalesce(_reason, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Informe o motivo da movimentação de estoque.';
  END IF;

  SELECT COALESCE(stock, 0) INTO v_current
  FROM public.products
  WHERE id = _product AND company_id = _comp
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Acesso negado: produto não pertence à sua empresa.';
  END IF;

  PERFORM set_config('nexa.trusted_rpc', 'true', true);

  IF v_kind IN ('in', 'entrada') THEN
    IF v_qty <= 0 THEN RAISE EXCEPTION 'Informe uma quantidade válida.'; END IF;
    PERFORM public.apply_stock_movement_tx(
      _comp, _product, 'adjustment', v_qty, NULL,
      'manual_adjustment', _product::text, NULL, trim(_reason), auth.uid()
    );
  ELSIF v_kind IN ('out', 'saida') THEN
    IF v_qty <= 0 THEN RAISE EXCEPTION 'Informe uma quantidade válida.'; END IF;
    PERFORM public.apply_stock_movement_tx(
      _comp, _product, 'adjustment', -v_qty, NULL,
      'manual_adjustment', _product::text, NULL, trim(_reason), auth.uid()
    );
  ELSIF v_kind IN ('loss', 'perda') THEN
    IF v_qty <= 0 THEN RAISE EXCEPTION 'Informe uma quantidade válida.'; END IF;
    PERFORM public.apply_stock_movement_tx(
      _comp, _product, 'loss', -v_qty, NULL,
      'manual_loss', _product::text, NULL, trim(_reason), auth.uid()
    );
  ELSIF v_kind IN ('damage', 'avaria') THEN
    IF v_qty <= 0 THEN RAISE EXCEPTION 'Informe uma quantidade válida.'; END IF;
    PERFORM public.apply_stock_movement_tx(
      _comp, _product, 'damage', 0, NULL,
      'manual_damage', _product::text, NULL, trim(_reason), auth.uid(),
      false, 0, v_qty
    );
  ELSIF v_kind IN ('adjust', 'ajuste', 'inventory', 'inventario') THEN
    IF v_qty < 0 THEN
      RAISE EXCEPTION 'Estoque não pode ser negativo.';
    END IF;
    IF v_qty = v_current THEN
      RETURN;
    END IF;
    PERFORM public.apply_stock_movement_tx(
      _comp, _product, 'adjustment', v_qty - v_current, NULL,
      'inventory', _product::text, NULL, trim(_reason), auth.uid()
    );
  ELSE
    RAISE EXCEPTION 'Tipo de movimentação inválido: %', _kind;
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.adjust_stock(uuid, text, numeric, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.adjust_stock(uuid, text, numeric, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.adjust_stock(uuid, text, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_stock(uuid, text, numeric, text) TO service_role;

CREATE OR REPLACE FUNCTION public.checkout_sale_v2(
  _items jsonb,
  _payments jsonb,
  _discount numeric DEFAULT 0,
  _surcharge numeric DEFAULT 0,
  _delivery_fee numeric DEFAULT 0,
  _service_fee numeric DEFAULT 0,
  _split_people integer DEFAULT 1,
  _allow_partial boolean DEFAULT false,
  _idempotency_key text DEFAULT NULL::text,
  _customer_name text DEFAULT NULL::text,
  _customer_address text DEFAULT NULL::text,
  _customer_phone text DEFAULT NULL::text,
  _client_operation_id text DEFAULT NULL::text,
  _offline_terminal_id text DEFAULT NULL::text,
  _offline_created_at timestamptz DEFAULT NULL::timestamp with time zone,
  _cash_session_id uuid DEFAULT NULL::uuid,
  _terminal_id text DEFAULT NULL::text,
  _customer_id uuid DEFAULT NULL::uuid,
  _offline_auth_jti uuid DEFAULT NULL::uuid,
  _receivable_due_days integer DEFAULT 30
)
RETURNS TABLE(
  sale_id uuid,
  number bigint,
  receipt_number bigint,
  idempotent_replay boolean,
  total numeric,
  amount_applied numeric,
  change_amount numeric,
  remaining_amount numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _comp uuid := public.auth_company_id();
  _uid uuid := auth.uid();
  _offline boolean := NULLIF(trim(coalesce(_offline_terminal_id, '')), '') IS NOT NULL;
  _op_text text;
  _op_uuid uuid;
  _existing record;
  _session record;
  _session_id uuid;
  _session_terminal text;
  _terminal text;
  _role_slug text;
  _role_id uuid;
  _is_super boolean := false;
  _discount_mode text := 'none';
  _max_discount_percent numeric := 0;
  _offline_perms jsonb;
  _discount_over_limit boolean := false;
  _items_arr jsonb := COALESCE(_items, '[]'::jsonb);
  _payments_arr jsonb := COALESCE(_payments, '[]'::jsonb);
  _validated_items jsonb := '[]'::jsonb;
  _validated_payments jsonb := '[]'::jsonb;
  _item jsonb;
  _pay jsonb;
  _prod record;
  _variant record;
  _item_variant_id uuid;
  _item_variant_name text;
  _qty numeric;
  _client_price numeric;
  _server_price numeric;
  _subtotal numeric := 0;
  _grand_total numeric := 0;
  _discount_val numeric := ROUND(COALESCE(_discount, 0), 2);
  _surcharge_val numeric := ROUND(COALESCE(_surcharge, 0), 2);
  _delivery_val numeric := ROUND(COALESCE(_delivery_fee, 0), 2);
  _service_val numeric := ROUND(COALESCE(_service_fee, 0), 2);
  _max_discount numeric;
  _total_promised numeric := 0;
  _total_received numeric := 0;
  _cash_received numeric := 0;
  _pending_receipt numeric := 0;
  _excess numeric := 0;
  _change numeric := 0;
  _change_left numeric := 0;
  _remaining numeric := 0;
  _total_applied numeric := 0;
  _cash_net numeric := 0;
  _primary_method text := 'dinheiro';
  _sale_id uuid;
  _sale_num bigint;
  _receipt_num bigint;
  _line record;
  _movement jsonb;
  _divergences jsonb := '[]'::jsonb;
  _variant_openings jsonb := '[]'::jsonb;
  _payment_id uuid;
  _fee_config record;
  _fee_percent numeric;
  _fee_amount numeric;
  _net_amount numeric;
  _installments integer;
  _settlement_days integer;
  _inst integer;
  _inst_gross numeric;
  _inst_fee numeric;
  _allocated numeric;
  _base_date date;
  _payload jsonb;
  _idx integer;
BEGIN
  IF _comp IS NULL OR _uid IS NULL THEN
    RAISE EXCEPTION 'Empresa ou operador não identificado.';
  END IF;
  IF jsonb_typeof(_items_arr) <> 'array' OR jsonb_array_length(_items_arr) = 0 THEN
    RAISE EXCEPTION 'Venda sem itens.';
  END IF;
  IF jsonb_array_length(_items_arr) > 500 THEN
    RAISE EXCEPTION 'Venda com itens demais (máximo 500).';
  END IF;
  IF jsonb_typeof(_payments_arr) <> 'array' OR jsonb_array_length(_payments_arr) > 20 THEN
    RAISE EXCEPTION 'Pagamentos inválidos (máximo 20 modalidades).';
  END IF;

  -- 38.6: UM identificador permanente da operação. client_operation_id e
  -- idempotency_key são o mesmo ID; divergência entre eles é erro do cliente.
  _op_text := NULLIF(trim(coalesce(_client_operation_id, '')), '');
  IF _op_text IS NULL THEN
    _op_text := NULLIF(trim(coalesce(_idempotency_key, '')), '');
  ELSIF NULLIF(trim(coalesce(_idempotency_key, '')), '') IS NOT NULL
        AND trim(_idempotency_key) <> _op_text THEN
    RAISE EXCEPTION 'Identificadores da operação divergentes: tentativa online e fila offline devem usar o mesmo client_operation_id.';
  END IF;
  IF _op_text IS NULL THEN
    RAISE EXCEPTION 'Identificador permanente da operação (client_operation_id) é obrigatório.';
  END IF;
  BEGIN
    _op_uuid := _op_text::uuid;
  EXCEPTION WHEN others THEN
    -- Chave legada não-UUID: deriva UUID estável (compatibilidade), mas o
    -- cliente novo sempre envia o UUID permanente da operação.
    _op_uuid := md5(_op_text)::uuid;
    _op_text := _op_uuid::text;
  END;

  -- Replay: operação já processada devolve o resultado anterior, mesmo que
  -- a sessão já tenha fechado ou a permissão tenha mudado depois da venda.
  SELECT s.id, s.number, s.receipt_number, s.total, s.change_amount, s.remaining_amount,
         COALESCE((SELECT SUM(sp.amount) FROM public.sale_payments sp WHERE sp.sale_id = s.id), 0) AS applied
  INTO _existing
  FROM public.sales s
  WHERE s.company_id = _comp
    AND (s.client_operation_id = _op_uuid OR s.idempotency_key = _op_uuid)
  LIMIT 1;

  IF FOUND THEN
    RETURN QUERY SELECT _existing.id, _existing.number, _existing.receipt_number,
      true, _existing.total, _existing.applied, _existing.change_amount, _existing.remaining_amount;
    RETURN;
  END IF;

  IF _offline THEN
    -- Revisão 3 §6.3: reconciliação pelo checkout REAL exige a
    -- autorização offline legítima (jti obrigatório; empresa,
    -- terminal, usuário, janela, revogação/supersessão e teto de
    -- vendas validados em assert_offline_sale_authorization, a mesma
    -- do trigger de sales). Venda legítima anterior ao
    -- vencimento/suspensão/renovação reconcilia; venda nova com
    -- autorização antiga indevida bloqueia aqui, antes de gravar.
    PERFORM public.assert_offline_sale_authorization(
      _comp, trim(_offline_terminal_id), _offline_auth_jti, _uid,
      _offline_created_at
    );
    -- Contexto de reconciliação validada: os efeitos internos desta
    -- venda (baixa de estoque etc.) não são operação nova e não podem
    -- ser barrados pelo trigger de licença atual (Revisão 3 §6.3).
    PERFORM set_config('nexa.offline_reconciliation', _comp::text, true);
    SELECT oa.permissions INTO _offline_perms
    FROM public.offline_authorizations oa
    WHERE oa.jti = _offline_auth_jti;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Autorização offline inválida, revogada ou expirada para esta operação.';
    END IF;
  END IF;

  -- Permissão de vender e limite de desconto do cargo, no banco (38.5).
  SELECT lower(coalesce(p.role, '')), p.role_id
  INTO _role_slug, _role_id
  FROM public.user_profiles p
  WHERE p.id = _uid AND p.company_id = _comp;

  -- Revisão 3 §6.1: superadmin só via platform_staff; a flag do
  -- perfil não concede nada. §6.3: venda offline legítima (autorização
  -- válida no momento da operação, validada acima) reconcilia mesmo
  -- com a licença atual suspensa/vencida — has_company_permission
  -- negaria pela licença atual e travaria a reconciliação; quem
  -- autoriza é a permissão registrada na autorização offline.
  _is_super := public.is_nexa_superadmin_actor();
  -- Venda NOVA online com licença suspensa/vencida: mensagem de
  -- licença (modo somente consulta), não de cargo. Reconciliação
  -- offline legítima e superadmin não passam por aqui.
  IF NOT _offline AND NOT _is_super
     AND NOT public.company_license_can_write(_comp) THEN
    RAISE EXCEPTION 'Licença %: novas operações estão bloqueadas. Seus dados estão preservados para consulta e exportação; regularize a assinatura para reativar.',
      coalesce(public.get_company_license_state(_comp) ->> 'effective_status', 'suspensa');
  END IF;
  IF NOT (
    _is_super
    OR (_offline AND _offline_perms IS NOT NULL
        AND COALESCE((_offline_perms ->> 'can_sell')::boolean, false))
    OR public.has_company_permission('can_sell')
  ) THEN
    RAISE EXCEPTION 'Seu cargo não tem permissão para finalizar vendas (can_sell).';
  END IF;

  IF _is_super OR _role_slug IN ('admin', 'proprietario', 'owner') THEN
    _discount_mode := 'all';
    _max_discount_percent := 100;
  ELSIF _role_id IS NOT NULL THEN
    SELECT r.discount_mode, COALESCE(r.max_discount_percent, 0)
    INTO _discount_mode, _max_discount_percent
    FROM public.company_roles r
    WHERE r.id = _role_id AND r.company_id = _comp;
  ELSE
    SELECT r.discount_mode, COALESCE(r.max_discount_percent, 0)
    INTO _discount_mode, _max_discount_percent
    FROM public.company_roles r
    WHERE r.company_id = _comp AND lower(r.slug) = _role_slug
    LIMIT 1;
  END IF;
  _discount_mode := COALESCE(_discount_mode, 'none');

  IF _offline_perms IS NOT NULL THEN
    IF COALESCE((_offline_perms ->> 'can_sell')::boolean, false) IS NOT TRUE THEN
      RAISE EXCEPTION 'Autorização offline sem permissão de venda.';
    END IF;
    _discount_mode := CASE
      WHEN COALESCE((_offline_perms ->> 'can_apply_discount')::boolean, false)
        THEN 'limited' ELSE 'none' END;
    _max_discount_percent := COALESCE((_offline_perms ->> 'max_discount_percent')::numeric, 0);
  END IF;

  -- Sessão de caixa do operador (nunca "a última da empresa").
  IF _cash_session_id IS NOT NULL THEN
    SELECT cs.id, cs.user_id, cs.status, cs.terminal_name INTO _session
    FROM public.cash_sessions cs
    WHERE cs.id = _cash_session_id AND cs.company_id = _comp;
    IF FOUND THEN
      IF NOT _offline AND _session.status <> 'open' THEN
        RAISE EXCEPTION 'Sessão de caixa informada não está aberta.';
      END IF;
      IF NOT _offline AND _session.user_id <> _uid THEN
        RAISE EXCEPTION 'Sessão de caixa pertence a outro operador. Abra o seu caixa para vender.';
      END IF;
      _session_id := _session.id;
      _session_terminal := _session.terminal_name;
    ELSIF NOT _offline THEN
      RAISE EXCEPTION 'Sessão de caixa não encontrada para esta empresa.';
    END IF;
    -- Offline com sessão desconhecida/fechada: a venda já aconteceu; registra
    -- sem sessão e sinaliza na auditoria em vez de travar a sincronização.
  END IF;

  IF _session_id IS NULL AND _offline AND _offline_created_at IS NOT NULL THEN
    SELECT cs.id, cs.terminal_name INTO _session
    FROM public.cash_sessions cs
    WHERE cs.company_id = _comp
      AND cs.user_id = _uid
      AND cs.opened_at <= _offline_created_at
      AND (cs.closed_at IS NULL OR cs.closed_at >= _offline_created_at)
    ORDER BY cs.opened_at DESC
    LIMIT 1;
    IF FOUND THEN
      _session_id := _session.id;
      _session_terminal := _session.terminal_name;
    END IF;
  END IF;

  IF _session_id IS NULL AND NOT _offline THEN
    SELECT cs.id, cs.terminal_name INTO _session
    FROM public.cash_sessions cs
    WHERE cs.company_id = _comp AND cs.status = 'open' AND cs.user_id = _uid
    ORDER BY cs.opened_at DESC
    LIMIT 1;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Nenhum caixa aberto para o operador. Abra o caixa antes de vender.';
    END IF;
    _session_id := _session.id;
    _session_terminal := _session.terminal_name;
  END IF;

  _terminal := COALESCE(
    NULLIF(trim(coalesce(_terminal_id, '')), ''),
    NULLIF(trim(coalesce(_offline_terminal_id, '')), ''),
    NULLIF(trim(coalesce(_session_terminal, '')), '')
  );

  IF _customer_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.customers c
    WHERE c.id = _customer_id AND c.company_id = _comp
  ) THEN
    RAISE EXCEPTION 'Cliente não encontrado ou pertence a outra empresa.';
  END IF;

  -- Itens validados contra o catálogo, com lock ordenado por produto e por
  -- variação: dois caixas com carrinhos cruzados não deadlockam nem vendem
  -- a mesma unidade (a rejeição acima do disponível é do núcleo, 38.4).
  FOR _line IN
    SELECT DISTINCT (elem ->> 'id')::uuid AS product_id
    FROM jsonb_array_elements(_items_arr) AS elem
    ORDER BY 1
  LOOP
    PERFORM 1 FROM public.products p
    WHERE p.id = _line.product_id AND p.company_id = _comp
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Produto % não encontrado ou pertence a outra empresa.', _line.product_id;
    END IF;
  END LOOP;

  FOR _line IN
    SELECT DISTINCT (elem ->> 'variant_id')::uuid AS variant_id
    FROM jsonb_array_elements(_items_arr) AS elem
    WHERE NULLIF(trim(coalesce(elem ->> 'variant_id', '')), '') IS NOT NULL
    ORDER BY 1
  LOOP
    PERFORM 1 FROM public.product_variants v
    WHERE v.id = _line.variant_id AND v.company_id = _comp
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Variação % não encontrada ou pertence a outra empresa.', _line.variant_id;
    END IF;
  END LOOP;

  FOR _item IN SELECT * FROM jsonb_array_elements(_items_arr)
  LOOP
    _qty := COALESCE((_item ->> 'qty')::numeric, (_item ->> 'quantity')::numeric, 0);
    IF _qty <= 0 OR _qty > 100000 THEN
      RAISE EXCEPTION 'Quantidade inválida no item da venda.';
    END IF;
    _client_price := NULLIF(_item ->> 'price', '')::numeric;

    SELECT p.id, p.name, p.price, p.cost, p.active, p.unit
    INTO _prod
    FROM public.products p
    WHERE p.id = (_item ->> 'id')::uuid AND p.company_id = _comp;

    IF NOT _offline AND NOT COALESCE(_prod.active, false) THEN
      RAISE EXCEPTION 'Produto % está inativo e não pode ser vendido.', _prod.name;
    END IF;

    _item_variant_id := NULL;
    _item_variant_name := NULL;
    _server_price := ROUND(COALESCE(_prod.price, 0), 2);
    IF NULLIF(trim(coalesce(_item ->> 'variant_id', '')), '') IS NOT NULL THEN
      SELECT v.id, v.product_id, v.name, v.price, v.stock, v.active, v.stock_initialized
      INTO _variant
      FROM public.product_variants v
      WHERE v.id = (_item ->> 'variant_id')::uuid AND v.company_id = _comp;

      IF _variant.product_id <> _prod.id THEN
        RAISE EXCEPTION 'Variação % não pertence ao produto %.', _variant.name, _prod.name;
      END IF;
      IF NOT _offline AND NOT COALESCE(_variant.active, false) THEN
        RAISE EXCEPTION 'Variação % está inativa e não pode ser vendida.', _variant.name;
      END IF;
      IF _variant.price IS NOT NULL THEN
        _server_price := ROUND(_variant.price, 2);
      END IF;
      _item_variant_id := _variant.id;
      _item_variant_name := _variant.name;
    END IF;

    IF _server_price < 0 THEN
      RAISE EXCEPTION 'Preço inválido no catálogo para %.', _prod.name;
    END IF;

    -- Preço do servidor manda: online, divergência rejeita para revisão do
    -- operador (nunca cobra outro valor em silêncio); offline sincronizado
    -- preserva o preço histórico da venda já realizada no terminal.
    IF _offline AND _client_price IS NOT NULL AND _client_price >= 0 THEN
      _server_price := ROUND(_client_price, 2);
    ELSIF _client_price IS NOT NULL AND ABS(ROUND(_client_price, 2) - _server_price) > 0.01 THEN
      RAISE EXCEPTION
        'Preço atualizado no catálogo para %: tela %, servidor %. Atualize o carrinho e tente novamente.',
        _prod.name, ROUND(_client_price, 2), _server_price;
    END IF;

    _subtotal := ROUND(_subtotal + (_qty * _server_price), 2);
    _validated_items := _validated_items || jsonb_build_object(
      'product_id', _prod.id,
      'product_name', _prod.name,
      'variant_id', _item_variant_id,
      'variant_name', _item_variant_name,
      'qty', _qty,
      'unit_price', _server_price,
      'unit_cost', ROUND(COALESCE(_prod.cost, 0), 4),
      'unit', COALESCE(_prod.unit, 'UN'),
      'total', ROUND(_qty * _server_price, 2)
    );
  END LOOP;

  IF _discount_val < 0 OR _surcharge_val < 0 OR _delivery_val < 0 OR _service_val < 0 THEN
    RAISE EXCEPTION 'Desconto, acréscimo e taxas não podem ser negativos.';
  END IF;
  IF _discount_val > _subtotal THEN
    RAISE EXCEPTION 'Desconto (%) maior que o subtotal (%).', _discount_val, _subtotal;
  END IF;

  _max_discount := CASE
    WHEN _discount_mode = 'all' THEN _subtotal
    WHEN _discount_mode = 'limited'
      THEN ROUND(_subtotal * COALESCE(_max_discount_percent, 0) / 100, 2)
    ELSE 0
  END;
  IF _discount_val > _max_discount + 0.009 THEN
    IF _offline THEN
      -- A venda já aconteceu com o desconto concedido: registra a divergência
      -- para tratamento autorizado em vez de travar a sincronização.
      _discount_over_limit := true;
    ELSE
      RAISE EXCEPTION 'Desconto acima do permitido para o seu cargo (máximo %).', _max_discount;
    END IF;
  END IF;

  _grand_total := GREATEST(0, ROUND(
    _subtotal - _discount_val + _surcharge_val + _delivery_val + _service_val, 2
  ));

  -- Pagamentos: estado honesto, troco líquido e saldo a receber (38.13).
  FOR _pay IN SELECT * FROM jsonb_array_elements(_payments_arr)
  LOOP
    DECLARE
      _method text := lower(trim(coalesce(_pay ->> 'method', _pay ->> 'payment_method', '')));
      _amount numeric := ROUND(COALESCE((_pay ->> 'amount')::numeric, 0), 2);
      _status text := lower(trim(coalesce(_pay ->> 'status', 'manual_registered')));
      _inst_count integer := COALESCE(NULLIF(_pay ->> 'installments', '')::integer, 1);
    BEGIN
      IF _method NOT IN (
        'dinheiro', 'pix', 'debito', 'credito', 'fiado',
        'vale_presente', 'vale_alimentacao', 'vale_refeicao',
        'credito_cliente', 'transferencia'
      ) THEN
        RAISE EXCEPTION 'Forma de pagamento inválida: %.', _method;
      END IF;
      IF _amount <= 0 THEN
        RAISE EXCEPTION 'Valor inválido na forma de pagamento %.', _method;
      END IF;
      IF _inst_count < 1 OR _inst_count > 12 THEN
        RAISE EXCEPTION 'Parcelamento inválido (%x): permitido de 1 a 12x.', _inst_count;
      END IF;
      IF _inst_count > 1 AND _method <> 'credito' THEN
        RAISE EXCEPTION 'Parcelamento só é permitido no cartão de crédito.';
      END IF;
      -- Confirmação de provedor nunca vem do cliente: sem webhook assinado,
      -- o registro é manual (Pix estático conferido pelo operador).
      IF _status NOT IN ('manual_registered', 'charge_generated') THEN
        _status := 'manual_registered';
      END IF;
      IF _status = 'charge_generated' AND _method <> 'pix' THEN
        RAISE EXCEPTION 'Cobrança gerada só se aplica ao Pix.';
      END IF;

      _total_promised := ROUND(_total_promised + _amount, 2);
      IF _status = 'charge_generated' OR _method = 'fiado' THEN
        _pending_receipt := ROUND(_pending_receipt + _amount, 2);
      ELSE
        _total_received := ROUND(_total_received + _amount, 2);
        IF _method = 'dinheiro' THEN
          _cash_received := ROUND(_cash_received + _amount, 2);
        END IF;
      END IF;

      _validated_payments := _validated_payments || jsonb_build_object(
        'method', _method,
        'amount_received', _amount,
        'amount', _amount,
        'change_amount', 0,
        'installments', CASE WHEN _method = 'credito' THEN _inst_count ELSE 1 END,
        'status', _status,
        'reference_code', NULLIF(trim(coalesce(_pay ->> 'reference_code', '')), ''),
        'brand', NULLIF(trim(coalesce(_pay ->> 'brand', '')), '')
      );
    END;
  END LOOP;

  IF _grand_total > 0 AND jsonb_array_length(_validated_payments) = 0 THEN
    RAISE EXCEPTION 'Informe ao menos uma forma de pagamento.';
  END IF;

  _excess := GREATEST(0, ROUND(_total_promised - _grand_total, 2));
  _change := LEAST(_cash_received, _excess);
  IF _excess > _change + 0.009 THEN
    RAISE EXCEPTION 'Valor pago acima do total sem dinheiro suficiente para troco: reduza Pix/cartão ao valor devido.';
  END IF;

  _remaining := GREATEST(0, ROUND(_grand_total - (_total_received - _change), 2));
  IF _remaining - _pending_receipt > 0.009 AND NOT COALESCE(_allow_partial, false) THEN
    RAISE EXCEPTION 'Valor pago (%) é menor que o total da venda (%).',
      ROUND(_total_received - _change, 2), _grand_total;
  END IF;

  -- Troco sai do dinheiro (última modalidade em dinheiro primeiro): o
  -- aplicado soma exatamente o devido e a gaveta fica com o líquido.
  _change_left := _change;
  FOR _idx IN REVERSE jsonb_array_length(_validated_payments) - 1 .. 0
  LOOP
    EXIT WHEN _change_left <= 0;
    IF (_validated_payments -> _idx ->> 'method') = 'dinheiro'
       AND (_validated_payments -> _idx ->> 'status') <> 'charge_generated' THEN
      DECLARE
        _alloc numeric := LEAST(
          (_validated_payments -> _idx ->> 'amount_received')::numeric, _change_left
        );
      BEGIN
        _validated_payments := jsonb_set(
          _validated_payments, ARRAY[_idx::text, 'change_amount'], to_jsonb(_alloc)
        );
        _validated_payments := jsonb_set(
          _validated_payments, ARRAY[_idx::text, 'amount'],
          to_jsonb(ROUND((_validated_payments -> _idx ->> 'amount_received')::numeric - _alloc, 2))
        );
        _change_left := ROUND(_change_left - _alloc, 2);
      END;
    END IF;
  END LOOP;

  SELECT COALESCE(SUM((p ->> 'amount')::numeric), 0),
         COALESCE(SUM((p ->> 'amount')::numeric) FILTER (WHERE p ->> 'method' = 'dinheiro'), 0)
  INTO _total_applied, _cash_net
  FROM jsonb_array_elements(_validated_payments) AS p;

  _primary_method := CASE
    WHEN jsonb_array_length(_validated_payments) > 1 THEN 'multiplo'
    WHEN jsonb_array_length(_validated_payments) = 1
      THEN _validated_payments -> 0 ->> 'method'
    ELSE 'dinheiro'
  END;

  -- Revisão 3 §6.4: pagamentos divididos/divisão da conta são Pro+ e
  -- o BACKEND rejeita fora do plano (não só a UI). Venda offline já
  -- realizada é reconciliação e preserva o que foi cobrado no
  -- terminal; venda nova online no Essencial com 2+ formas ou
  -- split_people > 1 bloqueia aqui.
  IF NOT _offline
     AND (jsonb_array_length(_validated_payments) > 1
          OR COALESCE(_split_people, 1) > 1) THEN
    PERFORM public.assert_plan_subfeature(_comp, 'pagamentos_divididos');
  END IF;

  -- Contexto confiável explícito (substitui o patch por regex da 37.5 neste
  -- fluxo): as gravações abaixo são do checkout autorizado e validado acima.
  PERFORM set_config('nexa.trusted_rpc', 'true', true);

  -- Numeração transacional por empresa + rechecagem de replay sob o lock do
  -- contador: duas tentativas concorrentes da mesma operação serializam e a
  -- segunda devolve a venda da primeira, sem duplicar nada.
  INSERT INTO public.company_sale_counters (company_id, next_number)
  VALUES (_comp, 1)
  ON CONFLICT (company_id) DO NOTHING;

  PERFORM 1 FROM public.company_sale_counters
  WHERE company_id = _comp
  FOR UPDATE;

  SELECT s.id, s.number, s.receipt_number, s.total, s.change_amount, s.remaining_amount,
         COALESCE((SELECT SUM(sp.amount) FROM public.sale_payments sp WHERE sp.sale_id = s.id), 0) AS applied
  INTO _existing
  FROM public.sales s
  WHERE s.company_id = _comp
    AND (s.client_operation_id = _op_uuid OR s.idempotency_key = _op_uuid)
  LIMIT 1;

  IF FOUND THEN
    RETURN QUERY SELECT _existing.id, _existing.number, _existing.receipt_number,
      true, _existing.total, _existing.applied, _existing.change_amount, _existing.remaining_amount;
    RETURN;
  END IF;

  UPDATE public.company_sale_counters
  SET next_number = next_number + 1, updated_at = now()
  WHERE company_id = _comp
  RETURNING next_number - 1 INTO _sale_num;

  BEGIN
    INSERT INTO public.sales (
      company_id, session_id, cash_session_id, user_id, number,
      subtotal, discount, surcharge, surcharge_amount, delivery_fee, service_fee,
      total, total_amount, payment_method, amount_paid, change_amount,
      remaining_amount, remaining_balance, split_people, status,
      idempotency_key, client_operation_id, customer_id,
      customer_name, customer_address, customer_phone,
      terminal_id, synced_from_offline, offline_terminal_id, offline_created_at,
      offline_auth_jti
    ) VALUES (
      _comp, _session_id, _session_id, _uid, _sale_num,
      _subtotal, _discount_val, _surcharge_val, _surcharge_val, _delivery_val, _service_val,
      _grand_total, _grand_total, _primary_method,
      ROUND(_total_received - _change, 2), _change,
      _remaining, _remaining,
      LEAST(20, GREATEST(1, COALESCE(_split_people, 1))), 'completed',
      _op_uuid, _op_uuid, _customer_id,
      NULLIF(trim(coalesce(_customer_name, '')), ''),
      NULLIF(trim(coalesce(_customer_address, '')), ''),
      NULLIF(trim(coalesce(_customer_phone, '')), ''),
      _terminal, _offline,
      NULLIF(trim(coalesce(_offline_terminal_id, '')), ''),
      _offline_created_at, _offline_auth_jti
    )
    RETURNING id INTO _sale_id;
  EXCEPTION WHEN unique_violation THEN
    -- Corrida fora do lock do contador (ex.: operação gravada por outro
    -- caminho): devolve a venda existente em vez de erro/duplicidade.
    SELECT s.id, s.number, s.receipt_number, s.total, s.change_amount, s.remaining_amount,
           COALESCE((SELECT SUM(sp.amount) FROM public.sale_payments sp WHERE sp.sale_id = s.id), 0) AS applied
    INTO _existing
    FROM public.sales s
    WHERE s.company_id = _comp
      AND (s.client_operation_id = _op_uuid OR s.idempotency_key = _op_uuid)
    LIMIT 1;
    IF FOUND THEN
      RETURN QUERY SELECT _existing.id, _existing.number, _existing.receipt_number,
        true, _existing.total, _existing.applied, _existing.change_amount, _existing.remaining_amount;
      RETURN;
    END IF;
    RAISE;
  END;

  -- Comprovante alocado na mesma transação (sem janela venda-sem-número).
  _receipt_num := public.allocate_next_receipt_number(_sale_id);

  FOR _item IN SELECT * FROM jsonb_array_elements(_validated_items)
  LOOP
    INSERT INTO public.sale_items (
      sale_id, product_id, product_name, product_name_snapshot, unit_snapshot,
      variant_id, variant_name_snapshot, quantity, unit_price, price, total,
      cost_price, unit_cost_at_sale, cost_source, cost_is_estimated
    ) VALUES (
      _sale_id,
      (_item ->> 'product_id')::uuid,
      _item ->> 'product_name',
      _item ->> 'product_name',
      _item ->> 'unit',
      NULLIF(_item ->> 'variant_id', '')::uuid,
      NULLIF(_item ->> 'variant_name', ''),
      (_item ->> 'qty')::numeric,
      (_item ->> 'unit_price')::numeric,
      (_item ->> 'unit_price')::numeric,
      (_item ->> 'total')::numeric,
      (_item ->> 'unit_cost')::numeric,
      (_item ->> 'unit_cost')::numeric,
      'historical', false
    );
  END LOOP;

  -- Baixa pelo núcleo, agregada por produto em ordem de lock. Online rejeita
  -- acima do disponível; offline sincronizado registra a divergência
  -- quantificada no ledger e em offline_stock_divergences (38.4/38.18).
  FOR _line IN
    SELECT (elem ->> 'product_id')::uuid AS product_id,
           SUM((elem ->> 'qty')::numeric) AS quantity
    FROM jsonb_array_elements(_validated_items) AS elem
    GROUP BY 1
    ORDER BY 1
  LOOP
    _movement := public.apply_stock_movement_tx(
      p_company_id := _comp,
      p_product_id := _line.product_id,
      p_movement_type := 'sale',
      p_quantity_delta := -_line.quantity,
      p_reference_type := CASE WHEN _offline THEN 'offline_sale' ELSE 'sale' END,
      p_reference_id := _sale_id::text,
      p_idempotency_key := 'sale:' || _sale_id::text || ':' || _line.product_id::text,
      p_reason := CASE WHEN _offline
        THEN format('Venda offline sincronizada #%s (terminal %s)', _sale_num, trim(_offline_terminal_id))
        ELSE format('Venda #%s', _sale_num) END,
      p_actor_user_id := _uid,
      p_allow_negative := _offline
    );

    IF _offline AND COALESCE((_movement ->> 'divergence_quantity')::numeric, 0) > 0 THEN
      SELECT p.name INTO _prod FROM public.products p WHERE p.id = _line.product_id;
      INSERT INTO public.offline_stock_divergences (
        company_id, terminal_id, client_operation_id, sale_id, product_id,
        product_name, expected_local_stock, central_stock_at_sync,
        sold_offline_qty, resolution_status
      ) VALUES (
        _comp, trim(_offline_terminal_id), _op_text,
        _sale_id, _line.product_id, COALESCE(_prod.name, 'Produto'), NULL,
        COALESCE((_movement ->> 'balance_before')::numeric, 0),
        _line.quantity, 'pending_review'
      );
      _divergences := _divergences || jsonb_build_object(
        'product_id', _line.product_id,
        'divergence_quantity', (_movement ->> 'divergence_quantity')::numeric
      );
    END IF;
  END LOOP;

  -- Variação baixa o próprio saldo (sub-saldo do físico já baixado acima).
  FOR _line IN
    SELECT (elem ->> 'variant_id')::uuid AS variant_id,
           SUM((elem ->> 'qty')::numeric) AS quantity
    FROM jsonb_array_elements(_validated_items) AS elem
    WHERE NULLIF(elem ->> 'variant_id', '') IS NOT NULL
    GROUP BY 1
    ORDER BY 1
  LOOP
    SELECT v.id, v.name, v.stock, v.stock_initialized INTO _variant
    FROM public.product_variants v
    WHERE v.id = _line.variant_id AND v.company_id = _comp;

    IF NOT COALESCE(_variant.stock_initialized, false)
       AND COALESCE(_variant.stock, 0) < _line.quantity THEN
      -- Abertura legada: aloca do físico do pai (já validado/baixado pelo
      -- núcleo) e marca inicializada; depois disso, saldo zerado é zerado.
      _variant_openings := _variant_openings || jsonb_build_object(
        'variant_id', _variant.id, 'variant_name', _variant.name,
        'opening_quantity', ROUND(_line.quantity - COALESCE(_variant.stock, 0), 4)
      );
      UPDATE public.product_variants
      SET stock = _line.quantity, stock_initialized = true
      WHERE id = _variant.id AND company_id = _comp;
      _variant.stock := _line.quantity;
    END IF;

    IF COALESCE(_variant.stock, 0) < _line.quantity THEN
      IF NOT _offline THEN
        RAISE EXCEPTION 'Estoque insuficiente na variação %: saldo %, venda exige %.',
          _variant.name, COALESCE(_variant.stock, 0), _line.quantity;
      END IF;
      _divergences := _divergences || jsonb_build_object(
        'variant_id', _variant.id, 'variant_name', _variant.name,
        'divergence_quantity', ROUND(_line.quantity - COALESCE(_variant.stock, 0), 4)
      );
    END IF;

    UPDATE public.product_variants
    SET stock = GREATEST(0, COALESCE(stock, 0) - _line.quantity),
        stock_initialized = true
    WHERE id = _variant.id AND company_id = _comp;
  END LOOP;

  -- Pagamentos gravados com estado, taxa e recebíveis (38.13).
  _base_date := COALESCE(_offline_created_at::date, CURRENT_DATE);
  FOR _pay IN SELECT * FROM jsonb_array_elements(_validated_payments)
  LOOP
    _installments := COALESCE((_pay ->> 'installments')::integer, 1);

    SELECT f.fee_percent, f.extra_installment_percent, f.settlement_days
    INTO _fee_config
    FROM public.payment_fee_configs f
    WHERE f.company_id = _comp AND f.payment_method = (_pay ->> 'method')
    LIMIT 1;

    IF FOUND THEN
      _fee_percent := ROUND(
        COALESCE(_fee_config.fee_percent, 0)
        + COALESCE(_fee_config.extra_installment_percent, 0) * GREATEST(0, _installments - 1),
        2
      );
      _settlement_days := GREATEST(0, COALESCE(_fee_config.settlement_days, 0));
    ELSE
      -- Sem configuração da empresa, nenhuma taxa é inventada; só o prazo
      -- padrão de liquidação do cartão é aplicado aos recebíveis.
      _fee_percent := 0;
      _settlement_days := CASE WHEN (_pay ->> 'method') = 'credito' THEN 30
                               WHEN (_pay ->> 'method') = 'debito' THEN 1
                               ELSE 0 END;
    END IF;

    _fee_amount := ROUND((_pay ->> 'amount')::numeric * _fee_percent / 100, 2);
    _net_amount := ROUND((_pay ->> 'amount')::numeric - _fee_amount, 2);

    INSERT INTO public.sale_payments (
      company_id, sale_id, payment_method, method, amount, amount_received,
      change_amount, installments, card_fee_percent, card_fee_amount,
      net_amount, reference_code, status, capture_mode, verified_by_provider,
      confirmation_source
    ) VALUES (
      _comp, _sale_id, _pay ->> 'method', _pay ->> 'method',
      (_pay ->> 'amount')::numeric, (_pay ->> 'amount_received')::numeric,
      (_pay ->> 'change_amount')::numeric, _installments,
      _fee_percent, _fee_amount, _net_amount,
      NULLIF(_pay ->> 'reference_code', ''),
      _pay ->> 'status', 'manual', false,
      CASE WHEN (_pay ->> 'status') = 'charge_generated'
        THEN 'charge_generated_static_pix' ELSE 'operator_manual' END
    )
    RETURNING id INTO _payment_id;

    -- Cartão gera recebível por parcela com vencimento (38.13/38.16).
    IF (_pay ->> 'method') IN ('credito', 'debito')
       AND (_pay ->> 'amount')::numeric > 0 THEN
      _allocated := 0;
      FOR _inst IN 1 .. _installments
      LOOP
        _inst_gross := CASE
          WHEN _inst = _installments
            THEN ROUND((_pay ->> 'amount')::numeric - _allocated, 2)
          ELSE FLOOR((_pay ->> 'amount')::numeric * 100 / _installments) / 100
        END;
        _allocated := ROUND(_allocated + _inst_gross, 2);
        _inst_fee := ROUND(_inst_gross * _fee_percent / 100, 2);

        INSERT INTO public.card_receivables (
          company_id, sale_id, sale_payment_id, brand, modality, installments,
          installment_number, installment_count, gross_amount, fee_percent,
          fee_amount, net_amount, expected_date, settled, status
        ) VALUES (
          _comp, _sale_id, _payment_id,
          COALESCE(NULLIF(_pay ->> 'brand', ''), 'Cartão'),
          CASE WHEN (_pay ->> 'method') = 'debito' THEN 'debit'
               WHEN _installments > 1 THEN 'credit_installment'
               ELSE 'credit' END,
          _installments, _inst, _installments, _inst_gross, _fee_percent,
          _inst_fee, ROUND(_inst_gross - _inst_fee, 2),
          _base_date + _settlement_days + (30 * (_inst - 1)),
          false, 'pending'
        )
        ON CONFLICT (sale_payment_id, installment_number)
          WHERE sale_payment_id IS NOT NULL
        DO NOTHING;
      END LOOP;
    END IF;
  END LOOP;

  -- Parcial/fiado/cobrança gerada: saldo vira conta a receber (38.13).
  IF _remaining > 0.009 THEN
    INSERT INTO public.financial_entries (
      company_id, kind, expense_type, category, description, party_name,
      document_number, amount, due_date, paid, notes, sale_id, source
    )
    SELECT
      _comp, 'income', 'variable', 'Contas a receber — vendas',
      format('Saldo da venda #%s', _sale_num),
      NULLIF(trim(coalesce(_customer_name, '')), ''),
      _sale_num::text, _remaining,
      _base_date + LEAST(365, GREATEST(0, COALESCE(_receivable_due_days, 30))),
      false,
      format('Gerado pelo checkout (38.13); operação %s.', _op_text),
      _sale_id, 'sale_remaining'
    WHERE NOT EXISTS (
      SELECT 1 FROM public.financial_entries fe
      WHERE fe.sale_id = _sale_id AND fe.source = 'sale_remaining'
    );
  END IF;

  _payload := jsonb_build_object(
    'sale_id', _sale_id,
    'number', _sale_num,
    'receipt_number', _receipt_num,
    'client_operation_id', _op_text,
    'company_id', _comp,
    'operator_id', _uid,
    'terminal_id', _terminal,
    'cash_session_id', _session_id,
    'customer_id', _customer_id,
    'subtotal', _subtotal,
    'discount', _discount_val,
    'surcharge', _surcharge_val,
    'delivery_fee', _delivery_val,
    'service_fee', _service_val,
    'total', _grand_total,
    'amount_applied', _total_applied,
    'amount_received_net', ROUND(_total_received - _change, 2),
    'change_amount', _change,
    'cash_net', _cash_net,
    'remaining_amount', _remaining,
    'payment_method', _primary_method,
    'items', _validated_items,
    'payments', _validated_payments,
    'synced_from_offline', _offline,
    'offline_created_at', _offline_created_at,
    'discount_over_limit', _discount_over_limit,
    'stock_divergences', _divergences,
    'variant_openings', _variant_openings
  );

  INSERT INTO public.audit_logs (
    company_id, user_id, entity_type, entity_id, action, new_data, details
  ) VALUES (
    _comp, _uid, 'sale', _sale_id, 'sale.created', _payload,
    CASE WHEN _offline
      THEN format('Venda offline sincronizada #%s (operação %s).', _sale_num, _op_text)
      ELSE format('Venda #%s finalizada no checkout (operação %s).', _sale_num, _op_text)
    END
  );

  INSERT INTO public.integration_outbox_events (
    company_id, event_type, aggregate_type, aggregate_id, payload, status
  ) VALUES (
    _comp, 'sale.created', 'sale', _sale_id, _payload, 'pending'
  );

  RETURN QUERY SELECT _sale_id, _sale_num, _receipt_num, false,
    _grand_total, _total_applied, _change, _remaining;
END;
$function$;

REVOKE ALL ON FUNCTION public.checkout_sale_v2(jsonb, jsonb, numeric, numeric, numeric, numeric, integer, boolean, text, text, text, text, text, text, timestamptz, uuid, text, uuid, uuid, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.checkout_sale_v2(jsonb, jsonb, numeric, numeric, numeric, numeric, integer, boolean, text, text, text, text, text, text, timestamptz, uuid, text, uuid, uuid, integer) FROM anon;
GRANT EXECUTE ON FUNCTION public.checkout_sale_v2(jsonb, jsonb, numeric, numeric, numeric, numeric, integer, boolean, text, text, text, text, text, text, timestamptz, uuid, text, uuid, uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.checkout_sale_v2(jsonb, jsonb, numeric, numeric, numeric, numeric, integer, boolean, text, text, text, text, text, text, timestamptz, uuid, text, uuid, uuid, integer) TO service_role;

-- Revisão 3 §6.3: o trigger de licença barrava a BAIXA DE ESTOQUE
-- (UPDATE em products) da venda offline legítima sincronizada pelo
-- checkout real com licença suspensa — a venda passava no INSERT de
-- sales e morria no efeito interno. Exceção escopada: só dentro da
-- transação do checkout que validou a autorização offline daquela
-- empresa (GUC nexa.offline_reconciliation = company_id, ligado
-- apenas após assert_offline_sale_authorization). Operação nova
-- direta continua bloqueada com licença suspensa/vencida.
CREATE OR REPLACE FUNCTION public.enforce_active_license_for_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_company_id uuid;
  v_state jsonb;
  v_is_offline_sync boolean := false;
BEGIN
  IF TG_OP = 'DELETE'
     AND public.company_purge_delete_authorized(
           NULLIF(to_jsonb(OLD) ->> 'company_id', '')::uuid) THEN
    RETURN OLD;
  END IF;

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

  IF coalesce(current_setting('nexa.offline_reconciliation', true), '')
       = v_company_id::text THEN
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
