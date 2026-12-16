-- Auditoria de vazamentos do Essencial (16/12/2026, prints do Miguel).
--
-- Os cards continuam sendo a fonte da verdade (202612150010), mas
-- subfunções dentro de telas do Essencial estavam abertas no backend:
--   1. Fiado (Business+): pagamento parcial/saldo pendente no PDV
--      criava conta a receber no Essencial (checkout sem gate de CRM),
--      assim como métodos fiado/vale-presente/crédito do cliente,
--      lançamento de fiado no ledger e título sale_remaining.
--   2. Cargos personalizados (Pro+): convite/troca para cargo
--      personalizado era aceito no Essencial (criar/editar já era
--      bloqueado pela 202612150011).
--   3. E-commerce (Enterprise): preço online/sincronização no produto
--      eram graváveis em qualquer plano; estoque ideal/reposição,
--      variações e múltiplos códigos (estoque avançado, Pro+) idem.
--   4. Taxa de entrega/serviço (módulo do segmento, Business+)
--      entrava em venda de qualquer plano.
--   5. Tabelas de módulos fora do plano aceitavam INSERT direto
--      (fornecedores, vale-presente, cupons, contas bancárias etc.).
--
-- Personalização de comprovantes (Pro+) ganha concessão individual
-- documentada por empresa (company_feature_concessions): o Bar do
-- Naldo combinou a função no plano atual (Essencial) e ela NÃO é
-- liberada para todo Essencial. Só a administração Nexa concede
-- (RLS), com motivo registrado; a empresa não se concede. Nenhuma
-- outra função pode ser concedida por esta tabela.
--
-- Reconciliação preservada: venda offline já realizada
-- (synced_from_offline), baixa de fiado (fiado_payment), redução de
-- saldo a receber e estorno continuam permitidos após downgrade;
-- só operação NOVA fora do plano é recusada. Superadmin Nexa segue
-- com acesso total (assert_plan_subfeature/company_feature_enabled).

-- =====================================================================
-- 1. Concessão individual documentada por empresa.
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.company_feature_concessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  feature text NOT NULL CHECK (feature = 'personalizacao_comprovantes'),
  reason text NOT NULL CHECK (length(trim(reason)) >= 10),
  granted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  revoked_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS company_feature_concessions_active_idx
  ON public.company_feature_concessions (company_id, feature)
  WHERE revoked_at IS NULL;

ALTER TABLE public.company_feature_concessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS company_feature_concessions_select
  ON public.company_feature_concessions;
CREATE POLICY company_feature_concessions_select
  ON public.company_feature_concessions
  FOR SELECT TO authenticated
  USING (
    public.is_nexa_admin()
    OR company_id = public.current_company_id()
  );

-- Conceder/revogar é ato da administração Nexa (superadmin), nunca da
-- própria empresa: sem policy de escrita para authenticated comum.
DROP POLICY IF EXISTS company_feature_concessions_write
  ON public.company_feature_concessions;
CREATE POLICY company_feature_concessions_write
  ON public.company_feature_concessions
  FOR ALL TO authenticated
  USING (public.is_nexa_admin())
  WITH CHECK (public.is_nexa_admin());

REVOKE ALL ON public.company_feature_concessions FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.company_feature_concessions TO authenticated;
GRANT ALL ON public.company_feature_concessions TO service_role;

COMMENT ON TABLE public.company_feature_concessions IS
  'Concessão individual documentada de subfunção fora do plano (hoje só personalizacao_comprovantes, ex.: Bar do Naldo no Essencial). Só administração Nexa concede/revoga, com motivo; vale em company_feature_enabled_mode e no front (usePermissions).';

