-- ==============================================================================
-- FASE 37.2 — Identificação Segura da Empresa Atual, Vínculos e Bloqueio Multi-Tenant
-- ==============================================================================

-- 1. Tabela oficial de vínculos usuário <-> estabelecimento (suporta múltiplas filiais/empresas)
CREATE TABLE IF NOT EXISTS public.user_company_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  role_id uuid REFERENCES public.company_roles(id) ON DELETE SET NULL,
  role text NOT NULL DEFAULT 'operador',
  status text NOT NULL DEFAULT 'ativo',
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, company_id)
);

ALTER TABLE public.user_company_memberships ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "memberships_select_own" ON public.user_company_memberships;
CREATE POLICY "memberships_select_own"
ON public.user_company_memberships
FOR SELECT
TO authenticated
USING (user_id = auth.uid() OR public.is_superadmin());

-- Impede criação/alteração direta de vínculos pelo frontend (somente via RPC autorizada ou trigger interna)
DROP POLICY IF EXISTS "memberships_no_direct_write" ON public.user_company_memberships;
CREATE POLICY "memberships_no_direct_write"
ON public.user_company_memberships
FOR ALL
TO authenticated
USING (public.is_superadmin())
WITH CHECK (public.is_superadmin());

-- Backfill automático dos vínculos existentes a partir de user_profiles
INSERT INTO public.user_company_memberships (user_id, company_id, role_id, role, status, is_default)
SELECT up.id, up.company_id, up.role_id, COALESCE(up.role, 'operador'), COALESCE(up.status, 'pendente'), true
FROM public.user_profiles up
WHERE up.company_id IS NOT NULL
ON CONFLICT (user_id, company_id) DO UPDATE
SET
  role_id = EXCLUDED.role_id,
  role = EXCLUDED.role,
  status = EXCLUDED.status,
  updated_at = now();

-- Sincroniza automaticamente user_profiles -> user_company_memberships
CREATE OR REPLACE FUNCTION public.sync_profile_to_memberships()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.company_id IS NOT NULL THEN
    INSERT INTO public.user_company_memberships (user_id, company_id, role_id, role, status, is_default, updated_at)
    VALUES (NEW.id, NEW.company_id, NEW.role_id, COALESCE(NEW.role, 'operador'), COALESCE(NEW.status, 'pendente'), true, now())
    ON CONFLICT (user_id, company_id) DO UPDATE
    SET
      role_id = EXCLUDED.role_id,
      role = EXCLUDED.role,
      status = EXCLUDED.status,
      updated_at = now();
  ELSIF TG_OP = 'UPDATE' AND OLD.company_id IS NOT NULL AND NEW.company_id IS NULL THEN
    UPDATE public.user_company_memberships
    SET status = 'desligado', updated_at = now()
    WHERE user_id = NEW.id AND company_id = OLD.company_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_profile_to_memberships ON public.user_profiles;
CREATE TRIGGER trg_sync_profile_to_memberships
AFTER INSERT OR UPDATE OF company_id, role_id, role, status ON public.user_profiles
FOR EACH ROW
EXECUTE FUNCTION public.sync_profile_to_memberships();

-- 2. current_company_id() rigoroso: valida usuário ativo + vínculo ativo na empresa + empresa operacional
CREATE OR REPLACE FUNCTION public.current_company_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT up.company_id
  FROM public.user_profiles up
  JOIN public.user_company_memberships ucm
    ON ucm.user_id = up.id
   AND ucm.company_id = up.company_id
  WHERE up.id = auth.uid()
    AND up.company_id IS NOT NULL
    AND lower(coalesce(up.status, 'pendente')) = 'ativo'
    AND lower(coalesce(ucm.status, 'pendente')) = 'ativo'
    AND (
      coalesce(up.is_superadmin, false) = true
      OR public.is_company_operational(up.company_id)
    )
  LIMIT 1;
$$;

