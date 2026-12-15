-- Auditoria planos x funções (15/12/2026, ordem do Miguel): o acesso
-- real tem que bater exatamente com os itens marcados em cada plano
-- (cards do site/Minha Assinatura = saas_plans.features).
--
-- Divergências encontradas: Essencial liberava dashboard/relatórios,
-- financeiro, CRM/fiado, compras/fornecedores (itens do Pro/Business);
-- Pro liberava financeiro/CRM/compras e integrações/API (Business/
-- Enterprise); Business liberava integrações e anunciava fiscal
-- NFC-e/NF-e sem provedor homologado; Enterprise anunciava fiscal e
-- não provisionava e-commerce; operacoes/nexacommerce/offline
-- liberavam por concessão/canal sem o plano correspondente; fallback
-- sem plano liberava o núcleo inteiro; max_branches Pro/Business = 2
-- sem múltiplas filiais no card.
--
-- Correção: catálogo canônico único (src/lib/commercial-catalog.ts
-- PLAN_CATALOG) espelhado em saas_plans.allowed_modules/features;
-- política única (front + company_feature_enabled_mode) exige o plano
-- para crm/operacoes/nexa_connect/nexacommerce/offline; concessões
-- individuais documentadas (segment_ops, nexacommerce, nexa_payments,
-- offline autorizado, experimental pilot) são preservadas em
-- enabled_modules, mas só ativam dentro do plano/canal; fiscal fora
-- de todos os planos (não anunciar, não vender, bloqueado para todos
-- exceto tela/teste do superadmin, emissão real segue bloqueada);
-- empresas existentes reconciliadas pelo plano vigente sem apagar
-- dados (histórico em company_plan_history); upgrade/downgrade e
-- empresa nova seguem o sync estrito da 202612150008.

