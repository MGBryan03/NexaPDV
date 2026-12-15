-- Correção acesso por cargo/plano (15/12/2026) — substitui a versão
-- anterior desta migration (nunca aplicada: dev estava 58/58 até
-- 202612150006, sem 007), que provisionava enabled_modules por lista
-- hardcoded divergente de saas_plans (essencial sem
-- finance/customers/purchases; pro sem integrations/api), só fazia
-- union (downgrade nunca removia) e não provisionava empresa sem
-- assinatura.
--
-- Fonte única: saas_plans.allowed_modules. enabled_modules da empresa =
-- módulos do plano vigente (sem fiscal/offline: concessão automática
-- nunca inclui fiscal — bloqueado para todos até provedor homologado —
-- nem offline, que é piloto autorizado) + concessões individuais fora
-- do plano (segment_ops/operacoes do segmento, nexacommerce,
-- nexa_payments, offline já concedido), que a sincronização preserva.
-- Troca de plano: upgrade adiciona os módulos novos; downgrade remove
-- os módulos do plano anterior que não estão no novo (concessões
-- individuais fora de qualquer plano são preservadas). Empresa nova,
-- com ou sem assinatura, nasce provisionada (plano da assinatura ou
-- essencial padrão, como get_company_license_state já assumia).
-- Provisionamento é operação do sistema: roda com o GUC transacional
-- nexa.provisioning, que os triggers de proteção reconhecem; o
-- proprietário continua sem poder se auto-conceder módulo
-- parcial/experimental (protect_company_commercial_fields intacto
-- para qualquer outra escrita).
--
-- Cargos: empresa nova nascia com vocabulário legado porque o trigger
-- trg_after_company_insert_roles (criado fora das migrations, chamando
-- seed_default_company_roles de 202612040010) disparava antes de
-- trg_companies_provision_roles e o provisionamento canônico caía no
-- ON CONFLICT DO NOTHING. Agora seed_default_company_roles delega para
-- a matriz canônica, o trigger legado é removido e os cargos de
-- sistema quebrados (vocabulário legado ou refund 'none' herdado) são
-- normalizados para a matriz definitiva — customizações já no
-- vocabulário canônico não são tocadas.
--
-- Também removido trg_protect_company_plan (fora das migrations):
-- revertia silenciosamente business_segment/enabled_modules de
-- qualquer UPDATE de não-superadmin, bloqueando onboarding de segmento
-- e o próprio provisionamento. A proteção vigente é
-- protect_company_commercial_fields (202612150003) +
-- enforce_company_plan_modules, agora cientes do provisionamento e
-- das concessões de segmento.

