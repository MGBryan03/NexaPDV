-- ==============================================================================
-- NEXAPDV v1.20.0 - FASE 27: AUDITORIA DE SEGURANÇA MULTIEMPRESA, RLS & RBAC
-- ==============================================================================

-- 1. Corrigir search_path nas funções auxiliares restantes
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'prevent_permanent_record_delete') THEN
    ALTER FUNCTION public.prevent_permanent_record_delete() SET search_path = public;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'text_eq_uuid') THEN
    EXECUTE 'ALTER FUNCTION public.text_eq_uuid(text, uuid) SET search_path = public';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'uuid_eq_text') THEN
    EXECUTE 'ALTER FUNCTION public.uuid_eq_text(uuid, text) SET search_path = public';
  END IF;
END $$;

-- 2. Trigger de integridade multiempresa cruzada (impede vincular produto/venda de outra empresa)
CREATE OR REPLACE FUNCTION public.enforce_same_company_sale_item()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sale_company uuid;
  v_prod_company uuid;
BEGIN
  SELECT company_id INTO v_sale_company FROM public.sales WHERE id = NEW.sale_id;
  SELECT company_id INTO v_prod_company FROM public.products WHERE id = NEW.product_id;

  IF v_sale_company IS NULL OR v_prod_company IS NULL OR v_sale_company <> v_prod_company THEN
    RAISE EXCEPTION 'Violação de isolamento multiempresa: produto e venda pertencem a empresas distintas.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_same_company_sale_item ON public.sale_items;
CREATE TRIGGER trg_enforce_same_company_sale_item
  BEFORE INSERT OR UPDATE ON public.sale_items
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_same_company_sale_item();

CREATE OR REPLACE FUNCTION public.enforce_same_company_purchase_item()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order_company uuid;
  v_prod_company uuid;
BEGIN
  SELECT company_id INTO v_order_company FROM public.purchase_orders WHERE id = NEW.purchase_order_id;
  SELECT company_id INTO v_prod_company FROM public.products WHERE id = NEW.product_id;

  IF v_order_company IS NULL OR v_prod_company IS NULL OR v_order_company <> v_prod_company THEN
    RAISE EXCEPTION 'Violação de isolamento multiempresa: item de compra e produto pertencem a empresas distintas.';
  END IF;

  NEW.company_id := v_order_company;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_same_company_purchase_item ON public.purchase_order_items;
CREATE TRIGGER trg_enforce_same_company_purchase_item
  BEFORE INSERT OR UPDATE ON public.purchase_order_items
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_same_company_purchase_item();

-- 3. Trigger para impedir manipulação de company_id via frontend em qualquer tabela multi-tenant
CREATE OR REPLACE FUNCTION public.enforce_tenant_company_id()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_company uuid;
BEGIN
  -- Permite operações internas de sistema/service_role (quando auth.uid() é nulo) ou superadmin auditado
  IF auth.uid() IS NULL OR public.is_superadmin() THEN
    RETURN NEW;
  END IF;

  v_actor_company := public.current_company_id();
  IF v_actor_company IS NULL THEN
    RAISE EXCEPTION 'Usuário autenticado sem empresa vinculada.';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.company_id IS NOT NULL AND NEW.company_id <> v_actor_company THEN
      RAISE EXCEPTION 'Acesso negado: tentativa de inserir registro em outra empresa.';
    END IF;
    NEW.company_id := v_actor_company;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.company_id IS DISTINCT FROM OLD.company_id THEN
      RAISE EXCEPTION 'Operação proibida: company_id é imutável.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DO $$
