-- Superadmin Nexa com acesso total (ordem do Miguel, 15/12/2026).
--
-- Problema: logado como superadmin, /pdv bloqueava com "Recurso não
-- disponível para seu plano ou cargo — ESSENCIAL". A política única de
-- feature flags (front + company_feature_enabled) ignorava o superadmin.
--
-- Regra nova: o superadmin Nexa LEGÍTIMO acessa tudo no sistema, sem
-- restrição de plano, flag individual, canal (stable/pilot), módulo
-- experimental ou licença, para validar/melhorar — inclusive o fiscal
-- para tela/configuração/teste.
--
-- Identidade (autoridade é o banco, nunca flag de cliente):
-- public.is_nexa_superadmin_actor() = sessão autenticada (auth.uid())
-- + is_nexa_admin() (platform_staff nexa_admin ativo OU
-- user_profiles.is_superadmin, via get_platform_role) + perfil, quando
-- existe, com status 'ativo'. Proprietário comum, nexa_support, anon e
-- service_role puro NÃO são superadmin ator: service_role continua
-- sujeito à política comercial da empresa (é assim que as Edge
-- Functions de API/webhook enxergam a empresa; quem tem ator humano
-- autenticado, fiscal/offline-auth, reconhece o ator na própria Edge).
--
-- Limites que continuam valendo para todos, inclusive superadmin:
-- - módulo desconhecido: fail-closed;
-- - documento fiscal real: INSERT em fiscal_documents continua negado
--   para todos (inclusive superadmin e service_role) até existir
--   provedor/certificado homologados — acesso/teste sim, emissão não;
-- - isolamento multi-tenant/RLS, trigger de guarda de estoque,
--   auditoria e tetos de risco offline não são tocados;
-- - fiscal continua desabilitado/não vendável comercialmente.

-- ============================================================================
-- 1. Quem é o superadmin ator desta sessão?
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_nexa_superadmin_actor()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL
     AND coalesce(public.is_nexa_admin(), false)
     AND NOT EXISTS (
       SELECT 1
         FROM public.user_profiles up
        WHERE up.id = auth.uid()
          AND lower(coalesce(up.status, 'pendente')) <> 'ativo'
     );
$$;

COMMENT ON FUNCTION public.is_nexa_superadmin_actor() IS
  'Superadmin total (15/12/2026): true só para sessão autenticada de Administrador Nexa (platform_staff nexa_admin ativo ou is_superadmin) com perfil ativo. Proprietário, nexa_support, anon e service_role: false.';

REVOKE ALL ON FUNCTION public.is_nexa_superadmin_actor() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_nexa_superadmin_actor()
  TO authenticated, service_role;