-- =====================================================================
-- 1. Módulos provisionáveis de um plano (fonte única: saas_plans).
-- =====================================================================
CREATE OR REPLACE FUNCTION public.default_enabled_modules_for_plan(_plan_code text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_allowed jsonb;
BEGIN
  SELECT allowed_modules INTO v_allowed
    FROM public.saas_plans
   WHERE lower(code) = lower(trim(coalesce(_plan_code, 'essencial')))
   LIMIT 1;

  IF v_allowed IS NULL THEN
    -- Plano desconhecido/sem assinatura: essencial padrão (mesma
    -- premissa de get_company_license_state).
    SELECT allowed_modules INTO v_allowed
      FROM public.saas_plans
     WHERE lower(code) = 'essencial'
     LIMIT 1;
  END IF;

  IF v_allowed IS NULL OR jsonb_typeof(v_allowed) <> 'array' THEN
    v_allowed := '["pdv","products","purchases","sales","customers","cash","finance","reports","settings","team"]'::jsonb;
  END IF;

  -- Fiscal e offline nunca são concessão automática de plano.
  RETURN coalesce((
    SELECT jsonb_agg(m ORDER BY m)
      FROM jsonb_array_elements_text(v_allowed) AS m
     WHERE public.normalize_module_id(m) NOT IN ('nexa_fiscal', 'offline')
  ), '[]'::jsonb);
END;
$$;

COMMENT ON FUNCTION public.default_enabled_modules_for_plan(text) IS
  'Módulos provisionáveis do plano a partir de saas_plans.allowed_modules (fonte única), sem fiscal/offline. Plano desconhecido cai no essencial.';

REVOKE ALL ON FUNCTION public.default_enabled_modules_for_plan(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.default_enabled_modules_for_plan(text) TO authenticated, service_role;

-- =====================================================================
-- 2. Sincroniza enabled_modules de uma empresa com o plano vigente.
--    _old_plan_code NULL (empresa nova/assinatura nova/backfill sem
--    plano anterior conhecido): só adiciona os módulos do plano e
--    preserva o restante. Com plano anterior (troca): remove os
--    módulos que eram do plano anterior e não são do novo.
--    Concessões individuais fora dos planos (segment_ops, nexacommerce,
--    nexa_payments, offline concedido) são sempre preservadas; fiscal
--    é removido (bloqueado para todos, não é concessão válida).
-- =====================================================================
CREATE OR REPLACE FUNCTION public.sync_company_plan_modules(
  _company_id uuid,
  _new_plan_code text,
  _old_plan_code text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_new_modules jsonb := public.default_enabled_modules_for_plan(_new_plan_code);
  v_old_modules jsonb := CASE
    WHEN _old_plan_code IS NULL THEN '[]'::jsonb
    ELSE public.default_enabled_modules_for_plan(_old_plan_code)
  END;
BEGIN
  IF _company_id IS NULL THEN
    RETURN;
  END IF;

  PERFORM set_config('nexa.provisioning', 'true', true);
  UPDATE public.companies c
     SET enabled_modules = coalesce((
           SELECT jsonb_agg(DISTINCT m ORDER BY m)
             FROM (
               -- atuais, menos fiscal e menos módulos só do plano anterior
               SELECT lower(trim(e)) AS m
                 FROM jsonb_array_elements_text(
                        CASE WHEN jsonb_typeof(c.enabled_modules) = 'array'
                             THEN c.enabled_modules ELSE '[]'::jsonb END) AS e
                WHERE public.normalize_module_id(e) <> 'nexa_fiscal'
                  AND NOT (
                    lower(trim(e)) IN (SELECT lower(trim(o)) FROM jsonb_array_elements_text(v_old_modules) AS o)
                    AND lower(trim(e)) NOT IN (SELECT lower(trim(n)) FROM jsonb_array_elements_text(v_new_modules) AS n)
                  )
               UNION
               SELECT lower(trim(n)) FROM jsonb_array_elements_text(v_new_modules) AS n
             ) sub
         ), '[]'::jsonb)
   WHERE c.id = _company_id;
  PERFORM set_config('nexa.provisioning', 'false', true);
END;
$$;

COMMENT ON FUNCTION public.sync_company_plan_modules(uuid, text, text) IS
  'Provisionamento do sistema: enabled_modules = módulos do plano (saas_plans) + concessões individuais preservadas; downgrade remove módulos só do plano anterior; fiscal nunca concedido.';

REVOKE ALL ON FUNCTION public.sync_company_plan_modules(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_company_plan_modules(uuid, text, text) TO service_role;

-- Empresa nova nasce provisionada pelo plano da assinatura (se já
-- existir) ou pelo essencial padrão.
CREATE OR REPLACE FUNCTION public.trg_fn_provision_company_modules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan text;
BEGIN
  SELECT plan_code INTO v_plan
    FROM public.saas_subscriptions
   WHERE company_id = NEW.id
   LIMIT 1;
  PERFORM public.sync_company_plan_modules(NEW.id, coalesce(v_plan, 'essencial'), NULL);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_companies_provision_modules ON public.companies;
CREATE TRIGGER trg_companies_provision_modules
  AFTER INSERT ON public.companies
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_fn_provision_company_modules();

-- Assinatura criada/trocada sincroniza (upgrade adiciona, downgrade
-- remove módulos só do plano anterior).
CREATE OR REPLACE FUNCTION public.trg_fn_sync_subscription_plan_modules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.sync_company_plan_modules(NEW.company_id, NEW.plan_code, NULL);
  ELSIF NEW.plan_code IS DISTINCT FROM OLD.plan_code THEN
    PERFORM public.sync_company_plan_modules(NEW.company_id, NEW.plan_code, OLD.plan_code);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_subscription_plan_modules ON public.saas_subscriptions;
CREATE TRIGGER trg_sync_subscription_plan_modules
  AFTER INSERT OR UPDATE OF plan_code ON public.saas_subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_fn_sync_subscription_plan_modules();

-- =====================================================================
-- 3. Proteção comercial ciente do provisionamento do sistema.
--    Mesma regra de 202612150003; só o GUC nexa.provisioning (ligado
--    exclusivamente por sync_company_plan_modules, SECURITY DEFINER)
--    dispensa a checagem de módulos adicionados.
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

-- enforce_company_plan_modules: valida só módulos ADICIONADOS (antes
-- validava a lista inteira e barrava qualquer UPDATE que mantivesse
-- concessão legítima fora do plano, ex. segment_ops/nexacommerce) e
-- reconhece operacoes como concessão de segmento, não de plano.
CREATE OR REPLACE FUNCTION public.enforce_company_plan_modules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_state jsonb;
  v_allowed jsonb;
  v_mod text;
BEGIN
  IF public.is_nexa_commercial_admin()
     OR coalesce(current_setting('nexa.provisioning', true), 'false') = 'true' THEN
    RETURN NEW;
  END IF;

  IF NEW.enabled_modules IS DISTINCT FROM OLD.enabled_modules THEN
    v_state := public.get_company_license_state(NEW.id);
    v_allowed := coalesce(v_state -> 'allowed_modules', '[]'::jsonb);

    FOR v_mod IN
      SELECT lower(trim(m))
        FROM jsonb_array_elements_text(coalesce(NEW.enabled_modules, '[]'::jsonb)) AS m
       WHERE lower(trim(m)) NOT IN (
         SELECT lower(trim(o))
           FROM jsonb_array_elements_text(coalesce(OLD.enabled_modules, '[]'::jsonb)) AS o
       )
    LOOP
      IF public.normalize_module_id(v_mod) = 'operacoes' THEN
        CONTINUE; -- concessão do segmento (onboarding), fora do plano
      END IF;
      IF v_mod = 'fiscal' AND NOT coalesce((v_state ->> 'fiscal_included')::boolean, false) THEN
        RAISE EXCEPTION 'O módulo Fiscal não está incluído no plano contratado (%).', v_state ->> 'plan_name';
      END IF;
      IF v_mod IN ('integrations', 'api', 'omnichannel') AND NOT coalesce((v_state ->> 'integrations_included')::boolean, false) THEN
        RAISE EXCEPTION 'O módulo de Integrações/API não está incluído no plano contratado (%).', v_state ->> 'plan_name';
      END IF;
      IF NOT (v_allowed @> to_jsonb(ARRAY[v_mod])) THEN
        RAISE EXCEPTION 'O módulo "%" não faz parte do plano contratado (%).', v_mod, v_state ->> 'plan_name';
      END IF;
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;

-- Trigger fora das migrations que revertia silenciosamente segmento e
-- módulos de não-superadmin (bloqueava onboarding e provisionamento).
DROP TRIGGER IF EXISTS trg_protect_company_plan ON public.companies;
DROP FUNCTION IF EXISTS public.protect_company_plan_fields();

-- =====================================================================
-- 4. Política única: operacoes é concessão do segmento
--    (segment_ops em enabled_modules), não consta de allowed_modules
--    em nenhum plano; exigir o plano bloqueava todo segmento para
--    não-superadmin. Demais regras idênticas a 202612150006
--    (superadmin total, fiscal negado, licença suspensa só consulta,
--    crm/nexa_connect dentro do plano + concessão registrada).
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
      'nexa_fiscal', 'nexa_desktop'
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

  IF v_id IN ('pdv', 'estoque', 'caixa', 'compras', 'financeiro', 'relatorios') THEN
    RETURN v_id = ANY (v_plan_modules);
  END IF;

  IF v_id IN ('integracao_experimental', 'offline') THEN
    IF v_channel <> 'pilot' OR NOT (v_id = ANY (v_enabled_norm)) THEN
      RETURN false;
    END IF;
    IF v_id = 'offline' THEN
      RETURN coalesce(v_offline_authorized, false);
    END IF;
    RETURN true;
  END IF;

  IF v_id IN ('crm', 'operacoes', 'nexa_connect', 'nexacommerce', 'nexa_payments', 'nexa_admin') THEN
    -- crm/nexa_connect: dentro do plano contratado + concessão
    -- registrada (provisionada automaticamente a partir do plano).
    -- operacoes: concessão do segmento, fora do plano.
    IF v_id IN ('crm', 'nexa_connect')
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
-- 5. Matriz canônica de cargos (definitiva, igual à das empresas
--    antigas corretas): proprietário total; gerente operação completa
--    sem lucros/config da empresa; caixa vende/caixa próprio, desconto
--    limitado 10%, cancelar/estornar com PIN; estoquista
--    produtos/estoque sem vender; financeiro custos/lucros/pagamento
--    de fornecedores sem vender.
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

GRANT EXECUTE ON FUNCTION public.provision_default_company_roles(uuid) TO authenticated;

-- Seed legado (202612040010) passa a delegar para a matriz canônica:
-- list_company_roles e qualquer chamador antigo provisionam certo.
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

-- Trigger legado fora das migrations que semeava cargos no vocabulário
-- antigo antes do provisionamento canônico.
DROP TRIGGER IF EXISTS trg_after_company_insert_roles ON public.companies;
DROP FUNCTION IF EXISTS public.trg_company_seed_roles();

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

-- Unique (company_id, slug) existe no dev fora das migrations; cria
-- onde faltar, sem falhar se houver duplicidade histórica a resolver.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.company_roles
     GROUP BY company_id, lower(slug) HAVING count(*) > 1
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS company_roles_company_id_slug_key
      ON public.company_roles (company_id, slug);
  END IF;
END $$;

-- Normaliza cargos de sistema quebrados (vocabulário legado
-- all/unlimited/auth_required ou refund 'none' herdado de antes da
-- matriz) para a matriz canônica. Cargo já no vocabulário canônico é
-- customização legítima e não é tocado; proprietário é sempre total.
WITH canonical(slug, can_sell, can_manage_products, can_move_stock,
               can_view_costs, can_view_profits, can_configure_company,
               cancel_sale_mode, refund_sale_mode, discount_mode,
               max_discount_percent, close_cash_mode, manage_users_mode,
               can_open_cash, can_perform_inventory, can_manage_suppliers,
               can_pay_suppliers, fiscal_settings_mode,
               can_manage_subscription) AS (
  VALUES
    ('proprietario', true, true, true, true, true, true,
     'direct', 'direct', 'all', 100, 'any', 'all',
     true, true, true, true, 'direct', true),
    ('gerente', true, true, true, true, false, false,
     'direct', 'direct', 'all', 100, 'any', 'limited',
     false, false, false, false, 'none', false),
    ('caixa', true, false, false, false, false, false,
     'pin', 'pin', 'limited', 10, 'own', 'none',
     false, false, false, false, 'none', false),
    ('estoquista', false, true, true, false, false, false,
     'none', 'none', 'none', 0, 'none', 'none',
     false, false, false, false, 'none', false),
    ('financeiro', false, false, false, true, true, false,
     'none', 'none', 'none', 0, 'none', 'none',
     false, false, false, true, 'none', false)
)
UPDATE public.company_roles r
   SET can_sell = c.can_sell,
       can_manage_products = c.can_manage_products,
       can_move_stock = c.can_move_stock,
       can_view_costs = c.can_view_costs,
       can_view_profits = c.can_view_profits,
       can_configure_company = c.can_configure_company,
       cancel_sale_mode = c.cancel_sale_mode,
       refund_sale_mode = c.refund_sale_mode,
       discount_mode = c.discount_mode,
       max_discount_percent = c.max_discount_percent,
       close_cash_mode = c.close_cash_mode,
       manage_users_mode = c.manage_users_mode,
       can_open_cash = c.can_open_cash,
       can_perform_inventory = c.can_perform_inventory,
       can_manage_suppliers = c.can_manage_suppliers,
       can_pay_suppliers = c.can_pay_suppliers,
       fiscal_settings_mode = c.fiscal_settings_mode,
       can_manage_subscription = c.can_manage_subscription
  FROM canonical c
 WHERE lower(r.slug) = c.slug
   AND r.is_system
   AND (
     c.slug = 'proprietario'
     OR lower(r.cancel_sale_mode) IN ('all', 'auth_required')
     OR lower(r.refund_sale_mode) IN ('all', 'auth_required')
     OR lower(r.discount_mode) = 'unlimited'
     OR lower(r.close_cash_mode) IN ('all', 'full')
     OR (r.refund_sale_mode = 'none' AND r.cancel_sale_mode <> 'none')
     -- Fingerprints da seed 202612040019, divergente da matriz
     -- definitiva: gerente com lucros+config, caixa desconto 5%,
     -- estoquista sem gerenciar produtos.
     OR (c.slug = 'gerente' AND r.can_view_profits AND r.can_configure_company)
     OR (c.slug = 'caixa' AND r.discount_mode = 'limited'
         AND r.max_discount_percent = 5)
     OR (c.slug = 'estoquista' AND NOT r.can_manage_products
         AND r.can_move_stock AND NOT r.can_sell)
   );

-- Garante os 5 cargos canônicos em toda empresa existente.
DO $$
DECLARE
  c record;
BEGIN
  FOR c IN SELECT id FROM public.companies LOOP
    PERFORM public.provision_default_company_roles(c.id);
  END LOOP;
END $$;

-- =====================================================================
-- 6. Backfill: toda empresa existente provisionada pelo plano vigente
--    (assinatura ou essencial padrão), preservando concessões.
-- =====================================================================
DO $$
DECLARE
  c record;
BEGIN
  FOR c IN
    SELECT comp.id, coalesce(s.plan_code, 'essencial') AS plan_code
      FROM public.companies comp
      LEFT JOIN public.saas_subscriptions s ON s.company_id = comp.id
  LOOP
    PERFORM public.sync_company_plan_modules(c.id, c.plan_code, NULL);
  END LOOP;
END $$;

-- =====================================================================
-- 7. Superadmin oficial (mantido da versão anterior desta migration,
--    ordem do Miguel 15/12/2026): acesso total sem restrição.
-- =====================================================================
DO $$
DECLARE
  v_uid uuid;
BEGIN
  SELECT id INTO v_uid
    FROM auth.users
   WHERE lower(email) = 'miguel2002.oliveira@outlook.com'
   LIMIT 1;

  IF v_uid IS NOT NULL THEN
    IF to_regclass('public.platform_staff') IS NOT NULL THEN
      INSERT INTO public.platform_staff (user_id, platform_role, active)
      VALUES (v_uid, 'nexa_admin', true)
      ON CONFLICT (user_id) DO UPDATE SET platform_role = 'nexa_admin', active = true;
    END IF;

    UPDATE public.user_profiles
       SET is_superadmin = true,
           status = 'ativo'
     WHERE id = v_uid;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.trg_fn_promote_official_superadmin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF lower(coalesce(NEW.email, '')) = 'miguel2002.oliveira@outlook.com' THEN
    NEW.is_superadmin := true;
    NEW.status := 'ativo';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_promote_official_superadmin ON public.user_profiles;
CREATE TRIGGER trg_promote_official_superadmin
  BEFORE INSERT OR UPDATE ON public.user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_fn_promote_official_superadmin();