DECLARE
  tbl text;
  tenant_tables text[] := ARRAY[
    'products', 'product_categories', 'product_brands', 'product_variants',
    'product_barcodes', 'product_batches', 'product_price_history', 'product_fiscal_profiles',
    'suppliers', 'purchase_orders', 'purchase_order_items',
    'cash_registers', 'cash_sessions', 'sales', 'sale_payments', 'sale_refunds',
    'customers', 'customer_credits', 'customer_ledger', 'discount_coupons', 'gift_cards',
    'segment_orders', 'bank_accounts', 'cost_centers', 'payment_fee_configs',
    'card_receivables', 'financial_entries', 'supplier_payables', 'pix_charges',
    'fiscal_settings', 'fiscal_documents', 'hardware_profiles', 'receipt_settings',
    'api_keys', 'integration_connections', 'webhook_endpoints', 'webhook_deliveries',
    'offline_sync_logs', 'company_roles', 'company_invites', 'saas_support_tickets'
  ];
BEGIN
  FOREACH tbl IN ARRAY tenant_tables LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_enforce_tenant_company_id ON public.%I', tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_enforce_tenant_company_id BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.enforce_tenant_company_id()',
      tbl
    );
  END LOOP;
END $$;

-- 4. Impedir auto-promoção de cargo, status ou superadmin em user_profiles
CREATE OR REPLACE FUNCTION public.guard_user_profile_security()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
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
$$;

DROP TRIGGER IF EXISTS trg_guard_user_profile_security ON public.user_profiles;
CREATE TRIGGER trg_guard_user_profile_security
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_user_profile_security();
-- 5. Função auxiliar de permissão granular RBAC no backend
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

  IF NOT FOUND OR v_profile.status <> 'ativo' OR v_profile.company_id IS NULL THEN
    RETURN false;
  END IF;

  -- Proprietário / Admin da empresa possui acesso pleno ao próprio estabelecimento
  IF v_profile.role IN ('admin', 'proprietario', 'owner') THEN
    RETURN true;
  END IF;

  IF v_profile.role_id IS NULL THEN
    RETURN false;
  END IF;

  SELECT * INTO v_role FROM public.company_roles WHERE id = v_profile.role_id;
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

-- 6. Limpeza de políticas redundantes e imposição de isolamento estrito por empresa
-- (Super Admin não acessa dados comerciais diretamente via SELECT/UPDATE genérico; usa RPCs auditadas)
DO $$
DECLARE
  tbl text;
  strict_tenant_tables text[] := ARRAY[
    'products', 'product_categories', 'product_brands', 'product_variants',
    'product_barcodes', 'product_batches', 'product_price_history', 'product_fiscal_profiles',
    'suppliers', 'purchase_orders', 'purchase_order_items',
    'cash_registers', 'cash_sessions', 'sales', 'sale_payments', 'sale_refunds',
    'customers', 'customer_credits', 'customer_ledger', 'discount_coupons', 'gift_cards',
    'segment_orders', 'bank_accounts', 'cost_centers', 'payment_fee_configs',
    'card_receivables', 'financial_entries', 'supplier_payables', 'pix_charges',
    'fiscal_settings', 'fiscal_documents', 'hardware_profiles', 'receipt_settings',
    'api_keys', 'integration_connections', 'webhook_endpoints', 'webhook_deliveries',
    'offline_sync_logs', 'company_roles', 'company_invites'
  ];
BEGIN
  FOREACH tbl IN ARRAY strict_tenant_tables LOOP
    EXECUTE format('DROP POLICY IF EXISTS "tenant_and_superadmin_isolation" ON public.%I', tbl);
    EXECUTE format('DROP POLICY IF EXISTS "strict_company_isolation" ON public.%I', tbl);
    EXECUTE format(
      'CREATE POLICY "strict_company_isolation" ON public.%I FOR ALL TO authenticated USING (company_id = public.current_company_id()) WITH CHECK (company_id = public.current_company_id())',
      tbl
    );
  END LOOP;
END $$;

-- 7. Bloqueio de DELETE direto em registros financeiros, fiscais e vendas (exige estorno/cancelamento auditado)
DO $$
DECLARE
  tbl text;
  immutable_delete_tables text[] := ARRAY[
    'sales', 'sale_items', 'sale_payments', 'sale_refunds', 'sale_refund_items',
    'fiscal_documents', 'financial_entries', 'card_receivables', 'stock_movements', 'cash_movements'
  ];
