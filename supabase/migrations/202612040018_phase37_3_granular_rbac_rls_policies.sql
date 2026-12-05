-- ==============================================================================
-- FASE 37.3 — Revisão Granular de Políticas RLS (SELECT / INSERT / UPDATE / DELETE)
-- ==============================================================================

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND (
        policyname IN ('strict_company_isolation', 'auth full access', 'Enable all access for authenticated users')
        OR (cmd = 'ALL' AND tablename NOT IN ('rate_limits', 'user_company_memberships'))
      )
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I;', r.policyname, r.schemaname, r.tablename);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.is_own_company_sale(_sale_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.sales s WHERE s.id = _sale_id AND s.company_id = public.current_company_id());
$$;

CREATE OR REPLACE FUNCTION public.is_own_company_cash_session(_session_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.cash_sessions cs WHERE cs.id = _session_id AND cs.company_id = public.current_company_id());
$$;

CREATE OR REPLACE FUNCTION public.is_own_company_product(_product_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.products p WHERE p.id = _product_id AND p.company_id = public.current_company_id());
$$;

CREATE OR REPLACE FUNCTION public.is_own_company_refund(_refund_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.sale_refunds sr WHERE sr.id = _refund_id AND sr.company_id = public.current_company_id());
$$;

DROP POLICY IF EXISTS "companies_select_member" ON public.companies;
CREATE POLICY "companies_select_member" ON public.companies FOR SELECT TO authenticated
USING (id = public.current_company_id() OR public.is_superadmin());

DROP POLICY IF EXISTS "companies_update_admin" ON public.companies;
CREATE POLICY "companies_update_admin" ON public.companies FOR UPDATE TO authenticated
USING ((id = public.current_company_id() AND public.has_company_permission('can_configure_company')) OR public.is_superadmin())
WITH CHECK ((id = public.current_company_id() AND public.has_company_permission('can_configure_company')) OR public.is_superadmin());

DROP POLICY IF EXISTS "user_profiles_select_tenant" ON public.user_profiles;
CREATE POLICY "user_profiles_select_tenant" ON public.user_profiles FOR SELECT TO authenticated
USING (id = auth.uid() OR (company_id IS NOT NULL AND company_id = public.current_company_id()) OR public.is_superadmin());

DROP POLICY IF EXISTS "user_profiles_update_self" ON public.user_profiles;
CREATE POLICY "user_profiles_update_self" ON public.user_profiles FOR UPDATE TO authenticated
USING (id = auth.uid() OR public.is_superadmin())
WITH CHECK (id = auth.uid() OR public.is_superadmin());

DROP POLICY IF EXISTS "company_roles_select" ON public.company_roles;
CREATE POLICY "company_roles_select" ON public.company_roles FOR SELECT TO authenticated
USING (company_id = public.current_company_id() OR public.is_superadmin());
DROP POLICY IF EXISTS "company_roles_insert" ON public.company_roles;
CREATE POLICY "company_roles_insert" ON public.company_roles FOR INSERT TO authenticated
WITH CHECK (company_id = public.current_company_id() AND public.has_company_permission('manage_users'));
DROP POLICY IF EXISTS "company_roles_update" ON public.company_roles;
CREATE POLICY "company_roles_update" ON public.company_roles FOR UPDATE TO authenticated
USING (company_id = public.current_company_id() AND public.has_company_permission('manage_users'))
WITH CHECK (company_id = public.current_company_id() AND public.has_company_permission('manage_users'));
DROP POLICY IF EXISTS "company_roles_delete" ON public.company_roles;
CREATE POLICY "company_roles_delete" ON public.company_roles FOR DELETE TO authenticated
USING (company_id = public.current_company_id() AND public.has_company_permission('manage_users'));