-- 1. Aliases das subfunções do Pro e equipe/configurações.
CREATE OR REPLACE FUNCTION public.normalize_module_id(p_module text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE lower(trim(coalesce(p_module, '')))
    WHEN 'products' THEN 'estoque'
    WHEN 'sales' THEN 'pdv'
    WHEN 'customers' THEN 'crm'
    WHEN 'cash' THEN 'caixa'
    WHEN 'finance' THEN 'financeiro'
    WHEN 'reports' THEN 'relatorios'
    WHEN 'purchases' THEN 'compras'
    WHEN 'integrations' THEN 'nexa_connect'
    WHEN 'api' THEN 'nexa_connect'
    WHEN 'omnichannel' THEN 'nexa_connect'
    WHEN 'fiscal' THEN 'nexa_fiscal'
    WHEN 'segment_ops' THEN 'operacoes'
    WHEN 'commerce' THEN 'nexacommerce'
    WHEN 'payments' THEN 'nexa_payments'
    WHEN 'desktop' THEN 'nexa_desktop'
    WHEN 'admin' THEN 'nexa_admin'
    WHEN 'equipe' THEN 'team'
    WHEN 'configuracoes' THEN 'settings'
    WHEN 'inventory' THEN 'estoque_avancado'
    WHEN 'advanced_stock' THEN 'estoque_avancado'
    WHEN 'split_payments' THEN 'pagamentos_divididos'
    WHEN 'advanced_permissions' THEN 'permissoes_avancadas'
    WHEN 'receipt_customization' THEN 'personalizacao_comprovantes'
    ELSE lower(trim(coalesce(p_module, '')))
  END;
$$;

-- 2. Catálogo canônico em saas_plans (cria onde faltar, corrige onde
--    divergir; max_users existente é preservado por não constar dos
--    cards). Plano novo sem allowed_modules nasce Essencial, nunca
--    com o núcleo inteiro.
ALTER TABLE public.saas_plans
  ALTER COLUMN allowed_modules
  SET DEFAULT '["pdv","sales","products","cash","settings","team"]'::jsonb;

INSERT INTO public.saas_plans (
  code, name, monthly_price, setup_fee, max_registers, max_users,
  max_branches, fiscal_included, integrations_included, badge_label,
  ideal_for, sort_order, price_suffix, setup_fee_label,
  allowed_modules, features, active
) VALUES
  ('essencial', 'NexaPDV Essencial', 100, 400, 1, 3, 1, false, false, NULL, 'Ideal para pequenos bares, adegas e comércios de bairro.', 1, '/mês', 'Implantação: R$ 400,00', '["pdv", "sales", "products", "cash", "settings", "team"]'::jsonb, '["1 terminal de caixa", "Frente de caixa completa", "Cadastro de produtos", "Controle de estoque básico", "Histórico de vendas", "Abertura e fechamento de caixa", "Comprovantes não fiscais", "Hospedagem e manutenção", "Atualizações de segurança", "Suporte básico"]'::jsonb, true),
  ('pro', 'NexaPDV Pro', 159.9, 700, 3, 10, 1, false, false, 'Principal oferta', 'Ideal para estabelecimentos que precisam de maior controle operacional.', 2, '/mês', 'Implantação: R$ 700,00', '["pdv", "sales", "products", "cash", "settings", "team", "reports", "estoque_avancado", "pagamentos_divididos", "permissoes_avancadas", "personalizacao_comprovantes"]'::jsonb, '["Tudo do plano Essencial", "Até 3 terminais de caixa", "Múltiplos operadores", "Cargos e permissões", "PDV 2.0", "Pagamentos divididos", "Estoque avançado", "Inventário de produtos", "Dashboard administrativo", "Relatórios avançados", "Personalização de comprovantes"]'::jsonb, true),
  ('business', 'NexaPDV Business', 229.9, 1000, 5, 25, 1, false, false, NULL, 'Ideal para empresas que desejam centralizar toda a gestão do estabelecimento.', 3, '/mês', 'Implantação: R$ 1.000,00', '["pdv", "sales", "products", "cash", "settings", "team", "reports", "estoque_avancado", "pagamentos_divididos", "permissoes_avancadas", "personalizacao_comprovantes", "finance", "purchases", "customers", "segment_ops"]'::jsonb, '["Tudo do plano Pro", "Até 5 terminais de caixa", "Gestão financeira completa", "Contas a pagar e receber", "Controle de fiado", "Cadastro de fornecedores", "Gestão de compras", "CRM de clientes", "Programa de fidelidade", "Controle de lucratividade", "Módulo específico do segmento", "Suporte prioritário"]'::jsonb, true),
  ('enterprise', 'NexaPDV Enterprise', 349.9, 1800, 50, 100, 5, false, true, NULL, 'Ideal para empresas maiores, com integrações personalizadas sob orçamento.', 4, '/mês, a partir de', 'Implantação: a partir de R$ 1.800,00', '["pdv", "sales", "products", "cash", "settings", "team", "reports", "estoque_avancado", "pagamentos_divididos", "permissoes_avancadas", "personalizacao_comprovantes", "finance", "purchases", "customers", "segment_ops", "integrations", "api", "omnichannel", "nexacommerce", "offline", "nexa_desktop"]'::jsonb, '["Tudo do plano Business", "Múltiplas filiais", "Terminais adicionais conforme contrato", "Modo offline em piloto acompanhado (homologação)", "Aplicativo desktop avançado", "Acesso à API", "Integração com e-commerce", "Sincronização de estoque", "Integrações comerciais", "Treinamento especializado", "Suporte prioritário com prazo contratual"]'::jsonb, true)
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  monthly_price = EXCLUDED.monthly_price,
  setup_fee = EXCLUDED.setup_fee,
  max_registers = EXCLUDED.max_registers,
  max_branches = EXCLUDED.max_branches,
  fiscal_included = false,
  integrations_included = EXCLUDED.integrations_included,
  badge_label = EXCLUDED.badge_label,
  ideal_for = EXCLUDED.ideal_for,
  sort_order = EXCLUDED.sort_order,
  price_suffix = EXCLUDED.price_suffix,
  setup_fee_label = EXCLUDED.setup_fee_label,
  allowed_modules = EXCLUDED.allowed_modules,
  features = EXCLUDED.features,
  active = true;

-- 3. Provisionamento: fallback Essencial estrito; fiscal/offline/
--    desktop nunca são concessão automática de plano.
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
    SELECT allowed_modules INTO v_allowed
      FROM public.saas_plans
     WHERE lower(code) = 'essencial'
     LIMIT 1;
  END IF;

  IF v_allowed IS NULL OR jsonb_typeof(v_allowed) <> 'array' THEN
    v_allowed := '["pdv","sales","products","cash","settings","team"]'::jsonb;
  END IF;

  RETURN coalesce((
    SELECT jsonb_agg(m ORDER BY m)
      FROM jsonb_array_elements_text(v_allowed) AS m
     WHERE public.normalize_module_id(m) NOT IN ('nexa_fiscal', 'offline', 'nexa_desktop')
  ), '[]'::jsonb);
END;
$$;

COMMENT ON FUNCTION public.default_enabled_modules_for_plan(text) IS
  'Módulos provisionáveis do plano a partir de saas_plans.allowed_modules (catálogo canônico dos cards), sem fiscal/offline/desktop. Plano desconhecido cai no essencial estrito.';

REVOKE ALL ON FUNCTION public.default_enabled_modules_for_plan(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.default_enabled_modules_for_plan(text) TO authenticated, service_role;

-- 4. Estado da licença: fallback Essencial estrito, fiscal nunca
--    incluído, integrações derivadas do allowed_modules do plano.
CREATE OR REPLACE FUNCTION public.get_company_license_state(_company_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_sub public.saas_subscriptions%ROWTYPE;
  v_plan public.saas_plans%ROWTYPE;
  v_raw_status text;
  v_effective_status text;
  v_grace_days integer := 5;
  v_grace_deadline timestamptz;
  v_can_write boolean := false;
  v_users_count integer := 0;
  v_registers_count integer := 0;
  v_branches_count integer := 1;
BEGIN
  IF _company_id IS NULL THEN
    RETURN jsonb_build_object(
      'valid', false,
      'effective_status', 'invalid_company',
      'can_write_operations', false,
      'can_read_and_export', false,
      'can_sync_offline_pending', false
    );
  END IF;

  SELECT * INTO v_sub FROM public.saas_subscriptions WHERE company_id = _company_id LIMIT 1;

  IF NOT FOUND THEN
    -- Empresa sem registro explícito assume plano essencial padrão
    SELECT * INTO v_plan FROM public.saas_plans WHERE code = 'essencial' LIMIT 1;
    v_raw_status := 'active';
  ELSE
    SELECT * INTO v_plan FROM public.saas_plans WHERE code = v_sub.plan_code LIMIT 1;
    v_raw_status := lower(coalesce(v_sub.status, 'pending_activation'));
  END IF;

  v_grace_days := greatest(0, coalesce(v_plan.grace_period_days, 5));

  IF v_sub.grace_until IS NOT NULL THEN
    v_grace_deadline := v_sub.grace_until;
  ELSIF v_sub.expires_at IS NOT NULL THEN
    v_grace_deadline := v_sub.expires_at + make_interval(days => v_grace_days);
  ELSE
    v_grace_deadline := NULL;
  END IF;

  -- Calcula estado efetivo considerando status, vencimento e período de tolerância
  IF v_raw_status IN ('suspended', 'suspenso', 'bloqueado', 'canceled', 'cancelado', 'inativo') THEN
    v_effective_status := 'suspended';
    v_can_write := false;
  ELSIF v_raw_status = 'trialing' THEN
    IF v_sub.trial_ends_at IS NOT NULL AND v_sub.trial_ends_at < now() THEN
      IF v_grace_deadline IS NOT NULL AND v_grace_deadline >= now() THEN
        v_effective_status := 'grace_period';
        v_can_write := true;
      ELSE
        v_effective_status := 'expired';
        v_can_write := false;
      END IF;
    ELSE
      v_effective_status := 'trialing';
      v_can_write := true;
    END IF;
  ELSIF v_raw_status IN ('active', 'ativo', 'past_due') THEN
    IF v_sub.expires_at IS NOT NULL AND v_sub.expires_at < now() THEN
      IF v_grace_deadline IS NOT NULL AND v_grace_deadline >= now() THEN
        v_effective_status := 'grace_period';
        v_can_write := true;
      ELSE
        v_effective_status := 'expired';
        v_can_write := false;
      END IF;
    ELSE
      v_effective_status := CASE WHEN v_raw_status = 'past_due' THEN 'grace_period' ELSE 'active' END;
      v_can_write := true;
    END IF;
  ELSIF v_raw_status = 'pending_activation' THEN
    -- Onboarding inicial: permite configuração básica, bloqueia após expiração se definida
    IF v_sub.expires_at IS NOT NULL AND v_sub.expires_at < now() THEN
      v_effective_status := 'expired';
      v_can_write := false;
    ELSE
      v_effective_status := 'pending_activation';
      v_can_write := true;
    END IF;
  ELSE
    v_effective_status := 'suspended';
    v_can_write := false;
  END IF;

  SELECT count(*)::int INTO v_users_count
  FROM public.user_profiles up
  WHERE up.company_id = _company_id
    AND lower(coalesce(up.status, 'ativo')) = 'ativo';

  SELECT count(*)::int INTO v_registers_count
  FROM public.cash_registers cr
  WHERE cr.company_id = _company_id
    AND cr.active = true;

  IF to_regclass('public.company_branches') IS NOT NULL THEN
    EXECUTE 'SELECT greatest(1, count(*)::int) FROM public.company_branches WHERE company_id = $1 AND active = true'
      INTO v_branches_count
      USING _company_id;
  END IF;

  RETURN jsonb_build_object(
    'valid', true,
    'company_id', _company_id,
    'plan_code', coalesce(v_plan.code, v_sub.plan_code, 'essencial'),
    'plan_name', coalesce(v_plan.name, 'Essencial'),
    'raw_status', v_raw_status,
    'effective_status', v_effective_status,
    'can_write_operations', v_can_write,
    'can_read_and_export', true,
    'can_sync_offline_pending', true,
    'expires_at', v_sub.expires_at,
    'grace_until', v_grace_deadline,
    'grace_period_days', v_grace_days,
    -- Fiscal fora de todos os planos até homologação (15/12/2026).
    'fiscal_included', false,
    'integrations_included', coalesce(v_plan.allowed_modules, '[]'::jsonb) @> '["integrations"]'::jsonb,
    'allowed_modules', coalesce(v_plan.allowed_modules, '["pdv","sales","products","cash","settings","team"]'::jsonb),
    'limits', jsonb_build_object(
      'max_users', coalesce(v_plan.max_users, 3),
      'current_users', v_users_count,
      'max_registers', coalesce(v_plan.max_registers, 1),
      'current_registers', v_registers_count,
      'max_branches', coalesce(v_plan.max_branches, 1),
      'current_branches', v_branches_count
    )
  );
END;
$$;

-- 5. Política única espelhando evaluateFeatureAccess: plano decide
--    dashboard/relatórios (Pro+), financeiro/compras/CRM/segmento
--    (Business+) e integrações/e-commerce/offline (Enterprise, este
--    último só piloto autorizado); cargo é camada separada (menu/RLS)
--    e nunca amplia o plano; superadmin total; fiscal bloqueado.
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
  -- o plano contratado é a concessão.
  IF v_id IN (
    'pdv', 'estoque', 'caixa', 'compras', 'financeiro', 'relatorios',
    'team', 'settings', 'estoque_avancado', 'pagamentos_divididos',
    'permissoes_avancadas', 'personalizacao_comprovantes'
  ) THEN
    RETURN v_id = ANY (v_plan_modules);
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

-- 6. Proteção comercial: empresa só adiciona módulo disponível do
--    catálogo (e mesmo assim o plano decide na política única);
--    parcial/experimental continua exigindo a administração Nexa.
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
              'crm', 'operacoes', 'settings', 'team', 'estoque_avancado',
              'pagamentos_divididos', 'permissoes_avancadas',
              'personalizacao_comprovantes')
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
                         'relatorios', 'crm', 'operacoes', 'settings', 'team',
                         'estoque_avancado', 'pagamentos_divididos',
                         'permissoes_avancadas', 'personalizacao_comprovantes') THEN
        RAISE EXCEPTION 'BLOQUEIO (pré-piloto 4.1): o módulo "%" exige autorização individual da administração Nexa; a empresa não pode habilitá-lo sozinha.', v_added
          USING ERRCODE = '42501';
      END IF;
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;

-- 7. Reconcilia toda empresa existente pelo plano vigente (sem apagar
--    dados; concessões documentadas preservadas; histórico gravado).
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
