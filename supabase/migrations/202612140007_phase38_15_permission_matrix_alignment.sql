-- ==============================================================================
-- FASE 38.15 — Alinhamento da matriz de permissões (Equipe e Permissões)
-- Proprietário = acesso total; demais cargos = exatamente as flags/modos do
-- cargo. Corrige o desalinhamento de vocabulário front x banco
-- (unlimited/all/auth_required vs all/direct/pin/any) que fazia o banco
-- bloquear desconto/estorno/caixa de cargos que a tela liberava, e o
-- refund_sale_mode='none' herdado por todos os cargos pré-37.4.
-- Vocabulário canônico: cancel/refund direct|pin|none, discount
-- all|limited|none, close any|own|none, manage all|limited|none.
-- ==============================================================================

-- 1. Normaliza os valores gravados nos cargos para o vocabulário canônico.
UPDATE public.company_roles SET
  cancel_sale_mode = CASE lower(cancel_sale_mode)
    WHEN 'all' THEN 'direct' WHEN 'auth_required' THEN 'pin'
    WHEN 'direct' THEN 'direct' WHEN 'pin' THEN 'pin' ELSE 'none' END,
  refund_sale_mode = CASE lower(refund_sale_mode)
    WHEN 'all' THEN 'direct' WHEN 'auth_required' THEN 'pin'
    WHEN 'direct' THEN 'direct' WHEN 'pin' THEN 'pin' ELSE 'none' END,
  discount_mode = CASE lower(discount_mode)
    WHEN 'unlimited' THEN 'all' WHEN 'all' THEN 'all'
    WHEN 'limited' THEN 'limited' ELSE 'none' END,
  close_cash_mode = CASE lower(close_cash_mode)
    WHEN 'all' THEN 'any' WHEN 'full' THEN 'any' WHEN 'any' THEN 'any'
    WHEN 'own' THEN 'own' ELSE 'none' END;

-- 2. Estorno espelha o campo único "Cancelar / Estornar" da tela quando o
-- cargo nunca teve refund configurado (matriz 37.4: caixa pin/pin,
-- gerente direct/direct).
UPDATE public.company_roles
SET refund_sale_mode = cancel_sale_mode
WHERE refund_sale_mode = 'none' AND cancel_sale_mode <> 'none';

-- 3. Proprietário: matriz total gravada no cargo, sem drift.
UPDATE public.company_roles SET
  can_sell = true, can_manage_products = true, can_move_stock = true,
  can_view_costs = true, can_view_profits = true, can_configure_company = true,
  cancel_sale_mode = 'direct', refund_sale_mode = 'direct',
  discount_mode = 'all', max_discount_percent = 100,
  close_cash_mode = 'any', manage_users_mode = 'all',
  can_open_cash = true, can_perform_inventory = true,
  can_manage_suppliers = true, can_pay_suppliers = true,
  fiscal_settings_mode = 'direct', can_manage_subscription = true
WHERE lower(slug) IN ('proprietario', 'owner');

-- 4. has_company_permission: dono pelo slug do cargo também é total, e os
-- modos aceitam o vocabulário canônico e o legado.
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

  IF coalesce(v_profile.is_superadmin, false)
     OR lower(coalesce(v_profile.role, '')) IN ('admin', 'proprietario', 'owner') THEN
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

-- 5. sale_reversal_authorization_mode: dono pelo slug do cargo = direct.
CREATE OR REPLACE FUNCTION public.sale_reversal_authorization_mode(_kind text)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _comp uuid := public.auth_company_id();
  _profile record;
  _role record;
  _mode text;
BEGIN
  IF _uid IS NULL OR _comp IS NULL THEN
    RETURN 'none';
  END IF;

  SELECT p.role, p.role_id, p.status, COALESCE(p.is_superadmin, false) AS is_superadmin
  INTO _profile
  FROM public.user_profiles p
  WHERE p.id = _uid AND p.company_id = _comp;

  IF NOT FOUND OR lower(coalesce(_profile.status, 'pendente')) <> 'ativo' THEN
    RETURN 'none';
  END IF;

  IF _profile.is_superadmin OR public.is_superadmin()
     OR lower(coalesce(_profile.role, '')) IN ('admin', 'proprietario', 'owner') THEN
    RETURN 'direct';
  END IF;

  IF _profile.role_id IS NOT NULL THEN
    SELECT * INTO _role FROM public.company_roles r
    WHERE r.id = _profile.role_id AND r.company_id = _comp;
  ELSE
    SELECT * INTO _role FROM public.company_roles r
    WHERE r.company_id = _comp AND lower(r.slug) = lower(coalesce(_profile.role, ''))
    LIMIT 1;
  END IF;

  IF NOT FOUND THEN
    RETURN 'none';
  END IF;

  IF lower(_role.slug) IN ('proprietario', 'owner') THEN
    RETURN 'direct';
  END IF;

  _mode := CASE WHEN _kind = 'cancelamento'
    THEN _role.cancel_sale_mode ELSE _role.refund_sale_mode END;

  RETURN CASE lower(coalesce(_mode, 'none'))
    WHEN 'direct' THEN 'direct'
    WHEN 'all' THEN 'direct'
    WHEN 'pin' THEN 'pin'
    WHEN 'auth_required' THEN 'pin'
    ELSE 'none'
  END;