DROP POLICY IF EXISTS "company_invites_select" ON public.company_invites;
CREATE POLICY "company_invites_select" ON public.company_invites FOR SELECT TO authenticated
USING (company_id = public.current_company_id() AND public.has_company_permission('manage_users'));
DROP POLICY IF EXISTS "company_invites_insert" ON public.company_invites;
CREATE POLICY "company_invites_insert" ON public.company_invites FOR INSERT TO authenticated
WITH CHECK (company_id = public.current_company_id() AND public.has_company_permission('manage_users'));
DROP POLICY IF EXISTS "company_invites_update" ON public.company_invites;
CREATE POLICY "company_invites_update" ON public.company_invites FOR UPDATE TO authenticated
USING (company_id = public.current_company_id() AND public.has_company_permission('manage_users'))
WITH CHECK (company_id = public.current_company_id() AND public.has_company_permission('manage_users'));
DROP POLICY IF EXISTS "company_invites_delete" ON public.company_invites;
CREATE POLICY "company_invites_delete" ON public.company_invites FOR DELETE TO authenticated
USING (company_id = public.current_company_id() AND public.has_company_permission('manage_users'));

-- ==============================================================================
-- 4. CATÁLOGO, PREÇOS, CUSTOS E PERFIL FISCAL DE PRODUTOS
-- ==============================================================================

DROP POLICY IF EXISTS "products_select" ON public.products;
CREATE POLICY "products_select" ON public.products FOR SELECT TO authenticated
USING (company_id = public.current_company_id());
DROP POLICY IF EXISTS "products_insert" ON public.products;
CREATE POLICY "products_insert" ON public.products FOR INSERT TO authenticated
WITH CHECK (company_id = public.current_company_id() AND public.has_company_permission('can_manage_products'));
DROP POLICY IF EXISTS "products_update" ON public.products;
CREATE POLICY "products_update" ON public.products FOR UPDATE TO authenticated
USING (company_id = public.current_company_id() AND public.has_company_permission('can_manage_products'))
WITH CHECK (company_id = public.current_company_id() AND public.has_company_permission('can_manage_products'));
DROP POLICY IF EXISTS "products_delete" ON public.products;
CREATE POLICY "products_delete" ON public.products FOR DELETE TO authenticated
USING (company_id = public.current_company_id() AND public.has_company_permission('can_manage_products'));

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['product_barcodes', 'product_variants', 'product_categories', 'product_brands', 'product_external_mappings']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "%1$s_select" ON public.%2$I; CREATE POLICY "%1$s_select" ON public.%2$I FOR SELECT TO authenticated USING (company_id = public.current_company_id());', t, t);
    EXECUTE format('DROP POLICY IF EXISTS "%1$s_insert" ON public.%2$I; CREATE POLICY "%1$s_insert" ON public.%2$I FOR INSERT TO authenticated WITH CHECK (company_id = public.current_company_id() AND public.has_company_permission(''can_manage_products''));', t, t);
    EXECUTE format('DROP POLICY IF EXISTS "%1$s_update" ON public.%2$I; CREATE POLICY "%1$s_update" ON public.%2$I FOR UPDATE TO authenticated USING (company_id = public.current_company_id() AND public.has_company_permission(''can_manage_products'')) WITH CHECK (company_id = public.current_company_id() AND public.has_company_permission(''can_manage_products''));', t, t);
    EXECUTE format('DROP POLICY IF EXISTS "%1$s_delete" ON public.%2$I; CREATE POLICY "%1$s_delete" ON public.%2$I FOR DELETE TO authenticated USING (company_id = public.current_company_id() AND public.has_company_permission(''can_manage_products''));', t, t);
  END LOOP;
END $$;

DROP POLICY IF EXISTS "product_fiscal_profiles_select" ON public.product_fiscal_profiles;
CREATE POLICY "product_fiscal_profiles_select" ON public.product_fiscal_profiles FOR SELECT TO authenticated
USING (company_id = public.current_company_id());
DROP POLICY IF EXISTS "product_fiscal_profiles_insert" ON public.product_fiscal_profiles;
CREATE POLICY "product_fiscal_profiles_insert" ON public.product_fiscal_profiles FOR INSERT TO authenticated
WITH CHECK (company_id = public.current_company_id() AND (public.has_company_permission('can_manage_products') OR public.has_company_permission('can_configure_company')));
DROP POLICY IF EXISTS "product_fiscal_profiles_update" ON public.product_fiscal_profiles;
CREATE POLICY "product_fiscal_profiles_update" ON public.product_fiscal_profiles FOR UPDATE TO authenticated
USING (company_id = public.current_company_id() AND (public.has_company_permission('can_manage_products') OR public.has_company_permission('can_configure_company')))
WITH CHECK (company_id = public.current_company_id() AND (public.has_company_permission('can_manage_products') OR public.has_company_permission('can_configure_company')));
DROP POLICY IF EXISTS "product_fiscal_profiles_delete" ON public.product_fiscal_profiles;
CREATE POLICY "product_fiscal_profiles_delete" ON public.product_fiscal_profiles FOR DELETE TO authenticated
USING (company_id = public.current_company_id() AND (public.has_company_permission('can_manage_products') OR public.has_company_permission('can_configure_company')));