-- =====================================================================
-- 2. Política única: concessão ativa libera a subfunção fora do plano
--    (licença suspensa continua bloqueando operação nova).
-- =====================================================================
CREATE OR REPLACE FUNCTION public.company_feature_enabled_mode(
  p_company_id uuid,
  p_feature text,
  p_mode text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id text := public.normalize_module_id(p_feature);
  v_channel text;
  v_enabled jsonb;
  v_offline_authorized boolean;
  v_state jsonb;
  v_plan_modules text[];
  v_enabled_norm text[];
BEGIN
  SELECT release_channel, enabled_modules, offline_authorized
    INTO v_channel, v_enabled, v_offline_authorized
    FROM public.companies
   WHERE id = p_company_id;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF public.is_nexa_superadmin_actor() THEN
    RETURN v_id IN (
      'pdv', 'estoque', 'caixa', 'compras', 'financeiro', 'relatorios',
      'crm', 'operacoes', 'nexa_connect', 'nexacommerce', 'nexa_payments',
      'nexa_admin', 'integracao_experimental', 'offline',
      'nexa_fiscal', 'nexa_desktop', 'team', 'settings',
      'estoque_avancado', 'pagamentos_divididos',
      'permissoes_avancadas', 'personalizacao_comprovantes'
    );
  END IF;

  IF v_id = 'nexa_fiscal' THEN
    RETURN false;
  END IF;

  v_state := public.get_company_license_state(p_company_id);
  IF p_mode <> 'read'
     AND NOT coalesce((v_state ->> 'can_write_operations')::boolean, false) THEN
    RETURN false;
  END IF;

  SELECT coalesce(array_agg(public.normalize_module_id(m)), '{}')
    INTO v_plan_modules
    FROM jsonb_array_elements_text(coalesce(v_state -> 'allowed_modules', '[]'::jsonb)) AS m;

  SELECT coalesce(array_agg(public.normalize_module_id(m)), '{}')
    INTO v_enabled_norm
    FROM jsonb_array_elements_text(coalesce(v_enabled, '[]'::jsonb)) AS m;

  -- Disponíveis (núcleo, equipe/configurações e subfunções do Pro):
  -- o plano contratado é a concessão. Exceção documentada:
  -- personalizacao_comprovantes com concessão individual ativa da
  -- empresa (company_feature_concessions) vale fora do plano.
  IF v_id IN (
    'pdv', 'estoque', 'caixa', 'compras', 'financeiro', 'relatorios',
    'team', 'settings', 'estoque_avancado', 'pagamentos_divididos',
    'permissoes_avancadas', 'personalizacao_comprovantes'
  ) THEN
    IF v_id = ANY (v_plan_modules) THEN
      RETURN true;
    END IF;
    RETURN v_id = 'personalizacao_comprovantes'
      AND EXISTS (
        SELECT 1 FROM public.company_feature_concessions c
         WHERE c.company_id = p_company_id
           AND c.feature = 'personalizacao_comprovantes'
           AND c.revoked_at IS NULL
      );
  END IF;

  -- Piloto: offline exige Enterprise + pilot + flag + autorização
  -- explícita; integração experimental é concessão individual pilot.
  IF v_id IN ('integracao_experimental', 'offline') THEN
    IF v_channel <> 'pilot' OR NOT (v_id = ANY (v_enabled_norm)) THEN
      RETURN false;
    END IF;
    IF v_id = 'offline' THEN
      RETURN coalesce(v_offline_authorized, false)
        AND v_id = ANY (v_plan_modules);
    END IF;
    RETURN true;
  END IF;

  -- Parciais: crm/operacoes/nexa_connect/nexacommerce exigem o plano
  -- do card E a concessão registrada (provisionada do plano;
  -- segment_ops vem do segmento). Concessão preservada fora do plano
  -- não ativa. nexa_payments/nexa_admin: concessão individual.
  IF v_id IN ('crm', 'operacoes', 'nexa_connect', 'nexacommerce', 'nexa_payments', 'nexa_admin') THEN
    IF v_id IN ('crm', 'operacoes', 'nexa_connect', 'nexacommerce')
       AND NOT (v_id = ANY (v_plan_modules)) THEN
      RETURN false;
    END IF;
    RETURN v_id = ANY (v_enabled_norm);
  END IF;

  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION public.company_feature_enabled_mode(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.company_feature_enabled_mode(uuid, text, text)
  TO authenticated, service_role;

-- =====================================================================
-- 3. Empresa não se concede subfunção do Pro via enabled_modules:
--    quem provisiona é o plano (sync/provisioning) ou a Nexa.
-- =====================================================================
CREATE OR REPLACE FUNCTION public.protect_company_commercial_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_added text;
BEGIN
  IF public.is_nexa_commercial_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.release_channel := 'stable';
    NEW.offline_authorized := false;
    NEW.enabled_modules := coalesce((
      SELECT jsonb_agg(m)
        FROM jsonb_array_elements_text(coalesce(NEW.enabled_modules, '[]'::jsonb)) AS m
       WHERE public.normalize_module_id(m) IN
             ('pdv', 'estoque', 'caixa', 'compras', 'financeiro', 'relatorios',
              'crm', 'operacoes', 'settings', 'team')
    ), '[]'::jsonb);
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.release_channel IS DISTINCT FROM OLD.release_channel
     OR NEW.offline_authorized IS DISTINCT FROM OLD.offline_authorized
     OR NEW.offline_enabled IS DISTINCT FROM OLD.offline_enabled
     OR NEW.offline_max_hours IS DISTINCT FROM OLD.offline_max_hours
     OR NEW.offline_max_sales IS DISTINCT FROM OLD.offline_max_sales THEN
    RAISE EXCEPTION 'BLOQUEIO (pré-piloto 4.1): canal de lançamento, autorização offline e limites offline são controlados pela administração Nexa e não podem ser alterados pela empresa.'
      USING ERRCODE = '42501';
  END IF;

  IF coalesce(current_setting('nexa.provisioning', true), 'false') = 'true' THEN
    RETURN NEW;
  END IF;

  IF NEW.enabled_modules IS DISTINCT FROM OLD.enabled_modules THEN
    FOR v_added IN
      SELECT public.normalize_module_id(m)
        FROM jsonb_array_elements_text(coalesce(NEW.enabled_modules, '[]'::jsonb)) AS m
       WHERE public.normalize_module_id(m) NOT IN (
         SELECT public.normalize_module_id(o)
           FROM jsonb_array_elements_text(coalesce(OLD.enabled_modules, '[]'::jsonb)) AS o
       )
    LOOP
      IF v_added NOT IN ('pdv', 'estoque', 'caixa', 'compras', 'financeiro',
                         'relatorios', 'crm', 'operacoes', 'settings', 'team') THEN
        RAISE EXCEPTION 'BLOQUEIO (pré-piloto 4.1): o módulo "%" exige autorização individual da administração Nexa; a empresa não pode habilitá-lo sozinha.', v_added
          USING ERRCODE = '42501';
      END IF;
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;

-- =====================================================================
-- 4. Fiado/conta a receber e taxas do segmento no checkout (backend).
--    Venda normal à vista/cartão/Pix manual do Essencial não muda.
-- =====================================================================
CREATE OR REPLACE FUNCTION public.enforce_sale_plan_features()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Reconciliação de venda offline já realizada é preservada.
  IF coalesce(NEW.synced_from_offline, false) THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- Saldo pendente vira conta a receber = fiado (CRM/financeiro,
    -- Business+). Cliente vinculado (customer_id) é CRM.
    IF coalesce(NEW.remaining_amount, 0) > 0.009 OR NEW.customer_id IS NOT NULL THEN
      PERFORM public.assert_plan_subfeature(NEW.company_id, 'crm');
    END IF;
    -- Taxa de entrega/serviço é operação do segmento (Business+).
    IF coalesce(NEW.delivery_fee, 0) > 0.009
       OR coalesce(NEW.service_fee, 0) > 0.009 THEN
      PERFORM public.assert_plan_subfeature(NEW.company_id, 'operacoes');
    END IF;
  ELSE
    -- Só aumento novo de saldo/cliente/taxa é operação nova; reduzir
    -- saldo (baixa/estorno) após downgrade continua permitido.
    IF coalesce(NEW.remaining_amount, 0) > coalesce(OLD.remaining_amount, 0) + 0.009
       OR (NEW.customer_id IS NOT NULL AND NEW.customer_id IS DISTINCT FROM OLD.customer_id) THEN
      PERFORM public.assert_plan_subfeature(NEW.company_id, 'crm');
    END IF;
    IF coalesce(NEW.delivery_fee, 0) > coalesce(OLD.delivery_fee, 0) + 0.009
       OR coalesce(NEW.service_fee, 0) > coalesce(OLD.service_fee, 0) + 0.009 THEN
      PERFORM public.assert_plan_subfeature(NEW.company_id, 'operacoes');
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sale_plan_features ON public.sales;
CREATE TRIGGER trg_sale_plan_features
  BEFORE INSERT OR UPDATE ON public.sales
  FOR EACH ROW EXECUTE FUNCTION public.enforce_sale_plan_features();

CREATE OR REPLACE FUNCTION public.enforce_sale_payment_plan_features()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_synced boolean;
  v_method text := lower(trim(coalesce(NEW.method, NEW.payment_method, '')));
BEGIN
  IF v_method NOT IN ('fiado', 'vale_presente', 'credito_cliente') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE'
     AND v_method = lower(trim(coalesce(OLD.method, OLD.payment_method, ''))) THEN
    RETURN NEW;
  END IF;
  SELECT coalesce(s.synced_from_offline, false) INTO v_synced
    FROM public.sales s WHERE s.id = NEW.sale_id;
  IF coalesce(v_synced, false) THEN
    RETURN NEW;
  END IF;
  -- Fiado, vale-presente e crédito do cliente são CRM/fidelidade
  -- (Business+), mesmo via API direta.
  PERFORM public.assert_plan_subfeature(NEW.company_id, 'crm');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sale_payment_plan_features ON public.sale_payments;
CREATE TRIGGER trg_sale_payment_plan_features
  BEFORE INSERT OR UPDATE ON public.sale_payments
  FOR EACH ROW EXECUTE FUNCTION public.enforce_sale_payment_plan_features();

CREATE OR REPLACE FUNCTION public.enforce_financial_entry_plan_features()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.source IS NOT DISTINCT FROM OLD.source THEN
    RETURN NEW;
  END IF;
  -- Título de saldo de venda/fiado é conta a receber (Business+);
  -- lançamento manual é financeiro (Business+). Estorno
  -- (sale_refund) e demais fontes do motor não são barrados aqui.
  IF NEW.source IN ('sale_remaining', 'customer_fiado') THEN
    PERFORM public.assert_plan_subfeature(NEW.company_id, 'crm');
  ELSIF NEW.source IS NULL OR NEW.source = 'manual' THEN
    PERFORM public.assert_plan_subfeature(NEW.company_id, 'financeiro');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_financial_entry_plan_features ON public.financial_entries;
CREATE TRIGGER trg_financial_entry_plan_features
  BEFORE INSERT OR UPDATE ON public.financial_entries
  FOR EACH ROW EXECUTE FUNCTION public.enforce_financial_entry_plan_features();

-- Ledger do cliente: lançar fiado/ganhar pontos/cashback é CRM
-- (Business+); baixar fiado/resgatar (reconciliação) é preservado.
CREATE OR REPLACE FUNCTION public.enforce_customer_ledger_plan()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.kind IN ('fiado_debit', 'points_earn', 'cashback_earn') THEN
    PERFORM public.assert_plan_subfeature(NEW.company_id, 'crm');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_customer_ledger_plan ON public.customer_ledger;
CREATE TRIGGER trg_customer_ledger_plan
  BEFORE INSERT ON public.customer_ledger
  FOR EACH ROW EXECUTE FUNCTION public.enforce_customer_ledger_plan();

-- Saldos de CRM no cadastro do cliente só sobem com o módulo;
-- reduzir (baixa) continua permitido após downgrade.
CREATE OR REPLACE FUNCTION public.enforce_customer_crm_balances_plan()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF coalesce(NEW.fiado_balance, 0) > coalesce(OLD.fiado_balance, 0) + 0.009
     OR coalesce(NEW.credit_limit, 0) > coalesce(OLD.credit_limit, 0) + 0.009
     OR coalesce(NEW.points_balance, 0) > coalesce(OLD.points_balance, 0)
     OR coalesce(NEW.cashback_balance, 0) > coalesce(OLD.cashback_balance, 0) + 0.009 THEN
    PERFORM public.assert_plan_subfeature(NEW.company_id, 'crm');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_customer_crm_balances_plan ON public.customers;
CREATE TRIGGER trg_customer_crm_balances_plan
  BEFORE UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.enforce_customer_crm_balances_plan();

-- =====================================================================
-- 5. Cargo personalizado não é atribuível fora do Pro+ (convite e
--    troca de cargo). Cargos padrão seguem na equipe básica.
-- =====================================================================
CREATE OR REPLACE FUNCTION public.enforce_custom_role_assignment_plan()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_system boolean;
  v_company uuid;
BEGIN
  IF NEW.role_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.role_id IS NOT DISTINCT FROM OLD.role_id THEN
    RETURN NEW;
  END IF;
  SELECT r.is_system, r.company_id INTO v_is_system, v_company
    FROM public.company_roles r WHERE r.id = NEW.role_id;
  IF FOUND AND coalesce(v_is_system, false) = false THEN
    PERFORM public.assert_plan_subfeature(
      coalesce(NEW.company_id, v_company), 'permissoes_avancadas');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_custom_role_invite_plan ON public.company_invites;
CREATE TRIGGER trg_custom_role_invite_plan
  BEFORE INSERT OR UPDATE ON public.company_invites
  FOR EACH ROW EXECUTE FUNCTION public.enforce_custom_role_assignment_plan();

DROP TRIGGER IF EXISTS trg_custom_role_member_plan ON public.user_profiles;
CREATE TRIGGER trg_custom_role_member_plan
  BEFORE UPDATE OF role_id ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_custom_role_assignment_plan();

-- =====================================================================
-- 6. Produto: e-commerce (Enterprise) e estoque avançado (Pro+).
--    sync_online nasce true por default histórico: sem e-commerce o
--    produto novo nasce fora do canal (false), sem barrar o cadastro
--    básico; preço online explícito fora do plano é recusado.
-- =====================================================================
CREATE OR REPLACE FUNCTION public.enforce_product_plan_features()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.online_price IS NOT NULL THEN
      PERFORM public.assert_plan_subfeature(NEW.company_id, 'nexacommerce');
    ELSIF coalesce(NEW.sync_online, false)
          AND NOT public.company_feature_enabled(NEW.company_id, 'nexacommerce') THEN
      NEW.sync_online := false;
    END IF;
    IF coalesce(NEW.ideal_stock, 0) > 0 THEN
      PERFORM public.assert_plan_subfeature(NEW.company_id, 'estoque_avancado');
    END IF;
  ELSE
    IF (NEW.online_price IS NOT NULL
        AND NEW.online_price IS DISTINCT FROM OLD.online_price)
       OR (coalesce(NEW.sync_online, false)
           AND NOT coalesce(OLD.sync_online, false)) THEN
      PERFORM public.assert_plan_subfeature(NEW.company_id, 'nexacommerce');
    END IF;
    IF NEW.ideal_stock IS DISTINCT FROM OLD.ideal_stock THEN
      PERFORM public.assert_plan_subfeature(NEW.company_id, 'estoque_avancado');
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_product_plan_features ON public.products;
CREATE TRIGGER trg_product_plan_features
  BEFORE INSERT OR UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.enforce_product_plan_features();

DROP TRIGGER IF EXISTS trg_feature_gate_product_variants ON public.product_variants;
CREATE TRIGGER trg_feature_gate_product_variants
  BEFORE INSERT ON public.product_variants
  FOR EACH ROW EXECUTE FUNCTION public.enforce_company_feature_on_insert('estoque_avancado');

DROP TRIGGER IF EXISTS trg_feature_gate_product_barcodes ON public.product_barcodes;
CREATE TRIGGER trg_feature_gate_product_barcodes
  BEFORE INSERT ON public.product_barcodes
  FOR EACH ROW EXECUTE FUNCTION public.enforce_company_feature_on_insert('estoque_avancado');

-- =====================================================================
-- 7. INSERT direto em tabelas de módulo fora do plano.
-- =====================================================================
DROP TRIGGER IF EXISTS trg_feature_gate_suppliers ON public.suppliers;
CREATE TRIGGER trg_feature_gate_suppliers
  BEFORE INSERT ON public.suppliers
  FOR EACH ROW EXECUTE FUNCTION public.enforce_company_feature_on_insert('compras');

DROP TRIGGER IF EXISTS trg_feature_gate_supplier_payables ON public.supplier_payables;
CREATE TRIGGER trg_feature_gate_supplier_payables
  BEFORE INSERT ON public.supplier_payables
  FOR EACH ROW EXECUTE FUNCTION public.enforce_company_feature_on_insert('compras');

DROP TRIGGER IF EXISTS trg_feature_gate_gift_cards ON public.gift_cards;
CREATE TRIGGER trg_feature_gate_gift_cards
  BEFORE INSERT ON public.gift_cards
  FOR EACH ROW EXECUTE FUNCTION public.enforce_company_feature_on_insert('crm');

DROP TRIGGER IF EXISTS trg_feature_gate_discount_coupons ON public.discount_coupons;
CREATE TRIGGER trg_feature_gate_discount_coupons
  BEFORE INSERT ON public.discount_coupons
  FOR EACH ROW EXECUTE FUNCTION public.enforce_company_feature_on_insert('crm');

DROP TRIGGER IF EXISTS trg_feature_gate_customer_credits ON public.customer_credits;
CREATE TRIGGER trg_feature_gate_customer_credits
  BEFORE INSERT ON public.customer_credits
  FOR EACH ROW EXECUTE FUNCTION public.enforce_company_feature_on_insert('crm');

DROP TRIGGER IF EXISTS trg_feature_gate_bank_accounts ON public.bank_accounts;
CREATE TRIGGER trg_feature_gate_bank_accounts
  BEFORE INSERT ON public.bank_accounts
  FOR EACH ROW EXECUTE FUNCTION public.enforce_company_feature_on_insert('financeiro');

DROP TRIGGER IF EXISTS trg_feature_gate_cost_centers ON public.cost_centers;
CREATE TRIGGER trg_feature_gate_cost_centers
  BEFORE INSERT ON public.cost_centers
  FOR EACH ROW EXECUTE FUNCTION public.enforce_company_feature_on_insert('financeiro');

DROP TRIGGER IF EXISTS trg_feature_gate_account_transfers ON public.account_transfers;
CREATE TRIGGER trg_feature_gate_account_transfers
  BEFORE INSERT ON public.account_transfers
  FOR EACH ROW EXECUTE FUNCTION public.enforce_company_feature_on_insert('financeiro');
