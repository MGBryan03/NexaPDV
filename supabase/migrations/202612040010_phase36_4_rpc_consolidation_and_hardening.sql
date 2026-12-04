-- ==============================================================================
-- NEXAPDV / NEXAERP v1.20.0 - FASE 36.4: CONSOLIDAÇÃO & BLINDAGEM DAS 33 RPCs
-- ==============================================================================

-- 1. Correção Crítica de Segurança: is_nexapdv_superadmin() agora exige is_superadmin = true
CREATE OR REPLACE FUNCTION public.is_nexapdv_superadmin()
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT public.is_superadmin();
$$;

-- 2. Rate Limit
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

-- 3. Cargos Padrão (RBAC)
CREATE OR REPLACE FUNCTION public.seed_default_company_roles(_comp_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF _comp_id IS NULL THEN RETURN; END IF;
  INSERT INTO public.company_roles (
    company_id, slug, name, is_system,
    can_sell, can_manage_products, can_move_stock, can_view_costs,
    cancel_sale_mode, discount_mode, max_discount_percent,
    close_cash_mode, can_view_profits, manage_users_mode, can_configure_company
  ) VALUES
    (_comp_id, 'proprietario', 'Proprietário', true, true, true, true, true, 'all', 'unlimited', 100, 'all', true, 'all', true),
    (_comp_id, 'gerente', 'Gerente', true, true, true, true, true, 'all', 'unlimited', 100, 'all', false, 'limited', false),
    (_comp_id, 'caixa', 'Caixa', true, true, false, false, false, 'auth_required', 'limited', 10, 'own', false, 'none', false),
    (_comp_id, 'estoquista', 'Estoquista', true, false, true, true, false, 'none', 'none', 0, 'none', false, 'none', false)
  ON CONFLICT (company_id, slug) DO NOTHING;
END;
$$;
CREATE OR REPLACE FUNCTION public.list_company_roles()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _comp uuid := public.auth_company_id();
  _roles jsonb;
BEGIN
  IF _comp IS NULL THEN RAISE EXCEPTION 'Empresa não identificada.'; END IF;
  PERFORM public.seed_default_company_roles(_comp);

  SELECT COALESCE(jsonb_agg(to_jsonb(cr) ORDER BY cr.is_system DESC, cr.name ASC), '[]'::jsonb)
  INTO _roles
  FROM public.company_roles cr
  WHERE cr.company_id = _comp;

  RETURN _roles;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_company_team()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _comp uuid := public.auth_company_id();
  _uid uuid := auth.uid();
  _mode text;
  _members jsonb;
BEGIN
  SELECT COALESCE(cr.manage_users_mode, CASE WHEN up.role IN ('owner', 'proprietario', 'admin') THEN 'all' ELSE 'none' END)
  INTO _mode
  FROM public.user_profiles up
  LEFT JOIN public.company_roles cr ON cr.id = up.role_id
  WHERE up.id = _uid AND up.company_id = _comp;

  IF COALESCE(_mode, 'none') = 'none' THEN
    RAISE EXCEPTION 'Você não tem permissão para visualizar a equipe.';
  END IF;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', up.id,
      'full_name', up.full_name,
      'email', COALESCE(up.email, au.email),
      'status', up.status,
      'role_id', up.role_id,
      'role_slug', COALESCE(cr.slug, up.role),
      'role_name', COALESCE(cr.name, up.role),
      'last_sign_in_at', au.last_sign_in_at,
      'active_sessions', (SELECT count(*) FROM auth.sessions s WHERE s.user_id = up.id)
    ) ORDER BY up.created_at ASC
  ), '[]'::jsonb)
  INTO _members
  FROM public.user_profiles up
  JOIN auth.users au ON au.id = up.id
  LEFT JOIN public.company_roles cr ON cr.id = up.role_id
  WHERE up.company_id = _comp;

  RETURN _members;
END;
$$;