DROP POLICY IF EXISTS "product_price_history_select" ON public.product_price_history;
CREATE POLICY "product_price_history_select" ON public.product_price_history FOR SELECT TO authenticated
USING (company_id = public.current_company_id() AND (public.has_company_permission('can_view_costs') OR public.has_company_permission('can_manage_products')));
DROP POLICY IF EXISTS "product_price_history_insert" ON public.product_price_history;
CREATE POLICY "product_price_history_insert" ON public.product_price_history FOR INSERT TO authenticated
WITH CHECK (company_id = public.current_company_id() AND public.has_company_permission('can_manage_products'));

-- ==============================================================================
-- 5. ESTOQUE, LOTES, RESERVAS E COMPRAS
-- ==============================================================================

DROP POLICY IF EXISTS "product_batches_select" ON public.product_batches;
CREATE POLICY "product_batches_select" ON public.product_batches FOR SELECT TO authenticated
USING (company_id = public.current_company_id());
DROP POLICY IF EXISTS "product_batches_insert" ON public.product_batches;
CREATE POLICY "product_batches_insert" ON public.product_batches FOR INSERT TO authenticated
WITH CHECK (company_id = public.current_company_id() AND (public.has_company_permission('can_move_stock') OR public.has_company_permission('can_manage_products')));
DROP POLICY IF EXISTS "product_batches_update" ON public.product_batches;
CREATE POLICY "product_batches_update" ON public.product_batches FOR UPDATE TO authenticated
USING (company_id = public.current_company_id() AND (public.has_company_permission('can_move_stock') OR public.has_company_permission('can_manage_products')))
WITH CHECK (company_id = public.current_company_id() AND (public.has_company_permission('can_move_stock') OR public.has_company_permission('can_manage_products')));
DROP POLICY IF EXISTS "product_batches_delete" ON public.product_batches;
CREATE POLICY "product_batches_delete" ON public.product_batches FOR DELETE TO authenticated
USING (company_id = public.current_company_id() AND public.has_company_permission('can_manage_products'));

DROP POLICY IF EXISTS "stock_reservations_select" ON public.stock_reservations;
CREATE POLICY "stock_reservations_select" ON public.stock_reservations FOR SELECT TO authenticated
USING (company_id = public.current_company_id());
DROP POLICY IF EXISTS "stock_reservations_insert" ON public.stock_reservations;
CREATE POLICY "stock_reservations_insert" ON public.stock_reservations FOR INSERT TO authenticated
WITH CHECK (company_id = public.current_company_id() AND (public.has_company_permission('can_sell') OR public.has_company_permission('can_move_stock')));
DROP POLICY IF EXISTS "stock_reservations_update" ON public.stock_reservations;
CREATE POLICY "stock_reservations_update" ON public.stock_reservations FOR UPDATE TO authenticated
USING (company_id = public.current_company_id() AND (public.has_company_permission('can_sell') OR public.has_company_permission('can_move_stock')))
WITH CHECK (company_id = public.current_company_id() AND (public.has_company_permission('can_sell') OR public.has_company_permission('can_move_stock')));

DROP POLICY IF EXISTS "stock_ledger_select" ON public.stock_ledger;
CREATE POLICY "stock_ledger_select" ON public.stock_ledger FOR SELECT TO authenticated
USING (company_id = public.current_company_id());
DROP POLICY IF EXISTS "stock_ledger_insert" ON public.stock_ledger;
CREATE POLICY "stock_ledger_insert" ON public.stock_ledger FOR INSERT TO authenticated
WITH CHECK (company_id = public.current_company_id() AND (public.has_company_permission('can_move_stock') OR public.has_company_permission('can_sell')));