END;
$function$;

REVOKE ALL ON FUNCTION public.sale_reversal_authorization_mode(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sale_reversal_authorization_mode(text) FROM anon;
REVOKE ALL ON FUNCTION public.sale_reversal_authorization_mode(text) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.sale_reversal_authorization_mode(text) TO service_role;

-- 6. cash_close_mode: dono pelo slug do cargo = any.
CREATE OR REPLACE FUNCTION public.cash_close_mode()
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _profile record;
  _role record;
BEGIN
  SELECT p.role, p.role_id, p.company_id, p.status
  INTO _profile
  FROM public.user_profiles p
  WHERE p.id = auth.uid();
  IF NOT FOUND OR lower(coalesce(_profile.status, 'pendente')) <> 'ativo'
     OR _profile.company_id IS NULL THEN
    RETURN 'none';
  END IF;
  IF lower(coalesce(_profile.role, '')) IN ('admin', 'proprietario', 'owner') THEN
    RETURN 'any';
  END IF;
  SELECT cr.slug, cr.close_cash_mode INTO _role
  FROM public.company_roles cr
  WHERE cr.company_id = _profile.company_id
    AND (cr.id = _profile.role_id
         OR (_profile.role_id IS NULL AND lower(cr.slug) = lower(coalesce(_profile.role, ''))))
  LIMIT 1;
  IF NOT FOUND THEN
    RETURN 'none';
  END IF;
  IF lower(_role.slug) IN ('proprietario', 'owner') THEN
    RETURN 'any';
  END IF;
  RETURN CASE lower(coalesce(_role.close_cash_mode, 'none'))
    WHEN 'any' THEN 'any'
    WHEN 'all' THEN 'any'
    WHEN 'full' THEN 'any'
    WHEN 'own' THEN 'own'
    ELSE 'none'
  END;
END;
$function$;

-- 7. get_my_permissions: dono (perfil ou slug do cargo) recebe a matriz
-- total no vocabulário canônico, independente de drift na linha do cargo.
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
      'refund_sale_mode', 'none',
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
    'can_sell', _owner OR COALESCE(cr.can_sell, false),
    'can_manage_products', _owner OR COALESCE(cr.can_manage_products, false),
    'can_move_stock', _owner OR COALESCE(cr.can_move_stock, false),
    'can_view_costs', _owner OR COALESCE(cr.can_view_costs, false),
    'cancel_sale_mode', CASE WHEN _owner THEN 'direct' ELSE COALESCE(cr.cancel_sale_mode, 'none') END,
    'refund_sale_mode', CASE WHEN _owner THEN 'direct' ELSE COALESCE(cr.refund_sale_mode, 'none') END,
    'discount_mode', CASE WHEN _owner THEN 'all' ELSE COALESCE(cr.discount_mode, 'none') END,
    'max_discount_percent', CASE WHEN _owner THEN 100 ELSE COALESCE(cr.max_discount_percent, 0) END,
    'close_cash_mode', CASE WHEN _owner THEN 'any' ELSE COALESCE(cr.close_cash_mode, 'none') END,
    'can_view_profits', _owner OR COALESCE(cr.can_view_profits, false),
    'manage_users_mode', CASE WHEN _owner THEN 'all' ELSE COALESCE(cr.manage_users_mode, 'none') END,
    'can_configure_company', _owner OR COALESCE(cr.can_configure_company, false)
  )
  INTO _result
  FROM public.user_profiles up
  JOIN auth.users au ON au.id = up.id
  LEFT JOIN public.company_roles cr ON cr.company_id = up.company_id
    AND (cr.id = up.role_id OR (up.role_id IS NULL AND lower(cr.slug) = lower(coalesce(up.role, ''))))
  CROSS JOIN LATERAL (
    SELECT (lower(coalesce(up.role, '')) IN ('owner', 'proprietario', 'admin')
            OR lower(coalesce(cr.slug, '')) IN ('proprietario', 'owner')) AS _owner
  ) o
  WHERE up.id = _uid;

  RETURN _result;
END;
$$;