CREATE OR REPLACE FUNCTION public.invite_company_member(
  _email text,
  _full_name text,
  _role_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _comp uuid := public.auth_company_id();
  _uid uuid := auth.uid();
  _mode text;
  _target_slug text;
  _invite_id uuid;
BEGIN
  SELECT COALESCE(cr.manage_users_mode, CASE WHEN up.role IN ('owner', 'proprietario', 'admin') THEN 'all' ELSE 'none' END)
  INTO _mode
  FROM public.user_profiles up
  LEFT JOIN public.company_roles cr ON cr.id = up.role_id
  WHERE up.id = _uid AND up.company_id = _comp;

  IF COALESCE(_mode, 'none') = 'none' THEN
    RAISE EXCEPTION 'Sem permissão para convidar usuários.';
  END IF;

  SELECT slug INTO _target_slug FROM public.company_roles WHERE id = _role_id AND company_id = _comp;
  IF _target_slug IS NULL THEN
    RAISE EXCEPTION 'Cargo inválido.';
  END IF;

  IF _mode = 'limited' AND _target_slug IN ('proprietario', 'gerente') THEN
    RAISE EXCEPTION 'Gerentes só podem convidar operadores.';
  END IF;

  INSERT INTO public.company_invites (company_id, email, full_name, role_id, invited_by, status)
  VALUES (_comp, lower(trim(_email)), trim(_full_name), _role_id, _uid, 'pendente')
  ON CONFLICT (company_id, email, status) DO UPDATE
    SET full_name = EXCLUDED.full_name, role_id = EXCLUDED.role_id, created_at = now()
  RETURNING id INTO _invite_id;

  RETURN _invite_id;
END;
$$;
CREATE OR REPLACE FUNCTION public.update_company_member(
  _member_id uuid,
  _role_id uuid,
  _status text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _comp uuid := public.auth_company_id();
  _uid uuid := auth.uid();
  _mode text;
  _current_slug text;
  _new_slug text;
BEGIN
  IF _member_id = _uid THEN
    RAISE EXCEPTION 'Você não pode alterar seu próprio cargo ou bloquear sua própria conta.';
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

  SELECT slug INTO _new_slug FROM public.company_roles WHERE id = _role_id AND company_id = _comp;

  IF _mode = 'limited' AND (_current_slug IN ('proprietario', 'gerente') OR _new_slug IN ('proprietario', 'gerente')) THEN
    RAISE EXCEPTION 'Gerentes só podem gerenciar operadores.';
  END IF;

  UPDATE public.user_profiles
  SET role_id = _role_id, role = COALESCE(_new_slug, role), status = _status
  WHERE id = _member_id AND company_id = _comp;

  IF _status = 'bloqueado' THEN
    DELETE FROM auth.sessions WHERE user_id = _member_id;
  END IF;
END;
$$;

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
      can_sell = CASE WHEN slug = 'proprietario' THEN true ELSE _can_sell END,
      can_manage_products = CASE WHEN slug = 'proprietario' THEN true ELSE _can_manage_products END,
      can_move_stock = CASE WHEN slug = 'proprietario' THEN true ELSE _can_move_stock END,
      can_view_costs = CASE WHEN slug = 'proprietario' THEN true ELSE _can_view_costs END,
      cancel_sale_mode = CASE WHEN slug = 'proprietario' THEN 'all' ELSE _cancel_sale_mode END,
      discount_mode = CASE WHEN slug = 'proprietario' THEN 'unlimited' ELSE _discount_mode END,
      max_discount_percent = CASE WHEN slug = 'proprietario' THEN 100 ELSE COALESCE(_max_discount_percent, 0) END,
      close_cash_mode = CASE WHEN slug = 'proprietario' THEN 'all' ELSE _close_cash_mode END,
      can_view_profits = CASE WHEN slug = 'proprietario' THEN true ELSE _can_view_profits END,
      manage_users_mode = CASE WHEN slug = 'proprietario' THEN 'all' ELSE _manage_users_mode END,
      can_configure_company = CASE WHEN slug = 'proprietario' THEN true ELSE _can_configure_company END
    WHERE id = _role_id AND company_id = _comp
    RETURNING id INTO _target_id;
  ELSE
    _slug := lower(regexp_replace(trim(_name), '[^a-zA-Z0-9]+', '_', 'g')) || '_' || substr(gen_random_uuid()::text, 1, 4);
    INSERT INTO public.company_roles (
      company_id, slug, name, is_system,
      can_sell, can_manage_products, can_move_stock, can_view_costs,
      cancel_sale_mode, discount_mode, max_discount_percent,
      close_cash_mode, can_view_profits, manage_users_mode, can_configure_company
    ) VALUES (
      _comp, _slug, trim(_name), false,
      _can_sell, _can_manage_products, _can_move_stock, _can_view_costs,
      _cancel_sale_mode, _discount_mode, COALESCE(_max_discount_percent, 0),
      _close_cash_mode, _can_view_profits, _manage_users_mode, _can_configure_company
    ) RETURNING id INTO _target_id;
  END IF;

  RETURN _target_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_member_sessions(_member_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _comp uuid := public.auth_company_id();
  _uid uuid := auth.uid();
  _mode text;
  _exists boolean;
BEGIN
  SELECT COALESCE(cr.manage_users_mode, CASE WHEN up.role IN ('owner', 'proprietario', 'admin') THEN 'all' ELSE 'none' END)
  INTO _mode
  FROM public.user_profiles up
  LEFT JOIN public.company_roles cr ON cr.id = up.role_id
  WHERE up.id = _uid AND up.company_id = _comp;

  IF COALESCE(_mode, 'none') = 'none' THEN
    RAISE EXCEPTION 'Sem permissão para revogar sessões.';
  END IF;

  SELECT EXISTS(SELECT 1 FROM public.user_profiles WHERE id = _member_id AND company_id = _comp) INTO _exists;
  IF NOT _exists THEN
    RAISE EXCEPTION 'Usuário não pertence à sua empresa.';
  END IF;

  DELETE FROM auth.sessions WHERE user_id = _member_id;
END;
$$;
-- 4. Caixa, Taxas de Pagamento, Comprovantes & Produtos
CREATE OR REPLACE FUNCTION public.get_company_cash_registers()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _comp uuid := public.auth_company_id();
  _res jsonb;
BEGIN
  IF _comp IS NULL THEN RAISE EXCEPTION 'Empresa não identificada.'; END IF;
  INSERT INTO public.cash_registers (company_id, name, terminal_code)
  VALUES
    (_comp, 'Caixa 01 — Principal', 'PDV-01'),
    (_comp, 'Caixa 02 — Balcão', 'PDV-02')
  ON CONFLICT (company_id, terminal_code) DO NOTHING;

  SELECT COALESCE(jsonb_agg(to_jsonb(cr) ORDER BY cr.terminal_code), '[]'::jsonb)
  INTO _res
  FROM public.cash_registers cr
  WHERE cr.company_id = _comp AND cr.active = true;

  RETURN _res;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_company_payment_fees()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _comp uuid := public.auth_company_id();
  _res jsonb;
BEGIN
  IF _comp IS NULL THEN RAISE EXCEPTION 'Empresa não identificada.'; END IF;
  INSERT INTO public.payment_fee_configs (company_id, payment_method, fee_percent, extra_installment_percent, settlement_days)
  VALUES
    (_comp, 'dinheiro', 0, 0, 0),
    (_comp, 'pix', 0.99, 0, 0),
    (_comp, 'debito', 1.99, 0, 1),
    (_comp, 'credito', 3.49, 1.50, 30),
    (_comp, 'vale_presente', 0, 0, 0),
    (_comp, 'credito_cliente', 0, 0, 0)
  ON CONFLICT (company_id, payment_method) DO NOTHING;

  SELECT COALESCE(jsonb_agg(to_jsonb(pfc)), '[]'::jsonb)
  INTO _res
  FROM public.payment_fee_configs pfc
  WHERE pfc.company_id = _comp;

  RETURN _res;
END;
$$;

CREATE OR REPLACE FUNCTION public.review_cash_session(
  _session_id uuid,
  _notes text DEFAULT NULL::text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _comp uuid := public.auth_company_id();
BEGIN
  IF _comp IS NULL THEN RAISE EXCEPTION 'Empresa não identificada.'; END IF;
  UPDATE public.cash_sessions
  SET manager_reviewed_by = auth.uid(),
      manager_reviewed_at = now(),
      manager_review_notes = NULLIF(TRIM(_notes), '')
  WHERE id = _session_id AND company_id = _comp;
END;
$$;

CREATE OR REPLACE FUNCTION public.allocate_next_receipt_number(
  _sale_id uuid DEFAULT NULL::uuid
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _comp uuid := public.auth_company_id();
  _num bigint;
BEGIN
  IF _comp IS NULL THEN RAISE EXCEPTION 'Empresa não identificada.'; END IF;
  INSERT INTO public.receipt_settings (company_id)
  VALUES (_comp)
  ON CONFLICT (company_id) DO NOTHING;

  UPDATE public.receipt_settings
  SET next_receipt_number = next_receipt_number + 1,
      updated_at = now()
  WHERE company_id = _comp
  RETURNING next_receipt_number - 1 INTO _num;

  IF _sale_id IS NOT NULL THEN
    UPDATE public.sales
    SET receipt_number = COALESCE(receipt_number, _num)
    WHERE id = _sale_id AND company_id = _comp
    RETURNING receipt_number INTO _num;
  END IF;

  RETURN _num;
END;
$$;

CREATE OR REPLACE FUNCTION public.register_receipt_print(_sale_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _comp uuid := public.auth_company_id();
  _count integer;
BEGIN
  IF _comp IS NULL THEN RAISE EXCEPTION 'Empresa não identificada.'; END IF;
  UPDATE public.sales
  SET print_count = COALESCE(print_count, 0) + 1,
      last_printed_at = now()
  WHERE id = _sale_id AND company_id = _comp
  RETURNING print_count INTO _count;

  RETURN COALESCE(_count, 1);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_top_selling_products(_limit integer DEFAULT 12)
RETURNS TABLE(product_id uuid, total_qty bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _comp uuid := public.auth_company_id();
BEGIN
  RETURN QUERY
  SELECT
    si.product_id,
    COALESCE(SUM(si.quantity), 0)::bigint AS total_qty
  FROM public.sale_items si
  JOIN public.sales s ON s.id = si.sale_id
  WHERE s.company_id = _comp
    AND s.status NOT IN ('cancelled', 'cancelada')
  GROUP BY si.product_id
  ORDER BY total_qty DESC
  LIMIT GREATEST(1, LEAST(COALESCE(_limit, 12), 50));
END;
$$;

CREATE OR REPLACE FUNCTION public.toggle_product_favorite(_product_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _comp uuid := public.auth_company_id();
  _new_val boolean;
BEGIN
  IF _comp IS NULL THEN RAISE EXCEPTION 'Empresa não identificada.'; END IF;
  UPDATE public.products
  SET is_favorite = NOT is_favorite
  WHERE id = _product_id AND company_id = _comp
  RETURNING is_favorite INTO _new_val;

  RETURN COALESCE(_new_val, false);
END;
$$;

-- 5. PIN do Gerente, Cancelamento Comercial e Estornos
CREATE OR REPLACE FUNCTION public.set_manager_pin(_new_pin text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _comp uuid := public.auth_company_id();
  _uid uuid := auth.uid();
  _role text;
  _last_sign_in timestamptz;
BEGIN
  IF _uid IS NULL OR _comp IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado.';
  END IF;

  SELECT role INTO _role FROM public.user_profiles WHERE id = _uid AND company_id = _comp;
  IF COALESCE(_role, '') NOT IN ('owner', 'proprietario', 'admin') THEN
    INSERT INTO public.security_logs (user_id, company_id, event_type, details)
    VALUES (_uid, _comp, 'UNAUTHORIZED_PIN_CHANGE', 'Usuário sem permissão tentou alterar o PIN do gerente');
    RAISE EXCEPTION 'Apenas o proprietário ou administrador da empresa pode definir o PIN do gerente.';
  END IF;

  IF trim(COALESCE(_new_pin, '')) !~ '^\d{4,8}$' THEN
    RAISE EXCEPTION 'O PIN do gerente deve conter entre 4 e 8 números.';
  END IF;

  SELECT last_sign_in_at INTO _last_sign_in FROM auth.users WHERE id = _uid;
  IF _last_sign_in IS NULL OR (now() - _last_sign_in) > interval '2 minutes' THEN
    RAISE EXCEPTION 'Por segurança, confirme novamente seu e-mail e senha de login antes de alterar o PIN.';
  END IF;

  UPDATE public.companies SET manager_pin = trim(_new_pin) WHERE id = _comp;

  INSERT INTO public.audit_logs (company_id, user_id, entity_type, entity_id, action, details)
  VALUES (_comp, _uid, 'company', _comp, 'MANAGER_PIN_UPDATED', 'PIN do gerente definido/alterado pelo administrador');
END;
$$;

-- Remove assinatura legada cancel_sale(_sale uuid) e padroniza para (_sale_id uuid, _reason text)
DROP FUNCTION IF EXISTS public.cancel_sale(uuid);

CREATE OR REPLACE FUNCTION public.cancel_sale(
  _sale_id uuid,
  _reason text DEFAULT 'Cancelamento operacional'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  r record;
  _comp uuid := public.auth_company_id();
  _uid uuid := auth.uid();
BEGIN
  IF _uid IS NULL OR _comp IS NULL THEN
    RAISE EXCEPTION 'Não autenticado.';
  END IF;

  IF trim(COALESCE(_reason, '')) = '' THEN
    RAISE EXCEPTION 'Informe o motivo do cancelamento.';
  END IF;

  PERFORM public.check_rate_limit('cancel_sale', 10, 60);

  UPDATE public.sales
  SET status = 'cancelled'
  WHERE id = _sale_id
    AND company_id = _comp
    AND status IN ('completed', 'concluida');

  IF NOT FOUND THEN
    INSERT INTO public.security_logs (user_id, company_id, event_type, details)
    VALUES (_uid, _comp, 'UNAUTHORIZED_CANCEL_ATTEMPT', 'Tentativa de cancelar venda inexistente, já cancelada ou de outra empresa: ' || COALESCE(_sale_id::text, 'null'));
    RAISE EXCEPTION 'Venda não encontrada, já cancelada ou pertence a outra empresa.';
  END IF;

  PERFORM set_config('nexa.stock_ledger_authorized', 'true', true);

  FOR r IN SELECT * FROM public.sale_items WHERE sale_id = _sale_id LOOP
    UPDATE public.products
    SET stock = COALESCE(stock, 0) + r.quantity,
        updated_at = now()
    WHERE id = r.product_id AND company_id = _comp;

    INSERT INTO public.stock_movements (company_id, product_id, user_id, kind, quantity, sale_id, reason)
    VALUES (_comp, r.product_id, _uid, 'cancelamento', r.quantity, _sale_id, 'Cancelamento: ' || trim(_reason));
  END LOOP;

  INSERT INTO public.audit_logs (company_id, user_id, entity_type, entity_id, action, details)
  VALUES (_comp, _uid, 'sale', _sale_id, 'SALE_CANCELLED', 'Venda cancelada. Motivo: ' || trim(_reason));
END;
$$;
CREATE OR REPLACE FUNCTION public.process_sale_refund(
  _sale_id uuid,
  _reason text,
  _manager_pin text,
  _items jsonb DEFAULT NULL::jsonb,
  _return_to_stock boolean DEFAULT true,
  _idempotency_key uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _comp uuid := public.auth_company_id();
  _uid uuid := auth.uid();
  _real_pin text;
  _sale record;
  _existing record;
  _refund_id uuid;
  _refund_total numeric(12,2) := 0;
  _refund_type text;
  _remaining_items numeric;
  si record;
  req_item record;
  qty_to_refund numeric;
  item_unit_price numeric(12,2);
  item_subtotal numeric(12,2);
BEGIN
  IF _uid IS NULL OR _comp IS NULL THEN RAISE EXCEPTION 'Não autenticado.'; END IF;
  IF trim(COALESCE(_reason, '')) = '' THEN RAISE EXCEPTION 'O motivo do cancelamento/estorno é obrigatório.'; END IF;

  SELECT manager_pin INTO _real_pin FROM public.companies WHERE id = _comp;
  IF _real_pin IS NULL OR trim(COALESCE(_manager_pin, '')) <> _real_pin THEN
    INSERT INTO public.security_logs (user_id, company_id, event_type, details)
    VALUES (_uid, _comp, 'INVALID_MANAGER_PIN', 'Tentativa de estorno com PIN de gerente incorreto na venda: ' || COALESCE(_sale_id::text, 'null'));
    RAISE EXCEPTION 'PIN do gerente inválido. Autorização negada.';
  END IF;

  IF _idempotency_key IS NOT NULL THEN
    SELECT id, refunded_amount, refund_type INTO _existing
    FROM public.sale_refunds
    WHERE company_id = _comp AND idempotency_key = _idempotency_key LIMIT 1;

    IF _existing.id IS NOT NULL THEN
      RETURN jsonb_build_object('refund_id', _existing.id, 'refunded_amount', _existing.refunded_amount, 'type', _existing.refund_type);
    END IF;
  END IF;

  PERFORM public.check_rate_limit('process_sale_refund', 15, 60);

  SELECT * INTO _sale FROM public.sales
  WHERE id = _sale_id AND company_id = _comp FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Venda não encontrada ou pertence a outra empresa.'; END IF;
  IF _sale.status IN ('cancelled', 'cancelada') THEN RAISE EXCEPTION 'Esta venda já foi totalmente cancelada.'; END IF;

  INSERT INTO public.sale_refunds (
    company_id, sale_id, operator_id, authorized_by_role,
    refund_type, refunded_amount, refund_reason, idempotency_key
  )
  VALUES (_comp, _sale_id, _uid, 'gerente', 'parcial', 0, trim(_reason), _idempotency_key)
  RETURNING id INTO _refund_id;

  PERFORM set_config('nexa.stock_ledger_authorized', 'true', true);

  IF _items IS NULL OR jsonb_array_length(_items) = 0 THEN
    FOR si IN SELECT * FROM public.sale_items WHERE sale_id = _sale_id FOR UPDATE LOOP
      qty_to_refund := si.quantity - COALESCE(si.refunded_qty, 0);
      IF qty_to_refund > 0 THEN
        item_unit_price := COALESCE(si.unit_price, si.price, 0);
        item_subtotal := ROUND(item_unit_price * qty_to_refund, 2);
        _refund_total := ROUND(_refund_total + item_subtotal, 2);

        UPDATE public.sale_items SET refunded_qty = COALESCE(refunded_qty, 0) + qty_to_refund WHERE id = si.id;

        INSERT INTO public.sale_refund_items (refund_id, sale_item_id, product_id, quantity, unit_price, subtotal, returned_to_stock)
        VALUES (_refund_id, si.id, si.product_id, qty_to_refund, item_unit_price, item_subtotal, _return_to_stock);

        IF _return_to_stock THEN
          UPDATE public.products SET stock = COALESCE(stock, 0) + qty_to_refund, updated_at = now()
          WHERE id = si.product_id AND company_id = _comp;

          INSERT INTO public.stock_movements (company_id, product_id, user_id, kind, quantity, sale_id, reason)
          VALUES (_comp, si.product_id, _uid, 'cancelamento', qty_to_refund, _sale_id, 'Estorno integral: ' || trim(_reason));
        END IF;
      END IF;
    END LOOP;
  ELSE
    FOR req_item IN
      SELECT (elem->>'sale_item_id')::uuid AS item_id, SUM((elem->>'quantity')::numeric) AS qty
      FROM jsonb_array_elements(_items) AS elem
      GROUP BY (elem->>'sale_item_id')::uuid
    LOOP
      SELECT * INTO si FROM public.sale_items WHERE id = req_item.item_id AND sale_id = _sale_id FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Item da venda não encontrado.'; END IF;
      IF req_item.qty <= 0 OR (COALESCE(si.refunded_qty, 0) + req_item.qty) > si.quantity THEN
        RAISE EXCEPTION 'Quantidade de estorno inválida ou maior que o saldo disponível do item.';
      END IF;

      item_unit_price := COALESCE(si.unit_price, si.price, 0);
      item_subtotal := ROUND(item_unit_price * req_item.qty, 2);
      _refund_total := ROUND(_refund_total + item_subtotal, 2);

      UPDATE public.sale_items SET refunded_qty = COALESCE(refunded_qty, 0) + req_item.qty WHERE id = si.id;

      INSERT INTO public.sale_refund_items (refund_id, sale_item_id, product_id, quantity, unit_price, subtotal, returned_to_stock)
      VALUES (_refund_id, si.id, si.product_id, req_item.qty, item_unit_price, item_subtotal, _return_to_stock);

      IF _return_to_stock THEN
        UPDATE public.products SET stock = COALESCE(stock, 0) + req_item.qty, updated_at = now()
        WHERE id = si.product_id AND company_id = _comp;

        INSERT INTO public.stock_movements (company_id, product_id, user_id, kind, quantity, sale_id, reason)
        VALUES (_comp, si.product_id, _uid, 'cancelamento', req_item.qty, _sale_id, 'Estorno parcial: ' || trim(_reason));
      END IF;
    END LOOP;
  END IF;

  IF _refund_total <= 0 THEN RAISE EXCEPTION 'Nenhum saldo disponível para estorno nesta venda.'; END IF;

  SELECT COALESCE(SUM(quantity - COALESCE(refunded_qty, 0)), 0) INTO _remaining_items
  FROM public.sale_items WHERE sale_id = _sale_id;

  _refund_type := CASE WHEN _remaining_items = 0 THEN 'integral' ELSE 'parcial' END;

  UPDATE public.sale_refunds
  SET refund_type = _refund_type, refunded_amount = _refund_total
  WHERE id = _refund_id;

  UPDATE public.sales
  SET status = CASE WHEN _remaining_items = 0 THEN 'cancelled' ELSE 'parcialmente_cancelada' END
  WHERE id = _sale_id;

  INSERT INTO public.audit_logs (company_id, user_id, entity_type, entity_id, action, new_data, details)
  VALUES (
    _comp, _uid, 'sale', _sale_id, 'SALE_REFUND_' || upper(_refund_type),
    jsonb_build_object('refund_id', _refund_id, 'type', _refund_type, 'amount', _refund_total, 'return_to_stock', _return_to_stock),
    format('Estorno %s de R$ %s na venda #%s. Motivo: %s', _refund_type, _refund_total, _sale.number, trim(_reason))
  );

  RETURN jsonb_build_object('refund_id', _refund_id, 'refunded_amount', _refund_total, 'type', _refund_type);
END;
$$;
-- 6. RPCs de Superadmin (alinhadas com user_profiles e is_superadmin())
CREATE OR REPLACE FUNCTION public.superadmin_get_overview()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_companies jsonb;
  v_plans jsonb;
  v_announcements jsonb;
  v_logs jsonb;
  v_audits jsonb;
BEGIN
  IF NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'Acesso negado: privilégios de Super Admin exigidos.';
  END IF;

  INSERT INTO public.saas_subscriptions (company_id, plan_code, status)
  SELECT id, 'essencial', 'pending_activation'
  FROM public.companies
  ON CONFLICT (company_id) DO NOTHING;

  SELECT coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_companies
  FROM (
    SELECT
      c.id,
      c.name,
      c.created_at,
      s.plan_code,
      coalesce(p.name, 'Essencial') AS plan_name,
      coalesce(p.monthly_price, 0) AS monthly_price,
      s.status,
      s.expires_at,
      s.notes,
      s.owner_name,
      s.owner_document,
      s.owner_phone,
      s.owner_email,
      s.contract_address,
      s.app_version,
      s.last_seen_at,
      (SELECT count(*) FROM public.user_profiles up WHERE up.company_id = c.id) AS members_count,
      (SELECT count(*) FROM public.sales sl WHERE sl.company_id = c.id) AS sales_count
    FROM public.companies c
    LEFT JOIN public.saas_subscriptions s ON s.company_id = c.id
    LEFT JOIN public.saas_plans p ON p.code = s.plan_code
    ORDER BY c.created_at DESC
  ) t;

  SELECT coalesce(jsonb_agg(row_to_json(p) ORDER BY p.monthly_price ASC), '[]'::jsonb)
  INTO v_plans FROM public.saas_plans p;

  SELECT coalesce(jsonb_agg(row_to_json(a) ORDER BY a.created_at DESC), '[]'::jsonb)
  INTO v_announcements FROM public.saas_announcements a;

  SELECT coalesce(jsonb_agg(row_to_json(l) ORDER BY l.created_at DESC), '[]'::jsonb)
  INTO v_logs FROM (SELECT * FROM public.saas_system_logs ORDER BY created_at DESC LIMIT 50) l;

  SELECT coalesce(jsonb_agg(row_to_json(au) ORDER BY au.created_at DESC), '[]'::jsonb)
  INTO v_audits FROM (SELECT * FROM public.superadmin_audit_logs ORDER BY created_at DESC LIMIT 80) au;

  RETURN jsonb_build_object(
    'companies', v_companies,
    'plans', v_plans,
    'announcements', v_announcements,
    'logs', v_logs,
    'audits', v_audits
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.superadmin_inspect_company(
  _company_id uuid,
  _justification text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_company jsonb;
  v_members jsonb := '[]'::jsonb;
BEGIN
  IF NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'Acesso negado.';
  END IF;

  IF length(trim(coalesce(_justification, ''))) < 15 THEN
    RAISE EXCEPTION 'Informe uma justificativa detalhada (mínimo 15 caracteres) antes de acessar dados do cliente.';
  END IF;

  SELECT row_to_json(c)::jsonb INTO v_company
  FROM public.companies c WHERE c.id = _company_id;

  SELECT coalesce(jsonb_agg(row_to_json(m)), '[]'::jsonb)
  INTO v_members
  FROM (
    SELECT id AS user_id, full_name, email, role, status, created_at
    FROM public.user_profiles
    WHERE company_id = _company_id
  ) m;

  INSERT INTO public.superadmin_audit_logs (
    admin_user_id, admin_email, target_company_id, action, justification
  ) VALUES (
    auth.uid(),
    coalesce(auth.jwt() ->> 'email', 'superadmin'),
    _company_id,
    'INSPECT_COMPANY_DATA',
    trim(_justification)
  );

  RETURN jsonb_build_object('company', v_company, 'members', v_members);
END;
$$;

CREATE OR REPLACE FUNCTION public.superadmin_create_announcement(
  _title text,
  _message text,
  _severity text,
  _target_company_id uuid,
  _justification text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'Acesso negado.';
  END IF;

  INSERT INTO public.saas_announcements (title, message, severity, target_company_id, created_by)
  VALUES (_title, _message, coalesce(_severity, 'info'), _target_company_id, auth.uid());

  INSERT INTO public.superadmin_audit_logs (
    admin_user_id, admin_email, target_company_id, action, justification, metadata
  ) VALUES (
    auth.uid(),
    coalesce(auth.jwt() ->> 'email', 'superadmin'),
    _target_company_id,
    'CREATE_ANNOUNCEMENT',
    coalesce(nullif(trim(_justification), ''), 'Comunicado operacional SaaS'),
    jsonb_build_object('title', _title, 'severity', _severity)
  );
END;
$$;

-- Remove sobrecarga legada (6 params) e mantém apenas a assinatura oficial (11 params)
DROP FUNCTION IF EXISTS public.superadmin_update_subscription(uuid, text, text, timestamptz, text, text);

CREATE OR REPLACE FUNCTION public.superadmin_update_subscription(
  _company_id uuid,
  _status text,
  _plan_code text,
  _expires_at timestamptz,
  _notes text,
  _justification text,
  _owner_name text DEFAULT NULL::text,
  _owner_document text DEFAULT NULL::text,
  _owner_phone text DEFAULT NULL::text,
  _owner_email text DEFAULT NULL::text,
  _contract_address text DEFAULT NULL::text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'Acesso negado.';
  END IF;

  IF length(trim(coalesce(_justification, ''))) < 10 THEN
    RAISE EXCEPTION 'Justificativa obrigatória (mínimo 10 caracteres) para auditoria.';
  END IF;

  INSERT INTO public.saas_subscriptions (
    company_id, plan_code, status, expires_at, notes,
    owner_name, owner_document, owner_phone, owner_email, contract_address, updated_at
  )
  VALUES (
    _company_id, coalesce(_plan_code, 'essencial'), _status, _expires_at, _notes,
    nullif(trim(coalesce(_owner_name, '')), ''),
    nullif(trim(coalesce(_owner_document, '')), ''),
    nullif(trim(coalesce(_owner_phone, '')), ''),
    nullif(trim(coalesce(_owner_email, '')), ''),
    nullif(trim(coalesce(_contract_address, '')), ''),
    now()
  )
  ON CONFLICT (company_id) DO UPDATE SET
    plan_code = coalesce(_plan_code, saas_subscriptions.plan_code),
    status = _status,
    expires_at = _expires_at,
    notes = _notes,
    owner_name = nullif(trim(coalesce(_owner_name, '')), ''),
    owner_document = nullif(trim(coalesce(_owner_document, '')), ''),
    owner_phone = nullif(trim(coalesce(_owner_phone, '')), ''),
    owner_email = nullif(trim(coalesce(_owner_email, '')), ''),
    contract_address = nullif(trim(coalesce(_contract_address, '')), ''),
    updated_at = now();

  INSERT INTO public.superadmin_audit_logs (
    admin_user_id, admin_email, target_company_id, action, justification, metadata
  ) VALUES (
    auth.uid(),
    coalesce(auth.jwt() ->> 'email', 'superadmin'),
    _company_id,
    'UPDATE_SUBSCRIPTION_' || upper(_status),
    trim(_justification),
    jsonb_build_object(
      'plan_code', _plan_code,
      'status', _status,
      'owner_name', _owner_name,
      'owner_document', _owner_document
    )
  );
END;
$$;

-- 7. Bloqueio / Remoção de Funções Antigas Substituídas
DROP FUNCTION IF EXISTS public.finalize_sale(jsonb, text, numeric, numeric, uuid, text, text, text);
DROP FUNCTION IF EXISTS public.finalize_sale_v2(jsonb, jsonb, numeric, numeric, numeric, numeric, integer, boolean, text, text, text, text);