DROP POLICY IF EXISTS "stock_movements_select" ON public.stock_movements;
CREATE POLICY "stock_movements_select" ON public.stock_movements FOR SELECT TO authenticated
USING (public.is_own_company_product(product_id));
DROP POLICY IF EXISTS "stock_movements_insert" ON public.stock_movements;
CREATE POLICY "stock_movements_insert" ON public.stock_movements FOR INSERT TO authenticated
WITH CHECK (public.is_own_company_product(product_id) AND (public.has_company_permission('can_move_stock') OR public.has_company_permission('can_sell')));

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['suppliers', 'purchase_orders', 'purchase_order_items', 'purchase_receipts']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "%1$s_select" ON public.%2$I; CREATE POLICY "%1$s_select" ON public.%2$I FOR SELECT TO authenticated USING (company_id = public.current_company_id() AND (public.has_company_permission(''can_move_stock'') OR public.has_company_permission(''can_view_costs'') OR public.has_company_permission(''can_manage_products'')));', t, t);
    EXECUTE format('DROP POLICY IF EXISTS "%1$s_insert" ON public.%2$I; CREATE POLICY "%1$s_insert" ON public.%2$I FOR INSERT TO authenticated WITH CHECK (company_id = public.current_company_id() AND (public.has_company_permission(''can_move_stock'') OR public.has_company_permission(''can_manage_products'')));', t, t);
    EXECUTE format('DROP POLICY IF EXISTS "%1$s_update" ON public.%2$I; CREATE POLICY "%1$s_update" ON public.%2$I FOR UPDATE TO authenticated USING (company_id = public.current_company_id() AND (public.has_company_permission(''can_move_stock'') OR public.has_company_permission(''can_manage_products''))) WITH CHECK (company_id = public.current_company_id() AND (public.has_company_permission(''can_move_stock'') OR public.has_company_permission(''can_manage_products'')));', t, t);
    EXECUTE format('DROP POLICY IF EXISTS "%1$s_delete" ON public.%2$I; CREATE POLICY "%1$s_delete" ON public.%2$I FOR DELETE TO authenticated USING (company_id = public.current_company_id() AND public.has_company_permission(''can_manage_products''));', t, t);
  END LOOP;
END $$;

DROP POLICY IF EXISTS "sales_select" ON public.sales;
CREATE POLICY "sales_select" ON public.sales FOR SELECT TO authenticated
USING (company_id = public.current_company_id());
DROP POLICY IF EXISTS "sales_insert" ON public.sales;
CREATE POLICY "sales_insert" ON public.sales FOR INSERT TO authenticated
WITH CHECK (company_id = public.current_company_id() AND public.has_company_permission('can_sell'));
DROP POLICY IF EXISTS "sales_update" ON public.sales;
CREATE POLICY "sales_update" ON public.sales FOR UPDATE TO authenticated
USING (company_id = public.current_company_id() AND (public.has_company_permission('can_sell') OR public.has_company_permission('cancel_sale')))
WITH CHECK (company_id = public.current_company_id() AND (public.has_company_permission('can_sell') OR public.has_company_permission('cancel_sale')));

DROP POLICY IF EXISTS "sale_items_select" ON public.sale_items;
CREATE POLICY "sale_items_select" ON public.sale_items FOR SELECT TO authenticated
USING (public.is_own_company_sale(sale_id));
DROP POLICY IF EXISTS "sale_items_insert" ON public.sale_items;
CREATE POLICY "sale_items_insert" ON public.sale_items FOR INSERT TO authenticated
WITH CHECK (public.is_own_company_sale(sale_id) AND public.has_company_permission('can_sell'));

DROP POLICY IF EXISTS "sale_payments_select" ON public.sale_payments;
CREATE POLICY "sale_payments_select" ON public.sale_payments FOR SELECT TO authenticated
USING (company_id = public.current_company_id());
DROP POLICY IF EXISTS "sale_payments_insert" ON public.sale_payments;
CREATE POLICY "sale_payments_insert" ON public.sale_payments FOR INSERT TO authenticated
WITH CHECK (company_id = public.current_company_id() AND public.has_company_permission('can_sell'));
DROP POLICY IF EXISTS "sale_payments_update" ON public.sale_payments;
CREATE POLICY "sale_payments_update" ON public.sale_payments FOR UPDATE TO authenticated
USING (company_id = public.current_company_id() AND (public.has_company_permission('can_sell') OR public.has_company_permission('cancel_sale')))
WITH CHECK (company_id = public.current_company_id() AND (public.has_company_permission('can_sell') OR public.has_company_permission('cancel_sale')));

