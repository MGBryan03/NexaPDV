-- ==============================================================================
-- FASE 37.4 — Matriz Definitiva de Permissões no Backend (5 Cargos Canônicos)
-- Proprietário | Gerente | Caixa | Estoquista | Financeiro
-- ==============================================================================

-- 1. Adiciona as colunas granulares faltantes da matriz definitiva
ALTER TABLE public.company_roles
  ADD COLUMN IF NOT EXISTS refund_sale_mode text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS can_open_cash boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS can_perform_inventory boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS can_manage_suppliers boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS can_pay_suppliers boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS fiscal_settings_mode text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS can_manage_subscription boolean NOT NULL DEFAULT false;

-- Garante valores válidos nos modos
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'company_roles_refund_sale_mode_chk') THEN
    ALTER TABLE public.company_roles
      ADD CONSTRAINT company_roles_refund_sale_mode_chk CHECK (refund_sale_mode IN ('none', 'pin', 'direct'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'company_roles_fiscal_settings_mode_chk') THEN
    ALTER TABLE public.company_roles
      ADD CONSTRAINT company_roles_fiscal_settings_mode_chk CHECK (fiscal_settings_mode IN ('none', 'pin', 'direct'));
  END IF;
END $$;

-- 2. Função oficial de provisionamento dos 5 cargos canônicos por empresa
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

  -- 1) PROPRIETÁRIO: acesso total, incluindo assinatura e gestão plena de equipe
  INSERT INTO public.company_roles (
    company_id, slug, name, is_system,
    can_sell, can_view_costs, can_manage_products,
    discount_mode, max_discount_percent,
    cancel_sale_mode, refund_sale_mode,
    can_open_cash, close_cash_mode,
    can_perform_inventory, can_move_stock, can_manage_suppliers,
    can_view_profits, can_pay_suppliers,
    manage_users_mode, can_configure_company,
    fiscal_settings_mode, can_manage_subscription
  ) VALUES (
    p_company_id, 'proprietario', 'Proprietário', true,
    true, true, true,
    'all', 100,
    'direct', 'direct',
    true, 'any',
    true, true, true,
    true, true,
    'all', true,
    'direct', true
  )
  ON CONFLICT DO NOTHING;

  -- 2) GERENTE: operação completa, gestão limitada de equipe, fiscal por autorização, sem assinatura
  INSERT INTO public.company_roles (
    company_id, slug, name, is_system,
    can_sell, can_view_costs, can_manage_products,
    discount_mode, max_discount_percent,
    cancel_sale_mode, refund_sale_mode,
    can_open_cash, close_cash_mode,
    can_perform_inventory, can_move_stock, can_manage_suppliers,
    can_view_profits, can_pay_suppliers,
    manage_users_mode, can_configure_company,
    fiscal_settings_mode, can_manage_subscription
  ) VALUES (
    p_company_id, 'gerente', 'Gerente', true,
    true, true, true,
    'all', 100,
    'direct', 'direct',
    true, 'any',
    true, true, true,
    true, true,
    'limited', true,
    'pin', false
  )
  ON CONFLICT DO NOTHING;

  -- 3) CAIXA: vendas, desconto limitado (5%), cancelamento/estorno com autorização, abre e fecha próprio caixa
  INSERT INTO public.company_roles (
    company_id, slug, name, is_system,
    can_sell, can_view_costs, can_manage_products,
    discount_mode, max_discount_percent,
    cancel_sale_mode, refund_sale_mode,
    can_open_cash, close_cash_mode,
    can_perform_inventory, can_move_stock, can_manage_suppliers,
    can_view_profits, can_pay_suppliers,
    manage_users_mode, can_configure_company,
    fiscal_settings_mode, can_manage_subscription
  ) VALUES (
    p_company_id, 'caixa', 'Caixa', true,
    true, false, false,
    'limited', 5,
    'pin', 'pin',
    true, 'own',
    false, false, false,
    false, false,
    'none', false,
    'none', false
  )
  ON CONFLICT DO NOTHING;

  -- 4) ESTOQUISTA: inventário e movimentação de estoque (custos e fornecedores configuráveis = false por padrão)
  INSERT INTO public.company_roles (
    company_id, slug, name, is_system,
    can_sell, can_view_costs, can_manage_products,
    discount_mode, max_discount_percent,
    cancel_sale_mode, refund_sale_mode,
    can_open_cash, close_cash_mode,
    can_perform_inventory, can_move_stock, can_manage_suppliers,
    can_view_profits, can_pay_suppliers,
    manage_users_mode, can_configure_company,
    fiscal_settings_mode, can_manage_subscription
  ) VALUES (
    p_company_id, 'estoquista', 'Estoquista', true,
    false, false, false,
    'none', 0,
    'none', 'none',
    false, 'none',
    true, true, false,
    false, false,
    'none', false,
    'none', false
  )
  ON CONFLICT DO NOTHING;

  -- 5) FINANCEIRO: visualização de custos, DRE e pagamento de fornecedores
  INSERT INTO public.company_roles (
    company_id, slug, name, is_system,
    can_sell, can_view_costs, can_manage_products,
    discount_mode, max_discount_percent,
    cancel_sale_mode, refund_sale_mode,
    can_open_cash, close_cash_mode,
    can_perform_inventory, can_move_stock, can_manage_suppliers,
    can_view_profits, can_pay_suppliers,
    manage_users_mode, can_configure_company,
    fiscal_settings_mode, can_manage_subscription
  ) VALUES (
    p_company_id, 'financeiro', 'Financeiro', true,
    false, true, false,
    'none', 0,
    'none', 'none',
    false, 'none',
    false, false, false,
    true, true,
    'none', false,
    'none', false
  )
  ON CONFLICT DO NOTHING;