BEGIN
  FOREACH tbl IN ARRAY immutable_delete_tables LOOP
    EXECUTE format('DROP POLICY IF EXISTS "deny_direct_delete" ON public.%I', tbl);
    EXECUTE format(
      'CREATE POLICY "deny_direct_delete" ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (false)',
      tbl
    );
  END LOOP;
END $$;

-- 8. Logs de Auditoria e Segurança Append-Only (proibido UPDATE ou DELETE por qualquer usuário)
DROP POLICY IF EXISTS "audit_logs_isolation" ON public.audit_logs;
DROP POLICY IF EXISTS "tenant_and_superadmin_isolation" ON public.audit_logs;
DROP POLICY IF EXISTS "audit_logs_append_only_select" ON public.audit_logs;
DROP POLICY IF EXISTS "audit_logs_append_only_insert" ON public.audit_logs;

CREATE POLICY "audit_logs_append_only_select"
  ON public.audit_logs FOR SELECT TO authenticated
  USING (company_id = public.current_company_id() OR public.is_superadmin());

CREATE POLICY "audit_logs_append_only_insert"
  ON public.audit_logs FOR INSERT TO authenticated
  WITH CHECK (company_id = public.current_company_id() OR public.is_superadmin());

DROP POLICY IF EXISTS "tenant_and_superadmin_isolation" ON public.security_logs;
DROP POLICY IF EXISTS "security_logs_append_only_select" ON public.security_logs;
DROP POLICY IF EXISTS "security_logs_append_only_insert" ON public.security_logs;

CREATE POLICY "security_logs_append_only_select"
  ON public.security_logs FOR SELECT TO authenticated
  USING (company_id = public.current_company_id() OR public.is_superadmin());

CREATE POLICY "security_logs_append_only_insert"
  ON public.security_logs FOR INSERT TO authenticated
  WITH CHECK (company_id = public.current_company_id() OR public.is_superadmin());

-- 9. Comunicados SaaS filtrados por empresa alvo
DROP POLICY IF EXISTS "saas_announcements_select_all" ON public.saas_announcements;
CREATE POLICY "saas_announcements_select_scoped"
  ON public.saas_announcements FOR SELECT TO authenticated
  USING (
    active = true
    AND (target_company_id IS NULL OR target_company_id = public.current_company_id() OR public.is_superadmin())
  );

-- 10. Revogar EXECUTE de anon/PUBLIC em funções administrativas e transacionais críticas (idempotente)
DO $$
DECLARE
  fn_sig text;
  target_fns text[] := ARRAY[
    'public.superadmin_get_overview()',
    'public.superadmin_inspect_company(uuid, text)',
    'public.superadmin_create_announcement(text, text, text, uuid, text)',
    'public.superadmin_update_subscription(uuid, text, text, timestamptz, text, text, text, text, text, text, text)',
    'public.superadmin_set_company_segment(uuid, text, jsonb, boolean)',
    'public.revoke_member_sessions(uuid)',
    'public.invite_company_member(text, text, uuid)',
    'public.update_company_member(uuid, uuid, text)',
    'public.upsert_company_role(uuid, text, boolean, boolean, boolean, boolean, text, text, numeric, text, boolean, text, boolean)',
    'public.cancel_sale(uuid, text)',
    'public.process_sale_refund(uuid, text, text, jsonb, boolean, uuid)',
    'public.set_manager_pin(text)',
    'public.adjust_stock(uuid, text, numeric, text)',
    'public.checkout_sale_v2(jsonb, jsonb, numeric, numeric, numeric, numeric, integer, boolean, text, text, text, text)'
  ];
BEGIN
  FOREACH fn_sig IN ARRAY target_fns LOOP
    IF to_regprocedure(fn_sig) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', fn_sig);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', fn_sig);
    END IF;
  END LOOP;
END $$;