DROP POLICY IF EXISTS "sale_refunds_select" ON public.sale_refunds;
CREATE POLICY "sale_refunds_select" ON public.sale_refunds FOR SELECT TO authenticated
USING (company_id = public.current_company_id());
DROP POLICY IF EXISTS "sale_refunds_insert" ON public.sale_refunds;
CREATE POLICY "sale_refunds_insert" ON public.sale_refunds FOR INSERT TO authenticated
WITH CHECK (company_id = public.current_company_id() AND public.has_company_permission('cancel_sale'));

DROP POLICY IF EXISTS "sale_refund_items_select" ON public.sale_refund_items;
CREATE POLICY "sale_refund_items_select" ON public.sale_refund_items FOR SELECT TO authenticated
USING (public.is_own_company_refund(refund_id));
DROP POLICY IF EXISTS "sale_refund_items_insert" ON public.sale_refund_items;
CREATE POLICY "sale_refund_items_insert" ON public.sale_refund_items FOR INSERT TO authenticated
WITH CHECK (public.is_own_company_refund(refund_id) AND public.has_company_permission('cancel_sale'));

DROP POLICY IF EXISTS "sale_reversals_select" ON public.sale_reversals;
CREATE POLICY "sale_reversals_select" ON public.sale_reversals FOR SELECT TO authenticated
USING (company_id = public.current_company_id());
DROP POLICY IF EXISTS "sale_reversals_insert" ON public.sale_reversals;
CREATE POLICY "sale_reversals_insert" ON public.sale_reversals FOR INSERT TO authenticated
WITH CHECK (company_id = public.current_company_id() AND public.has_company_permission('cancel_sale'));

DROP POLICY IF EXISTS "cash_registers_select" ON public.cash_registers;
CREATE POLICY "cash_registers_select" ON public.cash_registers FOR SELECT TO authenticated
USING (company_id = public.current_company_id());
DROP POLICY IF EXISTS "cash_registers_insert" ON public.cash_registers;
CREATE POLICY "cash_registers_insert" ON public.cash_registers FOR INSERT TO authenticated
WITH CHECK (company_id = public.current_company_id() AND public.has_company_permission('can_configure_company'));
DROP POLICY IF EXISTS "cash_registers_update" ON public.cash_registers;
CREATE POLICY "cash_registers_update" ON public.cash_registers FOR UPDATE TO authenticated
USING (company_id = public.current_company_id() AND public.has_company_permission('can_configure_company'))
WITH CHECK (company_id = public.current_company_id() AND public.has_company_permission('can_configure_company'));
DROP POLICY IF EXISTS "cash_registers_delete" ON public.cash_registers;
CREATE POLICY "cash_registers_delete" ON public.cash_registers FOR DELETE TO authenticated
USING (company_id = public.current_company_id() AND public.has_company_permission('can_configure_company'));

DROP POLICY IF EXISTS "cash_sessions_select" ON public.cash_sessions;
CREATE POLICY "cash_sessions_select" ON public.cash_sessions FOR SELECT TO authenticated
USING (company_id = public.current_company_id());
DROP POLICY IF EXISTS "cash_sessions_insert" ON public.cash_sessions;
CREATE POLICY "cash_sessions_insert" ON public.cash_sessions FOR INSERT TO authenticated
WITH CHECK (company_id = public.current_company_id() AND (public.has_company_permission('can_sell') OR public.has_company_permission('close_cash')));
DROP POLICY IF EXISTS "cash_sessions_update" ON public.cash_sessions;
CREATE POLICY "cash_sessions_update" ON public.cash_sessions FOR UPDATE TO authenticated
USING (company_id = public.current_company_id() AND (public.has_company_permission('can_sell') OR public.has_company_permission('close_cash')))
WITH CHECK (company_id = public.current_company_id() AND (public.has_company_permission('can_sell') OR public.has_company_permission('close_cash')));

DROP POLICY IF EXISTS "cash_movements_select" ON public.cash_movements;
CREATE POLICY "cash_movements_select" ON public.cash_movements FOR SELECT TO authenticated
USING (public.is_own_company_cash_session(session_id));
DROP POLICY IF EXISTS "cash_movements_insert" ON public.cash_movements;
CREATE POLICY "cash_movements_insert" ON public.cash_movements FOR INSERT TO authenticated
WITH CHECK (public.is_own_company_cash_session(session_id) AND (public.has_company_permission('can_sell') OR public.has_company_permission('close_cash')));

