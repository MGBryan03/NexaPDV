-- ==============================================================================
-- NEXAPDV / NEXAERP v1.20.0 - FASE 36.3: CONSOLIDAÇÃO DE NOMENCLATURA E FUNÇÕES
-- Fonte Única de Verdade: supabase/migrations/
-- ==============================================================================

-- 1. Funções Nucleares de Contexto & Segurança (Versionadas oficialmente)
CREATE OR REPLACE FUNCTION public.auth_company_id()
RETURNS uuid
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT company_id FROM public.user_profiles WHERE id = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_company_id()
RETURNS uuid
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT company_id FROM public.user_profiles WHERE id = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_superadmin()
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles
    WHERE id = auth.uid()
      AND is_superadmin = true
  );
$$;

CREATE OR REPLACE FUNCTION public.get_my_permissions()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _uid uuid := auth.uid();
  _result jsonb;
BEGIN
  SELECT jsonb_build_object(
    'user_id', up.id,
    'company_id', up.company_id,
    'full_name', up.full_name,
    'email', COALESCE(up.email, au.email),
    'status', up.status,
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

-- 2. Triggers de Proteção de Integridade & Governança
CREATE OR REPLACE FUNCTION public.prevent_permanent_record_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Registro permanente: exclusão não permitida. Utilize o cancelamento.';
END;
$$;

CREATE OR REPLACE FUNCTION public.protect_company_plan_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_is_super boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(is_superadmin, false)
    INTO v_is_super
    FROM public.user_profiles
   WHERE id = auth.uid();

  IF NOT v_is_super THEN
    NEW.business_segment := OLD.business_segment;
    NEW.enabled_modules := OLD.enabled_modules;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.protect_user_profile_critical_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.is_superadmin() THEN
    NEW.is_superadmin := OLD.is_superadmin;
    NEW.status := OLD.status;
    NEW.company_id := OLD.company_id;
  END IF;
  RETURN NEW;
END;
$$;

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
  IF NOT EXISTS (
    SELECT 1 FROM public.user_profiles
    WHERE id = auth.uid() AND is_superadmin = true
  ) THEN
    RAISE EXCEPTION 'Acesso negado: apenas o Superadmin pode alterar contratos.';
  END IF;

  UPDATE public.companies
  SET
    business_segment = p_segment,
    enabled_modules = p_modules
  WHERE id = p_company_id;

  IF p_activate_owner THEN
    UPDATE public.user_profiles
    SET status = 'ativo'
    WHERE company_id = p_company_id AND role IN ('owner', 'proprietario', 'admin');
  END IF;
END;
$$;
-- 3. Unificação da RPC adjust_stock (remove assinatura ambígua e integra com stock_ledger_authorized)
DROP FUNCTION IF EXISTS public.adjust_stock(text, uuid, numeric, text);

CREATE OR REPLACE FUNCTION public.adjust_stock(
  _product uuid,
  _kind text,
  _qty numeric,
  _reason text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  d numeric;
  _comp uuid := public.auth_company_id();
BEGIN
  IF _comp IS NULL THEN
    RAISE EXCEPTION 'Empresa não identificada.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.products WHERE id = _product AND company_id = _comp) THEN
    RAISE EXCEPTION 'Acesso negado: produto não pertence à sua empresa.';
  END IF;

  PERFORM set_config('nexa.stock_ledger_authorized', 'true', true);

  IF _kind IN ('in', 'entrada') THEN
    d := abs(_qty);
    UPDATE public.products
    SET stock = COALESCE(stock, 0) + d, updated_at = now()
    WHERE id = _product AND company_id = _comp;
  ELSIF _kind IN ('out', 'saida', 'loss', 'avaria') THEN
    d := -abs(_qty);
    UPDATE public.products
    SET stock = GREATEST(0, COALESCE(stock, 0) + d), updated_at = now()
    WHERE id = _product AND company_id = _comp;
  ELSIF _kind IN ('adjust', 'ajuste') THEN
    d := _qty;
    IF d < 0 THEN
      RAISE EXCEPTION 'Estoque não pode ser negativo.';
    END IF;
    UPDATE public.products
    SET stock = d, updated_at = now()
    WHERE id = _product AND company_id = _comp;
  ELSE
    RAISE EXCEPTION 'Tipo de movimentação inválido: %', _kind;
  END IF;

  INSERT INTO public.stock_movements (company_id, product_id, user_id, kind, quantity, reason)
  VALUES (_comp, _product, auth.uid(), _kind, d, NULLIF(TRIM(_reason), ''));
EXCEPTION
  WHEN undefined_column THEN
    INSERT INTO public.stock_movements (product_id, kind, quantity, reason)
    VALUES (_product, _kind, d, NULLIF(TRIM(_reason), ''));
END;
$$;

-- 4. Versionamento oficial de checkout_sale_v2 (compatível com nexa.stock_ledger_authorized)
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
  _customer_phone text DEFAULT NULL::text
)
RETURNS TABLE(sale_id uuid, number bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _comp uuid := public.auth_company_id();
  _uid uuid := auth.uid();
  _session_id uuid;
  _idem_uuid uuid;
  _existing_id uuid;
  _existing_num bigint;
  _sale_id uuid;
  _sale_num bigint;
  _subtotal numeric := 0;
  _grand_total numeric := 0;
  _total_paid numeric := 0;
  _cash_paid numeric := 0;
  _change numeric := 0;
  _remaining numeric := 0;
  _primary_method text := 'dinheiro';
  _pay_count integer := 0;
  _item jsonb;
  _pay jsonb;
  _prod_id uuid;
  _prod_name text;
  _qty numeric;
  _price numeric;
BEGIN
  IF _comp IS NULL THEN
    RAISE EXCEPTION 'Empresa não identificada.';
  END IF;

  IF _idempotency_key IS NOT NULL AND TRIM(_idempotency_key) <> '' THEN
    BEGIN
      _idem_uuid := TRIM(_idempotency_key)::uuid;
    EXCEPTION WHEN others THEN
      _idem_uuid := md5(TRIM(_idempotency_key))::uuid;
    END;

    SELECT s.id, s.number INTO _existing_id, _existing_num
    FROM public.sales s
    WHERE s.company_id = _comp AND s.idempotency_key = _idem_uuid
    LIMIT 1;

    IF _existing_id IS NOT NULL THEN
      RETURN QUERY SELECT _existing_id, _existing_num;
      RETURN;
    END IF;
  END IF;

  SELECT cs.id INTO _session_id
  FROM public.cash_sessions cs
  WHERE cs.company_id = _comp AND cs.status = 'open'
  ORDER BY cs.opened_at DESC
  LIMIT 1;

  IF _session_id IS NULL THEN
    RAISE EXCEPTION 'Nenhum caixa aberto encontrado.';
  END IF;

  FOR _item IN SELECT * FROM jsonb_array_elements(COALESCE(_items, '[]'::jsonb))
  LOOP
    _qty := COALESCE((_item->>'qty')::numeric, 0);
    _price := COALESCE((_item->>'price')::numeric, 0);
    _subtotal := _subtotal + (_qty * _price);
  END LOOP;

  _grand_total := GREATEST(0, ROUND(_subtotal - COALESCE(_discount, 0) + COALESCE(_surcharge, 0) + COALESCE(_delivery_fee, 0) + COALESCE(_service_fee, 0), 2));

  FOR _pay IN SELECT * FROM jsonb_array_elements(COALESCE(_payments, '[]'::jsonb))
  LOOP
    _pay_count := _pay_count + 1;
    _total_paid := _total_paid + COALESCE((_pay->>'amount')::numeric, 0);
    IF (_pay->>'method') = 'dinheiro' THEN
      _cash_paid := _cash_paid + COALESCE((_pay->>'amount')::numeric, 0);
    END IF;
    IF _pay_count = 1 THEN
      _primary_method := COALESCE(_pay->>'method', 'dinheiro');
    END IF;
  END LOOP;

  IF _pay_count > 1 THEN
    _primary_method := 'multiplo';
  END IF;

  IF NOT COALESCE(_allow_partial, false) AND (_total_paid + 0.009) < _grand_total THEN
    RAISE EXCEPTION 'Valor pago (%) é menor que o total da venda (%).', _total_paid, _grand_total;
  END IF;

  IF _total_paid > _grand_total AND _cash_paid > 0 THEN
    _change := LEAST(_cash_paid, ROUND(_total_paid - _grand_total, 2));
  END IF;

  _remaining := GREATEST(0, ROUND(_grand_total - _total_paid, 2));

  SELECT COALESCE(MAX(s.number), 0) + 1 INTO _sale_num
  FROM public.sales s
  WHERE s.company_id = _comp;

  INSERT INTO public.sales (
    company_id, session_id, user_id, number,
    subtotal, discount, surcharge, delivery_fee, service_fee,
    total, payment_method, amount_paid, change_amount, remaining_amount,
    split_people, status, idempotency_key,
    customer_name, customer_address, customer_phone
  )
  VALUES (
    _comp, _session_id, _uid, _sale_num,
    ROUND(_subtotal, 2), COALESCE(_discount, 0), COALESCE(_surcharge, 0), COALESCE(_delivery_fee, 0), COALESCE(_service_fee, 0),
    _grand_total, _primary_method, ROUND(_total_paid, 2), _change, _remaining,
    GREATEST(1, COALESCE(_split_people, 1)), 'completed', _idem_uuid,
    NULLIF(TRIM(COALESCE(_customer_name, '')), ''),
    NULLIF(TRIM(COALESCE(_customer_address, '')), ''),
    NULLIF(TRIM(COALESCE(_customer_phone, '')), '')
  )
  RETURNING id INTO _sale_id;

  PERFORM set_config('nexa.stock_ledger_authorized', 'true', true);

  FOR _item IN SELECT * FROM jsonb_array_elements(COALESCE(_items, '[]'::jsonb))
  LOOP
    _prod_id := (_item->>'id')::uuid;
    _qty := COALESCE((_item->>'qty')::numeric, 0);
    _price := COALESCE((_item->>'price')::numeric, 0);

    SELECT p.name INTO _prod_name FROM public.products p WHERE p.id = _prod_id;

    INSERT INTO public.sale_items (
      sale_id, product_id, product_name, quantity, unit_price, total
    )
    VALUES (
      _sale_id, _prod_id, COALESCE(_prod_name, 'Produto'), _qty, _price, ROUND(_qty * _price, 2)
    );

    UPDATE public.products
    SET stock = GREATEST(0, stock - _qty),
        updated_at = now()
    WHERE id = _prod_id AND company_id = _comp;
  END LOOP;

  FOR _pay IN SELECT * FROM jsonb_array_elements(COALESCE(_payments, '[]'::jsonb))
  LOOP
    INSERT INTO public.sale_payments (company_id, sale_id, method, amount)
    VALUES (_comp, _sale_id, COALESCE(_pay->>'method', 'dinheiro'), COALESCE((_pay->>'amount')::numeric, 0));
  END LOOP;

  RETURN QUERY SELECT _sale_id, _sale_num;
END;
$$;