END;
$$;

-- Trigger automático para provisionar os 5 cargos ao criar uma empresa
CREATE OR REPLACE FUNCTION public.trg_companies_provision_roles()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.provision_default_company_roles(NEW.id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_companies_provision_roles ON public.companies;
CREATE TRIGGER trg_companies_provision_roles
AFTER INSERT ON public.companies
FOR EACH ROW
EXECUTE FUNCTION public.trg_companies_provision_roles();

-- Backfill seguro para empresas já existentes
DO $$
DECLARE
  c record;
BEGIN
  FOR c IN SELECT id FROM public.companies LOOP
    PERFORM public.provision_default_company_roles(c.id);
  END LOOP;
END $$;

-- 3. Atualiza has_company_permission(p_perm) com as 17 operações da matriz definitiva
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

  -- Proprietário / Admin tem acesso irrestrito à própria empresa
  IF lower(coalesce(v_profile.role, '')) IN ('admin', 'proprietario', 'owner') THEN
    RETURN true;
  END IF;

  -- Busca cargo vinculado por role_id ou fallback por slug do cargo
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

  CASE p_perm
    WHEN 'can_sell' THEN RETURN v_role.can_sell;
    WHEN 'can_view_costs' THEN RETURN v_role.can_view_costs;
    WHEN 'can_manage_products' THEN RETURN v_role.can_manage_products;
    WHEN 'apply_discount' THEN RETURN v_role.discount_mode IN ('limited', 'all');
    WHEN 'cancel_sale' THEN RETURN v_role.cancel_sale_mode IN ('pin', 'direct');
    WHEN 'refund_sale' THEN RETURN v_role.refund_sale_mode IN ('pin', 'direct');
    WHEN 'can_open_cash' THEN RETURN v_role.can_open_cash;
    WHEN 'close_cash' THEN RETURN v_role.close_cash_mode IN ('own', 'any');
    WHEN 'can_perform_inventory' THEN RETURN v_role.can_perform_inventory;
    WHEN 'can_move_stock' THEN RETURN v_role.can_move_stock OR v_role.can_perform_inventory;
    WHEN 'can_manage_suppliers' THEN RETURN v_role.can_manage_suppliers;
    WHEN 'can_view_profits' THEN RETURN v_role.can_view_profits;
    WHEN 'can_pay_suppliers' THEN RETURN v_role.can_pay_suppliers;
    WHEN 'manage_users' THEN RETURN v_role.manage_users_mode IN ('limited', 'all');
    WHEN 'can_configure_company' THEN RETURN v_role.can_configure_company;
    WHEN 'fiscal_settings' THEN RETURN v_role.fiscal_settings_mode IN ('pin', 'direct');
    WHEN 'can_manage_subscription' THEN RETURN v_role.can_manage_subscription;
    ELSE RETURN false;
  END CASE;
END;
$$;

-- 4. Atualiza get_my_permissions() retornando a matriz completa de 17 operações
CREATE OR REPLACE FUNCTION public.get_my_permissions()
RETURNS jsonb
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

  IF NOT FOUND OR lower(coalesce(v_profile.status, '')) <> 'ativo' OR v_profile.company_id IS NULL THEN
    RETURN jsonb_build_object('active', false);
  END IF;

  IF lower(coalesce(v_profile.role, '')) IN ('admin', 'proprietario', 'owner') THEN
    RETURN jsonb_build_object(
      'active', true,
      'role_slug', 'proprietario',
      'can_sell', true,
      'can_view_costs', true,
      'can_manage_products', true,
      'discount_mode', 'all',
      'max_discount_percent', 100,
      'cancel_sale_mode', 'direct',
      'refund_sale_mode', 'direct',
      'can_open_cash', true,
      'close_cash_mode', 'any',
      'can_perform_inventory', true,
      'can_move_stock', true,
      'can_manage_suppliers', true,
      'can_view_profits', true,
      'can_pay_suppliers', true,
      'manage_users_mode', 'all',
      'can_configure_company', true,
      'fiscal_settings_mode', 'direct',
      'can_manage_subscription', true
    );
  END IF;

  IF v_profile.role_id IS NOT NULL THEN
    SELECT * INTO v_role FROM public.company_roles WHERE id = v_profile.role_id AND company_id = v_profile.company_id;
  ELSE
    SELECT * INTO v_role FROM public.company_roles WHERE company_id = v_profile.company_id AND lower(slug) = lower(coalesce(v_profile.role, '')) LIMIT 1;
  END IF;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('active', false);
  END IF;

  RETURN jsonb_build_object(
    'active', true,
    'role_slug', v_role.slug,
    'role_name', v_role.name,
    'can_sell', v_role.can_sell,
    'can_view_costs', v_role.can_view_costs,
    'can_manage_products', v_role.can_manage_products,
    'discount_mode', v_role.discount_mode,
    'max_discount_percent', v_role.max_discount_percent,
    'cancel_sale_mode', v_role.cancel_sale_mode,
    'refund_sale_mode', v_role.refund_sale_mode,
    'can_open_cash', v_role.can_open_cash,
    'close_cash_mode', v_role.close_cash_mode,
    'can_perform_inventory', v_role.can_perform_inventory,
    'can_move_stock', v_role.can_move_stock,
    'can_manage_suppliers', v_role.can_manage_suppliers,
    'can_view_profits', v_role.can_view_profits,
    'can_pay_suppliers', v_role.can_pay_suppliers,
    'manage_users_mode', v_role.manage_users_mode,
    'can_configure_company', v_role.can_configure_company,
    'fiscal_settings_mode', v_role.fiscal_settings_mode,
    'can_manage_subscription', v_role.can_manage_subscription
  );
END;
$$;

-- 5. Bloqueio de escalonamento de privilégio em company_roles e user_profiles
CREATE OR REPLACE FUNCTION public.enforce_role_privilege_boundaries()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor record;
  v_actor_role record;
BEGIN
  IF auth.uid() IS NULL OR public.is_superadmin() THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  SELECT id, company_id, role, role_id INTO v_actor
  FROM public.user_profiles WHERE id = auth.uid();

  IF lower(coalesce(v_actor.role, '')) IN ('admin', 'proprietario', 'owner') THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  SELECT * INTO v_actor_role FROM public.company_roles
  WHERE (id = v_actor.role_id OR lower(slug) = lower(coalesce(v_actor.role, '')))
    AND company_id = v_actor.company_id
  LIMIT 1;

  IF NOT FOUND OR v_actor_role.manage_users_mode = 'none' THEN
    RAISE EXCEPTION 'Acesso negado: você não possui permissão para gerenciar cargos.';
  END IF;

  IF v_actor_role.manage_users_mode = 'limited' THEN
    IF TG_OP IN ('INSERT', 'UPDATE') THEN
      IF lower(coalesce(NEW.slug, '')) IN ('proprietario', 'owner', 'admin', 'gerente', 'manager')
         OR NEW.can_manage_subscription = true
         OR NEW.manage_users_mode = 'all' THEN
        RAISE EXCEPTION 'Escalonamento bloqueado: gestão limitada não permite criar ou editar cargos administrativos.';
      END IF;
    END IF;
    IF TG_OP IN ('UPDATE', 'DELETE') AND OLD.is_system = true THEN
      RAISE EXCEPTION 'Escalonamento bloqueado: cargos padrão do sistema não podem ser alterados por gestão limitada.';
    END IF;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_role_privilege_boundaries ON public.company_roles;
CREATE TRIGGER trg_enforce_role_privilege_boundaries
BEFORE INSERT OR UPDATE OR DELETE ON public.company_roles
FOR EACH ROW
EXECUTE FUNCTION public.enforce_role_privilege_boundaries();

-- 6. Reforço nas políticas RLS granulares para Suppliers, Supplier Payables, Estornos e Dados Fiscais
DROP POLICY IF EXISTS "suppliers_select" ON public.suppliers;
DROP POLICY IF EXISTS "suppliers_insert" ON public.suppliers;
DROP POLICY IF EXISTS "suppliers_update" ON public.suppliers;

CREATE POLICY "suppliers_select" ON public.suppliers FOR SELECT TO authenticated
USING (company_id = public.current_company_id() AND (public.has_company_permission('can_manage_suppliers') OR public.has_company_permission('can_pay_suppliers') OR public.has_company_permission('can_move_stock')));

CREATE POLICY "suppliers_insert" ON public.suppliers FOR INSERT TO authenticated
WITH CHECK (company_id = public.current_company_id() AND public.has_company_permission('can_manage_suppliers'));

CREATE POLICY "suppliers_update" ON public.suppliers FOR UPDATE TO authenticated
USING (company_id = public.current_company_id() AND public.has_company_permission('can_manage_suppliers'))
WITH CHECK (company_id = public.current_company_id() AND public.has_company_permission('can_manage_suppliers'));

DROP POLICY IF EXISTS "supplier_payables_select" ON public.supplier_payables;
DROP POLICY IF EXISTS "supplier_payables_insert" ON public.supplier_payables;
DROP POLICY IF EXISTS "supplier_payables_update" ON public.supplier_payables;

CREATE POLICY "supplier_payables_select" ON public.supplier_payables FOR SELECT TO authenticated
USING (company_id = public.current_company_id() AND (public.has_company_permission('can_pay_suppliers') OR public.has_company_permission('can_view_profits')));

CREATE POLICY "supplier_payables_insert" ON public.supplier_payables FOR INSERT TO authenticated
WITH CHECK (company_id = public.current_company_id() AND (public.has_company_permission('can_pay_suppliers') OR public.has_company_permission('can_view_profits')));

CREATE POLICY "supplier_payables_update" ON public.supplier_payables FOR UPDATE TO authenticated
USING (company_id = public.current_company_id() AND public.has_company_permission('can_pay_suppliers'))
WITH CHECK (company_id = public.current_company_id() AND public.has_company_permission('can_pay_suppliers'));

DROP POLICY IF EXISTS "sale_refunds_insert" ON public.sale_refunds;
CREATE POLICY "sale_refunds_insert" ON public.sale_refunds FOR INSERT TO authenticated
WITH CHECK (company_id = public.current_company_id() AND public.has_company_permission('refund_sale'));

DROP POLICY IF EXISTS "fiscal_settings_insert" ON public.fiscal_settings;
DROP POLICY IF EXISTS "fiscal_settings_update" ON public.fiscal_settings;

CREATE POLICY "fiscal_settings_insert" ON public.fiscal_settings FOR INSERT TO authenticated
WITH CHECK (company_id = public.current_company_id() AND public.has_company_permission('fiscal_settings'));

CREATE POLICY "fiscal_settings_update" ON public.fiscal_settings FOR UPDATE TO authenticated
USING (company_id = public.current_company_id() AND public.has_company_permission('fiscal_settings'))
WITH CHECK (company_id = public.current_company_id() AND public.has_company_permission('fiscal_settings'));