DROP POLICY IF EXISTS "customers_select" ON public.customers;
CREATE POLICY "customers_select" ON public.customers FOR SELECT TO authenticated
USING (company_id = public.current_company_id());
DROP POLICY IF EXISTS "customers_insert" ON public.customers;
CREATE POLICY "customers_insert" ON public.customers FOR INSERT TO authenticated
WITH CHECK (company_id = public.current_company_id() AND (public.has_company_permission('can_sell') OR public.has_company_permission('can_manage_products')));
DROP POLICY IF EXISTS "customers_update" ON public.customers;
CREATE POLICY "customers_update" ON public.customers FOR UPDATE TO authenticated
USING (company_id = public.current_company_id() AND (public.has_company_permission('can_sell') OR public.has_company_permission('can_manage_products')))
WITH CHECK (company_id = public.current_company_id() AND (public.has_company_permission('can_sell') OR public.has_company_permission('can_manage_products')));
DROP POLICY IF EXISTS "customers_delete" ON public.customers;
CREATE POLICY "customers_delete" ON public.customers FOR DELETE TO authenticated
USING (company_id = public.current_company_id() AND public.has_company_permission('can_configure_company'));

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['customer_credits', 'customer_ledger', 'gift_cards', 'loyalty_ledger', 'segment_orders', 'omnichannel_orders', 'omnichannel_order_items', 'omnichannel_order_history', 'pix_charges', 'payment_transactions', 'payment_state_history']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "%1$s_select" ON public.%2$I; CREATE POLICY "%1$s_select" ON public.%2$I FOR SELECT TO authenticated USING (company_id = public.current_company_id());', t, t);
    EXECUTE format('DROP POLICY IF EXISTS "%1$s_insert" ON public.%2$I; CREATE POLICY "%1$s_insert" ON public.%2$I FOR INSERT TO authenticated WITH CHECK (company_id = public.current_company_id() AND public.has_company_permission(''can_sell''));', t, t);
    EXECUTE format('DROP POLICY IF EXISTS "%1$s_update" ON public.%2$I; CREATE POLICY "%1$s_update" ON public.%2$I FOR UPDATE TO authenticated USING (company_id = public.current_company_id() AND (public.has_company_permission(''can_sell'') OR public.has_company_permission(''cancel_sale''))) WITH CHECK (company_id = public.current_company_id() AND (public.has_company_permission(''can_sell'') OR public.has_company_permission(''cancel_sale'')));', t, t);
  END LOOP;
END $$;

DROP POLICY IF EXISTS "discount_coupons_select" ON public.discount_coupons;
CREATE POLICY "discount_coupons_select" ON public.discount_coupons FOR SELECT TO authenticated
USING (company_id = public.current_company_id());
DROP POLICY IF EXISTS "discount_coupons_insert" ON public.discount_coupons;
CREATE POLICY "discount_coupons_insert" ON public.discount_coupons FOR INSERT TO authenticated
WITH CHECK (company_id = public.current_company_id() AND public.has_company_permission('can_configure_company'));
DROP POLICY IF EXISTS "discount_coupons_update" ON public.discount_coupons;
CREATE POLICY "discount_coupons_update" ON public.discount_coupons FOR UPDATE TO authenticated
USING (company_id = public.current_company_id() AND public.has_company_permission('can_configure_company'))
WITH CHECK (company_id = public.current_company_id() AND public.has_company_permission('can_configure_company'));
DROP POLICY IF EXISTS "discount_coupons_delete" ON public.discount_coupons;
CREATE POLICY "discount_coupons_delete" ON public.discount_coupons FOR DELETE TO authenticated
USING (company_id = public.current_company_id() AND public.has_company_permission('can_configure_company'));

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['bank_accounts', 'card_receivables', 'cost_centers', 'financial_entries', 'financial_settlements', 'supplier_payables', 'payment_reconciliations', 'payment_refunds']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "%1$s_select" ON public.%2$I; CREATE POLICY "%1$s_select" ON public.%2$I FOR SELECT TO authenticated USING (company_id = public.current_company_id() AND (public.has_company_permission(''can_view_profits'') OR public.has_company_permission(''can_configure_company'')));', t, t);
    EXECUTE format('DROP POLICY IF EXISTS "%1$s_insert" ON public.%2$I; CREATE POLICY "%1$s_insert" ON public.%2$I FOR INSERT TO authenticated WITH CHECK (company_id = public.current_company_id() AND (public.has_company_permission(''can_view_profits'') OR public.has_company_permission(''can_configure_company'')));', t, t);
    EXECUTE format('DROP POLICY IF EXISTS "%1$s_update" ON public.%2$I; CREATE POLICY "%1$s_update" ON public.%2$I FOR UPDATE TO authenticated USING (company_id = public.current_company_id() AND (public.has_company_permission(''can_view_profits'') OR public.has_company_permission(''can_configure_company''))) WITH CHECK (company_id = public.current_company_id() AND (public.has_company_permission(''can_view_profits'') OR public.has_company_permission(''can_configure_company'')));', t, t);
    EXECUTE format('DROP POLICY IF EXISTS "%1$s_delete" ON public.%2$I; CREATE POLICY "%1$s_delete" ON public.%2$I FOR DELETE TO authenticated USING (company_id = public.current_company_id() AND public.has_company_permission(''can_configure_company''));', t, t);
  END LOOP;
