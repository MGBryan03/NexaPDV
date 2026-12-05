-- ==============================================================================
-- FASE 37.1 — Ciclo de Vida de Autenticação, Revogação Imediata e Bloqueio RLS
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.is_company_operational(_company_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN _company_id IS NULL THEN false
    WHEN EXISTS (
      SELECT 1
      FROM public.saas_subscriptions s
      WHERE s.company_id = _company_id
        AND lower(coalesce(s.status, 'ativo')) IN ('suspenso', 'bloqueado', 'cancelado', 'inativo', 'suspended', 'canceled')
    ) THEN false
    ELSE EXISTS (SELECT 1 FROM public.companies c WHERE c.id = _company_id)
  END;
$$;

CREATE OR REPLACE FUNCTION public.current_company_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT up.company_id
  FROM public.user_profiles up
  WHERE up.id = auth.uid()
    AND up.company_id IS NOT NULL
    AND lower(coalesce(up.status, 'pendente')) = 'ativo'
    AND (
      coalesce(up.is_superadmin, false) = true
      OR public.is_company_operational(up.company_id)
    )
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.auth_company_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.current_company_id();
$$;

CREATE OR REPLACE FUNCTION public.get_my_company_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.current_company_id();
$$;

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
  SELECT id, company_id, role, role_id, status, is_superadmin
  INTO v_profile
  FROM public.user_profiles
  WHERE id = auth.uid();

  IF NOT FOUND
     OR lower(coalesce(v_profile.status, 'pendente')) <> 'ativo'
     OR v_profile.company_id IS NULL
     OR NOT public.is_company_operational(v_profile.company_id)
  THEN
    RETURN false;
  END IF;

  IF v_profile.role IN ('admin', 'proprietario', 'owner') THEN
    RETURN true;
  END IF;

  IF v_profile.role_id IS NULL THEN
    RETURN false;
  END IF;

  SELECT * INTO v_role
  FROM public.company_roles
  WHERE id = v_profile.role_id
    AND company_id = v_profile.company_id;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  RETURN CASE p_perm
    WHEN 'can_sell' THEN v_role.can_sell
    WHEN 'can_manage_products' THEN v_role.can_manage_products
    WHEN 'can_move_stock' THEN v_role.can_move_stock
    WHEN 'can_view_costs' THEN v_role.can_view_costs
    WHEN 'can_view_profits' THEN v_role.can_view_profits
    WHEN 'can_configure_company' THEN v_role.can_configure_company
    WHEN 'cancel_sale' THEN v_role.cancel_sale_mode <> 'none'
    WHEN 'close_cash' THEN v_role.close_cash_mode <> 'none'
    WHEN 'manage_users' THEN v_role.manage_users_mode <> 'none'
    ELSE false
  END;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_my_permissions()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _result jsonb;
  _is_active boolean;
  _company_ok boolean;
BEGIN
  SELECT
    (lower(coalesce(up.status, 'pendente')) = 'ativo'),
    public.is_company_operational(up.company_id)
  INTO _is_active, _company_ok
  FROM public.user_profiles up
  WHERE up.id = _uid;

  IF NOT FOUND OR NOT coalesce(_is_active, false) OR NOT coalesce(_company_ok, false) THEN
    RETURN jsonb_build_object(
      'user_id', _uid,
      'company_id', NULL,
      'status', coalesce((SELECT status FROM public.user_profiles WHERE id = _uid), 'bloqueado'),
      'company_operational', coalesce(_company_ok, false),
      'can_sell', false,
      'can_manage_products', false,
      'can_move_stock', false,
      'can_view_costs', false,
      'cancel_sale_mode', 'none',
      'discount_mode', 'none',
      'max_discount_percent', 0,
      'close_cash_mode', 'none',
      'can_view_profits', false,
      'manage_users_mode', 'none',
      'can_configure_company', false
    );
  END IF;

  SELECT jsonb_build_object(
    'user_id', up.id,
    'company_id', up.company_id,
    'full_name', up.full_name,
    'email', COALESCE(up.email, au.email),
    'status', up.status,
    'company_operational', true,
    'role_id', cr.id,
    'role_slug', COALESCE(cr.slug, up.role),
    'role_name', COALESCE(cr.name, up.role),
    'can_sell', COALESCE(cr.can_sell, up.role IN ('owner', 'proprietario', 'admin')),
    'can_manage_products', COALESCE(cr.can_manage_products, up.role IN ('owner', 'proprietario', 'admin')),
    'can_move_stock', COALESCE(cr.can_move_stock, up.role IN ('owner', 'proprietario', 'admin')),
    'can_view_costs', COALESCE(cr.can_view_costs, up.role IN ('owner', 'proprietario', 'admin')),
    'cancel_sale_mode', COALESCE(cr.cancel_sale_mode, CASE WHEN up.role IN ('owner', 'proprietario', 'admin') THEN 'all' ELSE 'none' END),
    'discount_mode', COALESCE(cr.discount_mode, CASE WHEN up.role IN ('owner', 'proprietario', 'admin') THEN 'unlimited' ELSE 'none' END),
    'max_discount_percent', COALESCE(cr.max_discount_percent, CASE WHEN up.role IN ('owner', 'proprietario', 'admin') THEN 100 ELSE 0 END),
    'close_cash_mode', COALESCE(cr.close_cash_mode, CASE WHEN up.role IN ('owner', 'proprietario', 'admin') THEN 'all' ELSE 'none' END),
    'can_view_profits', COALESCE(cr.can_view_profits, up.role IN ('owner', 'proprietario', 'admin')),
    'manage_users_mode', COALESCE(cr.manage_users_mode, CASE WHEN up.role IN ('owner', 'proprietario', 'admin') THEN 'all' ELSE 'none' END),
    'can_configure_company', COALESCE(cr.can_configure_company, up.role IN ('owner', 'proprietario', 'admin'))
  )
  INTO _result
  FROM public.user_profiles up
  JOIN auth.users au ON au.id = up.id
  LEFT JOIN public.company_roles cr ON cr.id = up.role_id
  WHERE up.id = _uid;

  RETURN _result;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_user_profile_auth_lifecycle()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_new_status text := lower(coalesce(NEW.status, 'pendente'));
BEGIN
  IF v_new_status IN ('bloqueado', 'desligado', 'suspenso', 'inativo')
     OR (OLD.company_id IS NOT NULL AND NEW.company_id IS NULL)
  THEN
    DELETE FROM auth.sessions WHERE user_id = NEW.id;
    UPDATE auth.refresh_tokens
      SET revoked = true, updated_at = now()
      WHERE user_id = NEW.id::text AND coalesce(revoked, false) = false;
    UPDATE auth.users
      SET banned_until = 'infinity'::timestamptz, updated_at = now()
      WHERE id = NEW.id;
  ELSIF v_new_status = 'ativo' AND lower(coalesce(OLD.status, '')) IN ('bloqueado', 'desligado', 'suspenso', 'inativo') THEN
    UPDATE auth.users
      SET banned_until = NULL, updated_at = now()
      WHERE id = NEW.id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_user_profile_auth_lifecycle ON public.user_profiles;
CREATE TRIGGER trg_sync_user_profile_auth_lifecycle
AFTER UPDATE OF status, company_id ON public.user_profiles
FOR EACH ROW
EXECUTE FUNCTION public.sync_user_profile_auth_lifecycle();

CREATE OR REPLACE FUNCTION public.update_company_member(_member_id uuid, _role_id uuid, _status text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  _comp uuid := public.auth_company_id();
  _uid uuid := auth.uid();
  _mode text;
  _current_slug text;
  _new_slug text;
  _norm_status text := lower(trim(coalesce(_status, '')));
BEGIN
  IF _comp IS NULL THEN
    RAISE EXCEPTION 'Empresa não identificada ou conta inativa.';
  END IF;

  IF _member_id = _uid THEN
    RAISE EXCEPTION 'Você não pode alterar seu próprio cargo ou bloquear sua própria conta.';
  END IF;

  IF _norm_status NOT IN ('ativo', 'bloqueado', 'desligado', 'suspenso', 'pendente') THEN
    RAISE EXCEPTION 'Status de membro inválido: %', _status;
  END IF;

  SELECT COALESCE(cr.manage_users_mode, CASE WHEN up.role IN ('owner', 'proprietario', 'admin') THEN 'all' ELSE 'none' END)
  INTO _mode
  FROM public.user_profiles up
  LEFT JOIN public.company_roles cr ON cr.id = up.role_id
  WHERE up.id = _uid AND up.company_id = _comp;

  IF COALESCE(_mode, 'none') = 'none' THEN
    RAISE EXCEPTION 'Sem permissão para gerenciar usuários.';
  END IF;

  SELECT COALESCE(cr.slug, up.role) INTO _current_slug
  FROM public.user_profiles up
  LEFT JOIN public.company_roles cr ON cr.id = up.role_id
  WHERE up.id = _member_id AND up.company_id = _comp;

  IF _current_slug IS NULL THEN
    RAISE EXCEPTION 'Colaborador não encontrado nesta empresa.';
  END IF;

  SELECT slug INTO _new_slug FROM public.company_roles WHERE id = _role_id AND company_id = _comp;

  IF _mode = 'limited' AND (_current_slug IN ('proprietario', 'gerente') OR _new_slug IN ('proprietario', 'gerente')) THEN
    RAISE EXCEPTION 'Gerentes só podem gerenciar operadores.';
  END IF;

  PERFORM set_config('app.trusted_member_update', 'true', true);
  UPDATE public.user_profiles
  SET
    role_id = CASE WHEN _norm_status = 'desligado' THEN NULL ELSE COALESCE(_role_id, role_id) END,
    role = CASE WHEN _norm_status = 'desligado' THEN 'desligado' ELSE COALESCE(_new_slug, role) END,
    status = _norm_status
  WHERE id = _member_id AND company_id = _comp;
END;
$$;

-- Permite atualização controlada via RPC SECURITY DEFINER update_company_member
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