-- 8. upsert_company_role: normaliza a entrada, estorno espelha
-- cancelar/estornar, e o cargo do proprietário nunca perde a matriz total.
CREATE OR REPLACE FUNCTION public.upsert_company_role(
  _role_id uuid,
  _name text,
  _can_sell boolean,
  _can_manage_products boolean,
  _can_move_stock boolean,
  _can_view_costs boolean,
  _cancel_sale_mode text,
  _discount_mode text,
  _max_discount_percent numeric,
  _close_cash_mode text,
  _can_view_profits boolean,
  _manage_users_mode text,
  _can_configure_company boolean
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _comp uuid := public.auth_company_id();
  _uid uuid := auth.uid();
  _my_slug text;
  _target_id uuid;
  _slug text;
  _cancel text := CASE lower(coalesce(_cancel_sale_mode, 'none'))
    WHEN 'all' THEN 'direct' WHEN 'auth_required' THEN 'pin'
    WHEN 'direct' THEN 'direct' WHEN 'pin' THEN 'pin' ELSE 'none' END;
  _discount text := CASE lower(coalesce(_discount_mode, 'none'))
    WHEN 'unlimited' THEN 'all' WHEN 'all' THEN 'all'
    WHEN 'limited' THEN 'limited' ELSE 'none' END;
  _close text := CASE lower(coalesce(_close_cash_mode, 'none'))
    WHEN 'all' THEN 'any' WHEN 'full' THEN 'any' WHEN 'any' THEN 'any'
    WHEN 'own' THEN 'own' ELSE 'none' END;
  _manage text := CASE lower(coalesce(_manage_users_mode, 'none'))
    WHEN 'all' THEN 'all' WHEN 'limited' THEN 'limited' ELSE 'none' END;
BEGIN
  SELECT COALESCE(cr.slug, up.role) INTO _my_slug
  FROM public.user_profiles up
  LEFT JOIN public.company_roles cr ON cr.id = up.role_id
  WHERE up.id = _uid AND up.company_id = _comp;

  IF _my_slug NOT IN ('proprietario', 'owner', 'admin') THEN
    RAISE EXCEPTION 'Apenas o proprietário pode criar ou editar cargos.';
  END IF;

  IF trim(COALESCE(_name, '')) = '' THEN
    RAISE EXCEPTION 'Informe o nome do cargo.';
  END IF;

  IF _role_id IS NOT NULL THEN
    UPDATE public.company_roles
    SET
      name = CASE WHEN is_system THEN name ELSE trim(_name) END,
      can_sell = CASE WHEN lower(slug) IN ('proprietario', 'owner') THEN true ELSE _can_sell END,
      can_manage_products = CASE WHEN lower(slug) IN ('proprietario', 'owner') THEN true ELSE _can_manage_products END,
      can_move_stock = CASE WHEN lower(slug) IN ('proprietario', 'owner') THEN true ELSE _can_move_stock END,
      can_view_costs = CASE WHEN lower(slug) IN ('proprietario', 'owner') THEN true ELSE _can_view_costs END,
      cancel_sale_mode = CASE WHEN lower(slug) IN ('proprietario', 'owner') THEN 'direct' ELSE _cancel END,
      refund_sale_mode = CASE WHEN lower(slug) IN ('proprietario', 'owner') THEN 'direct' ELSE _cancel END,
      discount_mode = CASE WHEN lower(slug) IN ('proprietario', 'owner') THEN 'all' ELSE _discount END,
      max_discount_percent = CASE WHEN lower(slug) IN ('proprietario', 'owner') THEN 100 ELSE COALESCE(_max_discount_percent, 0) END,
      close_cash_mode = CASE WHEN lower(slug) IN ('proprietario', 'owner') THEN 'any' ELSE _close END,
      can_view_profits = CASE WHEN lower(slug) IN ('proprietario', 'owner') THEN true ELSE _can_view_profits END,
      manage_users_mode = CASE WHEN lower(slug) IN ('proprietario', 'owner') THEN 'all' ELSE _manage END,
      can_configure_company = CASE WHEN lower(slug) IN ('proprietario', 'owner') THEN true ELSE _can_configure_company END
    WHERE id = _role_id AND company_id = _comp
    RETURNING id INTO _target_id;
  ELSE
    _slug := lower(regexp_replace(trim(_name), '[^a-zA-Z0-9]+', '_', 'g')) || '_' || substr(gen_random_uuid()::text, 1, 4);
    INSERT INTO public.company_roles (
      company_id, slug, name, is_system,
      can_sell, can_manage_products, can_move_stock, can_view_costs,
      cancel_sale_mode, refund_sale_mode, discount_mode, max_discount_percent,
      close_cash_mode, can_view_profits, manage_users_mode, can_configure_company
    ) VALUES (
      _comp, _slug, trim(_name), false,
      _can_sell, _can_manage_products, _can_move_stock, _can_view_costs,
      _cancel, _cancel, _discount, COALESCE(_max_discount_percent, 0),
      _close, _can_view_profits, _manage, _can_configure_company
    ) RETURNING id INTO _target_id;
  END IF;

  RETURN _target_id;
END;
$$;