END $$;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['fiscal_settings', 'fiscal_providers', 'payment_providers', 'payment_fee_configs', 'api_keys', 'webhook_endpoints', 'webhook_deliveries', 'integration_connections', 'hardware_profiles', 'receipt_settings', 'offline_terminals']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "%1$s_select" ON public.%2$I; CREATE POLICY "%1$s_select" ON public.%2$I FOR SELECT TO authenticated USING (company_id = public.current_company_id() AND (public.has_company_permission(''can_configure_company'') OR (''%s'' IN (''fiscal_settings'',''receipt_settings'',''hardware_profiles'',''offline_terminals'',''payment_fee_configs'') AND public.has_company_permission(''can_sell''))));', t, t, t);
    EXECUTE format('DROP POLICY IF EXISTS "%1$s_insert" ON public.%2$I; CREATE POLICY "%1$s_insert" ON public.%2$I FOR INSERT TO authenticated WITH CHECK (company_id = public.current_company_id() AND public.has_company_permission(''can_configure_company''));', t, t);
    EXECUTE format('DROP POLICY IF EXISTS "%1$s_update" ON public.%2$I; CREATE POLICY "%1$s_update" ON public.%2$I FOR UPDATE TO authenticated USING (company_id = public.current_company_id() AND public.has_company_permission(''can_configure_company'')) WITH CHECK (company_id = public.current_company_id() AND public.has_company_permission(''can_configure_company''));', t, t);
    EXECUTE format('DROP POLICY IF EXISTS "%1$s_delete" ON public.%2$I; CREATE POLICY "%1$s_delete" ON public.%2$I FOR DELETE TO authenticated USING (company_id = public.current_company_id() AND public.has_company_permission(''can_configure_company''));', t, t);
  END LOOP;
END $$;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['fiscal_documents', 'fiscal_document_events', 'fiscal_number_voids', 'integration_outbox_events', 'offline_sync_logs', 'offline_stock_divergences', 'api_idempotency_keys']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "%1$s_select" ON public.%2$I; CREATE POLICY "%1$s_select" ON public.%2$I FOR SELECT TO authenticated USING (company_id = public.current_company_id());', t, t);
    EXECUTE format('DROP POLICY IF EXISTS "%1$s_insert" ON public.%2$I; CREATE POLICY "%1$s_insert" ON public.%2$I FOR INSERT TO authenticated WITH CHECK (company_id = public.current_company_id() AND (public.has_company_permission(''can_sell'') OR public.has_company_permission(''can_configure_company'')));', t, t);
    EXECUTE format('DROP POLICY IF EXISTS "%1$s_update" ON public.%2$I; CREATE POLICY "%1$s_update" ON public.%2$I FOR UPDATE TO authenticated USING (company_id = public.current_company_id() AND public.has_company_permission(''can_configure_company'')) WITH CHECK (company_id = public.current_company_id() AND public.has_company_permission(''can_configure_company''));', t, t);
  END LOOP;
END $$;