-- ============================================================================
-- 2. Política única: superadmin acessa qualquer módulo do catálogo.
-- Mesma lógica de 202612150004 para todos os demais atores.
-- ============================================================================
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

  -- Superadmin Nexa legítimo: qualquer módulo conhecido do catálogo,
  -- sem plano/flag/canal/licença — inclusive nexa_fiscal (tela/teste;
  -- documento real segue bloqueado no trigger de fiscal_documents) e
  -- nexa_desktop/offline/integracao_experimental. Desconhecido: não.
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

  -- Núcleo disponível: liberado se o plano contratado inclui o módulo.
  IF v_id IN ('pdv', 'estoque', 'caixa', 'compras', 'financeiro', 'relatorios') THEN
    RETURN v_id = ANY (v_plan_modules);
  END IF;

  -- Piloto: canal pilot + autorização individual; offline exige ainda a
  -- autorização offline explícita.
  IF v_id IN ('integracao_experimental', 'offline') THEN
    IF v_channel <> 'pilot' OR NOT (v_id = ANY (v_enabled_norm)) THEN
      RETURN false;
    END IF;
    IF v_id = 'offline' THEN
      RETURN coalesce(v_offline_authorized, false);
    END IF;
    RETURN true;
  END IF;

  -- Parciais: autorização individual registrada é obrigatória em qualquer
  -- canal (pilot NÃO concede). nexa_connect respeita também o plano.
  IF v_id IN ('crm', 'operacoes', 'nexa_connect', 'nexacommerce', 'nexa_payments', 'nexa_admin') THEN
    IF v_id = 'nexa_connect' AND NOT (v_id = ANY (v_plan_modules)) THEN
      RETURN false;
    END IF;
    RETURN v_id = ANY (v_enabled_norm);
  END IF;

  -- Desabilitado, aguardando homologação ou desconhecido: fail-closed.
  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION public.company_feature_enabled_mode(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.company_feature_enabled_mode(uuid, text, text)
  TO authenticated, service_role;

COMMENT ON FUNCTION public.company_feature_read_enabled(uuid, text) IS
  'Pré-piloto 4.2 + superadmin total: consulta/exportação/reconciliação permitidas mesmo com licença suspensa, para módulo que a empresa tinha habilitado. Fiscal: só superadmin Nexa (tela/teste).';

-- ============================================================================
-- 3. Assert de operação: superadmin passa em qualquer módulo (inclusive
-- fiscal, para configuração/teste). Quem barra o DOCUMENTO fiscal real
-- é o trigger de INSERT em fiscal_documents (seção 4), para todos.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.assert_company_feature(
  p_company_id uuid,
  p_feature text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_nexa_superadmin_actor() THEN
    RETURN;
  END IF;

  -- Fiscal negado para os demais (inclusive service_role); só manutenção
  -- direta no banco sem sessão de usuário fica fora, por ser superusuário.
  IF public.normalize_module_id(p_feature) = 'nexa_fiscal' THEN
    IF session_user IN ('postgres', 'supabase_admin') AND auth.uid() IS NULL
       AND coalesce(auth.role(), '') NOT IN ('service_role', 'authenticated', 'anon') THEN
      RETURN;
    END IF;
    RAISE EXCEPTION 'BLOQUEIO (pré-piloto 4.2): módulo fiscal bloqueado para todos os canais até homologação com provedor e certificado.'
      USING ERRCODE = '42501';
  END IF;

  IF public.is_nexa_commercial_admin() THEN
    RETURN;
  END IF;

  IF p_company_id IS NULL
     OR NOT public.company_feature_enabled(p_company_id, p_feature) THEN
    RAISE EXCEPTION 'BLOQUEIO (pré-piloto 4.2): módulo "%" não autorizado para esta empresa (plano, autorização individual, canal ou licença). Novas operações bloqueadas; consulta e exportação de registros anteriores preservadas.', p_feature
      USING ERRCODE = '42501';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.assert_company_feature(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assert_company_feature(uuid, text)
  TO authenticated, service_role;

-- ============================================================================
-- 4. Triggers de operação nova (trg_feature_gate_*): superadmin escreve
-- em qualquer módulo; pedido omnichannel dele também entra. Exceção
-- mantida: fiscal_documents não aceita INSERT de ninguém (nem
-- superadmin, nem service_role) sem provedor/certificado homologados.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.enforce_company_feature_on_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row jsonb := to_jsonb(NEW);
BEGIN
  -- Documento fiscal real: bloqueado para todos até homologação com
  -- provedor e certificado. O superadmin acessa/testa a tela e a
  -- configuração, mas não fabrica documento, chave ou numeração.
  IF TG_TABLE_NAME = 'fiscal_documents' THEN
    IF session_user IN ('postgres', 'supabase_admin') AND auth.uid() IS NULL
       AND coalesce(auth.role(), '') NOT IN ('service_role', 'authenticated', 'anon') THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'BLOQUEIO (pré-piloto 4.2): módulo fiscal bloqueado para todos os canais até homologação com provedor e certificado; documento fiscal real não é emitido nem pelo superadmin.'
      USING ERRCODE = '42501';
  END IF;

  -- Sincronização de venda offline já realizada: reconciliação preservada.
  IF TG_TABLE_NAME = 'sales'
     AND coalesce((v_row ->> 'synced_from_offline')::boolean, false) THEN
    RETURN NEW;
  END IF;

  -- Superadmin Nexa legítimo opera qualquer módulo da empresa.
  IF public.is_nexa_superadmin_actor() THEN
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'omnichannel_orders' THEN
    -- Pedido novo via Edge (service_role) também exige nexacommerce
    -- autorizado; replay idempotente não insere e não é barrado.
    IF session_user IN ('postgres', 'supabase_admin') AND auth.uid() IS NULL
       AND coalesce(auth.role(), '') NOT IN ('service_role', 'authenticated', 'anon') THEN
      RETURN NEW;
    END IF;
    IF NOT public.company_feature_enabled((v_row ->> 'company_id')::uuid, 'nexacommerce') THEN
      RAISE EXCEPTION 'BLOQUEIO (pré-piloto 4.2): módulo "nexacommerce" não autorizado para esta empresa; pedido online novo bloqueado (consulta/reconciliação de pedidos anteriores preservadas).'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  PERFORM public.assert_company_feature(
    (v_row ->> 'company_id')::uuid,
    TG_ARGV[0]
  );
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 5. Permissões de cargo: superadmin é total mesmo com licença suspensa
-- e mesmo sem slug de proprietário (antes, has_company_permission
-- retornava false para ele quando a empresa não estava operacional, e
-- cash_close_mode/get_my_permissions/upsert_company_role nem o
-- reconheciam). Proprietário e demais cargos: regra anterior intacta.
-- ============================================================================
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
  THEN
    RETURN false;
  END IF;

  -- Superadmin Nexa: matriz total, sem depender de plano/licença/cargo.
  IF public.is_nexa_superadmin_actor() THEN
    RETURN true;
  END IF;

  IF NOT public.is_company_operational(v_profile.company_id) THEN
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
  IF public.is_nexa_superadmin_actor()
     OR lower(coalesce(_profile.role, '')) IN ('admin', 'proprietario', 'owner') THEN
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
  _is_superadmin boolean := public.is_nexa_superadmin_actor();
BEGIN
  SELECT
    (lower(coalesce(up.status, 'pendente')) = 'ativo'),
    public.is_company_operational(up.company_id)
  INTO _is_active, _company_ok
  FROM public.user_profiles up
  WHERE up.id = _uid;

  -- Licença suspensa/vencida bloqueia os demais; o superadmin mantém a
  -- matriz total (company_operational continua reportando o estado real
  -- da empresa).
  IF NOT FOUND OR NOT coalesce(_is_active, false)
     OR (NOT coalesce(_company_ok, false) AND NOT _is_superadmin) THEN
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
    'company_operational', coalesce(_company_ok, false),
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
            OR lower(coalesce(cr.slug, '')) IN ('proprietario', 'owner')
            OR _is_superadmin) AS _owner
  ) o
  WHERE up.id = _uid;

  RETURN _result;
END;
$$;

-- Equipe e Permissões: superadmin cria/edita cargos mesmo sem slug de
-- proprietário (regra do proprietário comum intacta).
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

  IF _my_slug NOT IN ('proprietario', 'owner', 'admin')
     AND NOT public.is_nexa_superadmin_actor() THEN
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