-- 3. Troca segura de contexto multi-empresa/filial validada 100% no backend
CREATE OR REPLACE FUNCTION public.switch_active_company(p_target_company_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_mem record;
  v_user_status text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado.';
  END IF;

  IF p_target_company_id IS NULL THEN
    RAISE EXCEPTION 'Estabelecimento alvo inválido.';
  END IF;

  SELECT lower(coalesce(status, 'pendente')) INTO v_user_status
  FROM public.user_profiles
  WHERE id = v_uid;

  IF v_user_status <> 'ativo' THEN
    RAISE EXCEPTION 'Conta de usuário inativa ou suspensa.';
  END IF;

  SELECT * INTO v_mem
  FROM public.user_company_memberships
  WHERE user_id = v_uid
    AND company_id = p_target_company_id
    AND lower(coalesce(status, 'pendente')) = 'ativo';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Acesso negado: você não possui vínculo ativo com este estabelecimento.';
  END IF;

  IF NOT public.is_company_operational(p_target_company_id) THEN
    RAISE EXCEPTION 'O estabelecimento selecionado está suspenso ou inativo.';
  END IF;

  PERFORM set_config('app.trusted_member_update', 'true', true);
  UPDATE public.user_profiles
  SET
    company_id = p_target_company_id,
    role_id = v_mem.role_id,
    role = v_mem.role
  WHERE id = v_uid;

  RETURN p_target_company_id;
END;
$$;

-- 4. Validação de módulo ativo exclusivamente para a empresa autenticada atual
CREATE OR REPLACE FUNCTION public.has_company_module(p_module text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.companies c
    WHERE c.id = public.current_company_id()
      AND (
        c.enabled_modules @> to_jsonb(ARRAY[p_module])
        OR (p_module = 'fiscal' AND c.enabled_modules @> '["fiscal"]'::jsonb)
      )
  );
$$;

-- 5. Garantir trigger trg_enforce_tenant_company_id em TODAS as tabelas base com company_id
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT c.table_name
    FROM information_schema.columns c
    JOIN information_schema.tables t
      ON t.table_schema = c.table_schema
     AND t.table_name = c.table_name
    WHERE c.table_schema = 'public'
      AND c.column_name = 'company_id'
      AND t.table_type = 'BASE TABLE'
      AND c.table_name NOT IN ('user_profiles', 'user_company_memberships', 'saas_subscriptions', 'saas_invoices', 'saas_feature_requests')
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_enforce_tenant_company_id ON public.%I;', r.table_name);
    EXECUTE format(
      'CREATE TRIGGER trg_enforce_tenant_company_id BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.enforce_tenant_company_id();',
      r.table_name
    );
  END LOOP;
END $$;

-- Hardening tenant check em create_omnichannel_order_tx
CREATE OR REPLACE FUNCTION public.create_omnichannel_order_tx(p_company_id uuid, p_provider text, p_channel text, p_external_order_id text, p_customer jsonb, p_items jsonb, p_discount numeric DEFAULT 0, p_shipping numeric DEFAULT 0, p_payment_method text DEFAULT 'online'::text, p_payment_status text DEFAULT 'pending'::text, p_reserve_minutes integer DEFAULT 30, p_notes text DEFAULT NULL::text, p_metadata jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_order_id uuid;
  v_order_number bigint;
  v_item jsonb;
  v_prod record;
  v_qty numeric;
  v_unit_price numeric;
  v_item_discount numeric;
  v_item_total numeric;
  v_subtotal numeric := 0;
  v_total numeric := 0;
  v_available numeric;
  v_initial_status text;
  v_stock_mode text;
BEGIN
  -- Etapa 37.2: Nunca confiar em p_company_id enviado pelo frontend/usuário autenticado
  IF auth.uid() IS NOT NULL AND NOT public.is_superadmin() THEN
    IF p_company_id IS DISTINCT FROM public.current_company_id() THEN
      RAISE EXCEPTION 'Violação de isolamento multi-tenant: p_company_id não pertence à sessão autenticada.';
    END IF;
  END IF;
  IF p_company_id IS NULL THEN
    RAISE EXCEPTION 'Empresa alvo (p_company_id) obrigatória.';
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Pedido omnichannel deve conter ao menos um item válido.';
  END IF;

  v_initial_status := CASE WHEN p_payment_status = 'paid' THEN 'confirmed' ELSE 'awaiting_payment' END;
  v_stock_mode := CASE WHEN p_payment_status = 'paid' THEN 'deducted' ELSE 'reserved' END;

  INSERT INTO public.omnichannel_orders (
    company_id, integration_provider, channel, external_order_id,
    customer_name, customer_document, customer_phone, customer_email, delivery_address,
    discount_amount, shipping_amount, payment_method, payment_status,
    order_status, delivery_status, stock_status, notes, metadata
  ) VALUES (
    p_company_id,
    COALESCE(NULLIF(p_provider, ''), 'ecommerce_whitelabel'),
    COALESCE(NULLIF(p_channel, ''), 'ecommerce'),
    p_external_order_id,
    COALESCE(NULLIF(p_customer->>'name', ''), 'Cliente Online'),
    p_customer->>'document',
    p_customer->>'phone',
    p_customer->>'email',
    COALESCE(p_customer->'address', '{}'::jsonb),
    COALESCE(p_discount, 0),
    COALESCE(p_shipping, 0),
    COALESCE(NULLIF(p_payment_method, ''), 'online'),
    COALESCE(NULLIF(p_payment_status, ''), 'pending'),
    v_initial_status,
    'pending',
    v_stock_mode,
    p_notes,
    COALESCE(p_metadata, '{}'::jsonb)
  )
  RETURNING id, order_number INTO v_order_id, v_order_number;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := COALESCE((v_item->>'quantity')::numeric, (v_item->>'qty')::numeric, 0);
    IF v_qty <= 0 THEN
      RAISE EXCEPTION 'Quantidade inválida para o item %', COALESCE(v_item->>'sku', v_item->>'product_id', 'desconhecido');
    END IF;

    SELECT id, name, sku, barcode, unit, price, online_price, stock, reserved_stock, active
    INTO v_prod
    FROM public.products
    WHERE company_id = p_company_id
      AND (
        (v_item->>'product_id' IS NOT NULL AND id = (v_item->>'product_id')::uuid)
        OR (v_item->>'sku' IS NOT NULL AND sku = v_item->>'sku')
        OR (v_item->>'barcode' IS NOT NULL AND barcode = v_item->>'barcode')
      )
    LIMIT 1
    FOR UPDATE;

    IF NOT FOUND OR NOT v_prod.active THEN
      RAISE EXCEPTION 'Produto não encontrado ou inativo: %', COALESCE(v_item->>'sku', v_item->>'product_id');
    END IF;

    v_available := COALESCE(v_prod.stock, 0) - COALESCE(v_prod.reserved_stock, 0);
    IF v_available < v_qty THEN
      RAISE EXCEPTION 'Estoque insuficiente para % (disponível: %, solicitado: %)', v_prod.name, v_available, v_qty;
    END IF;

    v_unit_price := COALESCE((v_item->>'unit_price')::numeric, v_prod.online_price, v_prod.price, 0);
    v_item_discount := COALESCE((v_item->>'discount')::numeric, 0);
    v_item_total := GREATEST(0, (v_qty * v_unit_price) - v_item_discount);
    v_subtotal := v_subtotal + v_item_total;

    INSERT INTO public.omnichannel_order_items (
      order_id, company_id, product_id, sku, product_name, unit,
      quantity, unit_price, discount_amount, total_price
    ) VALUES (
      v_order_id, p_company_id, v_prod.id, v_prod.sku, v_prod.name, COALESCE(v_prod.unit, 'UN'),
      v_qty, v_unit_price, v_item_discount, v_item_total
    );

    IF p_payment_status = 'paid' THEN
      UPDATE public.products
      SET stock = stock - v_qty,
          stock_revision = stock_revision + 1,
          updated_at = now()
      WHERE id = v_prod.id;

      INSERT INTO public.stock_movements (product_id, type, quantity, reason)
      VALUES (v_prod.id, 'out', v_qty, format('Pedido Omnichannel #%s (%s)', v_order_number, p_external_order_id));
    ELSE
      UPDATE public.products
      SET reserved_stock = reserved_stock + v_qty,
          stock_revision = stock_revision + 1,
          updated_at = now()
      WHERE id = v_prod.id;

      INSERT INTO public.stock_reservations (
        company_id, product_id, order_id, external_reference, quantity, status, expires_at
      ) VALUES (
        p_company_id, v_prod.id, v_order_id, p_external_order_id, v_qty, 'reserved',
        now() + make_interval(mins => GREATEST(5, COALESCE(p_reserve_minutes, 30)))
      );
    END IF;
  END LOOP;

  v_total := GREATEST(0, v_subtotal - COALESCE(p_discount, 0) + COALESCE(p_shipping, 0));

  UPDATE public.omnichannel_orders
  SET subtotal = v_subtotal,
      total_amount = v_total,
      updated_at = now()
  WHERE id = v_order_id;

  INSERT INTO public.omnichannel_order_history (order_id, company_id, previous_status, new_status, actor, reason)
  VALUES (v_order_id, p_company_id, NULL, v_initial_status, p_provider, 'Pedido recebido via Nexa Connect API');

  INSERT INTO public.integration_outbox_events (company_id, event_type, aggregate_type, aggregate_id, payload)
  VALUES (
    p_company_id,
    'order.created',
    'omnichannel_order',
    v_order_id,
    jsonb_build_object(
      'order_id', v_order_id,
      'order_number', v_order_number,
      'external_order_id', p_external_order_id,
      'channel', p_channel,
      'order_status', v_initial_status,
      'payment_status', p_payment_status,
      'total_amount', v_total
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'order_id', v_order_id,
    'order_number', v_order_number,
    'external_order_id', p_external_order_id,
    'order_status', v_initial_status,
    'payment_status', p_payment_status,
    'stock_status', v_stock_mode,
    'subtotal', v_subtotal,
    'total_amount', v_total
  );
END;
$function$;

-- Hardening tenant check em transition_omnichannel_order_tx
CREATE OR REPLACE FUNCTION public.transition_omnichannel_order_tx(p_company_id uuid, p_order_id uuid, p_new_status text, p_reason text DEFAULT NULL::text, p_cancel_items jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_order record;
  v_it record;
  v_citem jsonb;
  v_cancel_qty numeric;
BEGIN
  -- Etapa 37.2: Nunca confiar em p_company_id enviado pelo frontend/usuário autenticado
  IF auth.uid() IS NOT NULL AND NOT public.is_superadmin() THEN
    IF p_company_id IS DISTINCT FROM public.current_company_id() THEN
      RAISE EXCEPTION 'Violação de isolamento multi-tenant: p_company_id não pertence à sessão autenticada.';
    END IF;
  END IF;
  IF p_company_id IS NULL THEN
    RAISE EXCEPTION 'Empresa alvo (p_company_id) obrigatória.';
  END IF;
  SELECT * INTO v_order
  FROM public.omnichannel_orders
  WHERE id = p_order_id AND company_id = p_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido omnichannel não encontrado neste estabelecimento.';
  END IF;

  IF v_order.order_status IN ('cancelled', 'refunded') AND p_new_status IN ('cancelled', 'refunded') THEN
    RETURN jsonb_build_object('ok', true, 'order_id', v_order.id, 'order_status', v_order.order_status, 'idempotent', true);
  END IF;

  IF p_new_status = 'confirmed' AND v_order.stock_status = 'reserved' THEN
    FOR v_it IN SELECT * FROM public.omnichannel_order_items WHERE order_id = v_order.id LOOP
      UPDATE public.products
      SET reserved_stock = GREATEST(0, reserved_stock - v_it.quantity),
          stock = GREATEST(0, stock - v_it.quantity),
          stock_revision = stock_revision + 1,
          updated_at = now()
      WHERE id = v_it.product_id;

      INSERT INTO public.stock_movements (product_id, type, quantity, reason)
      VALUES (v_it.product_id, 'out', v_it.quantity, format('Confirmação Pedido Omnichannel #%s', v_order.order_number));
    END LOOP;

    UPDATE public.stock_reservations
    SET status = 'confirmed', resolved_at = now()
    WHERE order_id = v_order.id AND status = 'reserved';

    UPDATE public.omnichannel_orders
    SET order_status = 'confirmed',
        payment_status = 'paid',
        stock_status = 'deducted',
        updated_at = now()
    WHERE id = v_order.id;

  ELSIF p_new_status IN ('cancelled', 'refunded') THEN
    IF p_cancel_items IS NOT NULL AND jsonb_array_length(p_cancel_items) > 0 THEN
      FOR v_citem IN SELECT * FROM jsonb_array_elements(p_cancel_items) LOOP
        v_cancel_qty := COALESCE((v_citem->>'quantity')::numeric, 0);
        SELECT * INTO v_it FROM public.omnichannel_order_items
        WHERE order_id = v_order.id AND product_id = (v_citem->>'product_id')::uuid
        FOR UPDATE;

        IF FOUND AND v_cancel_qty > 0 AND (v_it.quantity - v_it.cancelled_quantity) >= v_cancel_qty THEN
          UPDATE public.omnichannel_order_items
          SET cancelled_quantity = cancelled_quantity + v_cancel_qty
          WHERE id = v_it.id;

          IF v_order.stock_status = 'reserved' THEN
            UPDATE public.products
            SET reserved_stock = GREATEST(0, reserved_stock - v_cancel_qty), stock_revision = stock_revision + 1
            WHERE id = v_it.product_id;
          ELSIF v_order.stock_status = 'deducted' THEN
            UPDATE public.products
            SET stock = stock + v_cancel_qty, stock_revision = stock_revision + 1
            WHERE id = v_it.product_id;

            INSERT INTO public.stock_movements (product_id, type, quantity, reason)
            VALUES (v_it.product_id, 'in', v_cancel_qty, format('Cancelamento Parcial Pedido #%s', v_order.order_number));
          END IF;
        END IF;
      END LOOP;
    ELSE
      FOR v_it IN SELECT * FROM public.omnichannel_order_items WHERE order_id = v_order.id LOOP
        v_cancel_qty := GREATEST(0, v_it.quantity - v_it.cancelled_quantity);
        IF v_cancel_qty > 0 THEN
          UPDATE public.omnichannel_order_items SET cancelled_quantity = v_it.quantity WHERE id = v_it.id;
          IF v_order.stock_status = 'reserved' THEN
            UPDATE public.products
            SET reserved_stock = GREATEST(0, reserved_stock - v_cancel_qty), stock_revision = stock_revision + 1
            WHERE id = v_it.product_id;
          ELSIF v_order.stock_status = 'deducted' THEN
            UPDATE public.products
            SET stock = stock + v_cancel_qty, stock_revision = stock_revision + 1
            WHERE id = v_it.product_id;

            INSERT INTO public.stock_movements (product_id, type, quantity, reason)
            VALUES (v_it.product_id, 'in', v_cancel_qty, format('Cancelamento Pedido #%s', v_order.order_number));
          END IF;
        END IF;
      END LOOP;

      UPDATE public.stock_reservations
      SET status = 'released', resolved_at = now()
      WHERE order_id = v_order.id AND status = 'reserved';

      UPDATE public.omnichannel_orders
      SET order_status = p_new_status,
          payment_status = CASE WHEN p_new_status = 'refunded' THEN 'refunded' ELSE payment_status END,
          stock_status = 'released',
          updated_at = now()
      WHERE id = v_order.id;
    END IF;
  ELSE
    UPDATE public.omnichannel_orders
    SET order_status = p_new_status,
        delivery_status = CASE
          WHEN p_new_status = 'preparing' THEN 'packing'
          WHEN p_new_status = 'out_for_delivery' THEN 'dispatched'
          WHEN p_new_status = 'completed' THEN 'delivered'
          ELSE delivery_status
        END,
        updated_at = now()
    WHERE id = v_order.id;
  END IF;

  INSERT INTO public.omnichannel_order_history (order_id, company_id, previous_status, new_status, actor, reason)
  VALUES (v_order.id, p_company_id, v_order.order_status, p_new_status, 'api', p_reason);

  INSERT INTO public.integration_outbox_events (company_id, event_type, aggregate_type, aggregate_id, payload)
  VALUES (
    p_company_id,
    CASE WHEN p_new_status IN ('cancelled', 'refunded') THEN 'order.cancelled' ELSE 'order.updated' END,
    'omnichannel_order',
    v_order.id,
    jsonb_build_object(
      'order_id', v_order.id,
      'external_order_id', v_order.external_order_id,
      'previous_status', v_order.order_status,
      'order_status', p_new_status,
      'reason', p_reason
    )
  );

  RETURN jsonb_build_object('ok', true, 'order_id', v_order.id, 'order_status', p_new_status);
END;
$function$;

-- Hardening tenant check em record_sale_payments_tx
CREATE OR REPLACE FUNCTION public.record_sale_payments_tx(p_company_id uuid, p_sale_id uuid, p_sale_total numeric, p_payments jsonb, p_channel text DEFAULT 'pos'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_pay jsonb;
  v_amount numeric;
  v_fee numeric;
  v_method text;
  v_total_paid numeric := 0;
  v_cash_paid numeric := 0;
  v_change numeric := 0;
  v_remaining numeric := 0;
BEGIN
  -- Etapa 37.2: Nunca confiar em p_company_id enviado pelo frontend/usuário autenticado
  IF auth.uid() IS NOT NULL AND NOT public.is_superadmin() THEN
    IF p_company_id IS DISTINCT FROM public.current_company_id() THEN
      RAISE EXCEPTION 'Violação de isolamento multi-tenant: p_company_id não pertence à sessão autenticada.';
    END IF;
  END IF;
  IF p_company_id IS NULL THEN
    RAISE EXCEPTION 'Empresa alvo (p_company_id) obrigatória.';
  END IF;
  IF p_payments IS NULL OR jsonb_typeof(p_payments) <> 'array' OR jsonb_array_length(p_payments) = 0 THEN
    RAISE EXCEPTION 'Informe ao menos uma forma de pagamento válida.';
  END IF;

  FOR v_pay IN SELECT * FROM jsonb_array_elements(p_payments)
  LOOP
    v_amount := ROUND(COALESCE((v_pay->>'amount')::numeric, 0), 2);
    v_fee := ROUND(COALESCE((v_pay->>'fee_amount')::numeric, 0), 2);
    v_method := COALESCE(NULLIF(v_pay->>'payment_method', ''), 'cash');

    IF v_amount <= 0 THEN
      RAISE EXCEPTION 'Valor de pagamento inválido ou negativo para %', v_method;
    END IF;

    v_total_paid := v_total_paid + v_amount;
    IF v_method = 'cash' THEN
      v_cash_paid := v_cash_paid + v_amount;
    END IF;
  END LOOP;

  IF ROUND(v_total_paid, 2) < ROUND(p_sale_total, 2) THEN
    v_remaining := ROUND(p_sale_total - v_total_paid, 2);
    RAISE EXCEPTION 'Saldo pendente de R$ %. Não é permitido finalizar venda incompleta.', v_remaining;
  END IF;

  IF v_total_paid > p_sale_total THEN
    v_change := ROUND(v_total_paid - p_sale_total, 2);
    IF v_change > v_cash_paid THEN
      RAISE EXCEPTION 'Troco (R$ %) não pode exceder o valor pago em dinheiro (R$ %).', v_change, v_cash_paid;
    END IF;
  END IF;

  FOR v_pay IN SELECT * FROM jsonb_array_elements(p_payments)
  LOOP
    v_amount := ROUND((v_pay->>'amount')::numeric, 2);
    v_fee := ROUND(COALESCE((v_pay->>'fee_amount')::numeric, 0), 2);
    v_method := COALESCE(NULLIF(v_pay->>'payment_method', ''), 'cash');

    INSERT INTO public.payment_transactions (
      company_id, sale_id, channel, payment_method, capture_mode, verified_by_provider,
      provider_code, card_brand, card_last4, installments,
      gross_amount, fee_amount, net_amount, change_given, status
    ) VALUES (
      p_company_id,
      p_sale_id,
      p_channel,
      v_method,
      COALESCE(NULLIF(v_pay->>'capture_mode', ''), 'manual'),
      COALESCE((v_pay->>'verified_by_provider')::boolean, false),
      v_pay->>'provider_code',
      v_pay->>'card_brand',
      v_pay->>'card_last4',
      GREATEST(1, COALESCE((v_pay->>'installments')::integer, 1)),
      v_amount,
      v_fee,
      GREATEST(0, v_amount - v_fee - CASE WHEN v_method = 'cash' THEN v_change ELSE 0 END),
      CASE WHEN v_method = 'cash' THEN v_change ELSE 0 END,
      COALESCE(NULLIF(v_pay->>'status', ''), 'paid')
    );
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'sale_total', ROUND(p_sale_total, 2),
    'total_paid', ROUND(v_total_paid, 2),
    'change_given', v_change
  );
END;
$function$;
