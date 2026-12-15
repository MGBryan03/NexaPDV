-- Auditoria Revisão 2 §5.2 + §5.3 (15/12/2026) — Unidade C.
--
-- §5.2 CRÍTICA: a exceção de sincronização offline (synced_from_offline)
-- NÃO pode registrar venda nova sem autorização legítima. Antes, o gate
-- (202612150004/005) liberava synced_from_offline=true sem exigir
-- offline_auth_jti, e o checkout só validava o jti quando informado.
-- Agora um trigger BEFORE INSERT em sales exige, para toda venda
-- sincronizada do offline:
--   - client_operation_id presente (identidade do replay idempotente);
--   - offline_auth_jti presente e existente em offline_authorizations
--     (jti adulterado/inexistente bloqueia);
--   - autorização da MESMA empresa, do MESMO terminal
--     (offline_terminal_id/terminal_id) e do MESMO usuário da venda;
--   - autorização não revogada e venda criada dentro da janela de
--     validade (issued_at - 5min .. expires_at; sincronizar DEPOIS do
--     vencimento é o caso legítimo e continua permitido);
--   - terminal provisionado e ativo em offline_terminals.
-- Empresa suspensa com vendas legítimas pendentes: preserva e reconcilia
-- (a licença atual não entra nesta validação; vale a autorização válida
-- no momento da operação). Replay com o mesmo client_operation_id não
-- duplica (checkout devolve a venda existente; índice único barra o
-- INSERT direto repetido). Superadmin Nexa legítimo e manutenção direta
-- no banco mantêm bypass; service_role NÃO tem bypass aqui — venda
-- offline legítima sempre carrega a autorização emitida pelo servidor.
--
-- §5.3: modo consulta é somente consulta. Os gates de INSERT
-- (202612150004) e as RLS de permissão já bloqueavam operação nova e
-- UPDATE direto via PostgREST (has_company_permission é false com
-- licença suspensa), mas faltava defesa em profundidade no banco para
-- UPDATEs: trigger novo bloqueia, com licença sem escrita, alteração de
-- campos comerciais de products/product_variants (preço etc.), UPDATE
-- em customers e avanço de segment_orders/purchase_orders (cancelar é
-- reconciliação e continua permitido). Efeitos internos de RPCs
-- gated na entrada (baixa de estoque da reconciliação offline,
-- estorno, custo médio) rodam com o contexto confiável
-- nexa.trusted_rpc e não são barrados; o trigger de guarda de estoque
-- NÃO é alterado. adjust_stock ganha assert explícito de licença
-- (antes dependia só da permissão). SELECT/exportação não são tocados.
--
-- §5.3 (CRM/operacoes): auto-habilitação pelo proprietário continua
-- (compatibilidade do onboarding), mas crm/operacoes só operam dentro
-- do plano contratado (allowed_modules), como nexa_connect já fazia —
-- no banco e no front (commercial-catalog.ts). Superadmin total
-- preservado em tudo (202612150005).

-- ============================================================================
-- 1. Política única: crm/operacoes respeitam o plano contratado.
--    Mesma lógica de 202612150005 para todos os demais atores.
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
  -- sem plano/flag/canal/licença (202612150005, preservado).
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
  -- canal (pilot NÃO concede). Revisão 2 §5.3: crm/operacoes (que o
  -- proprietário pode auto-habilitar por compatibilidade do onboarding)
  -- e nexa_connect só operam dentro do plano contratado.
  IF v_id IN ('crm', 'operacoes', 'nexa_connect', 'nexacommerce', 'nexa_payments', 'nexa_admin') THEN
    IF v_id IN ('crm', 'operacoes', 'nexa_connect')
       AND NOT (v_id = ANY (v_plan_modules)) THEN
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

-- ============================================================================
-- 2. §5.2 — Autorização offline obrigatória para synced_from_offline.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.assert_offline_sale_authorization(
  p_company_id uuid,
  p_terminal_id text,
  p_offline_auth_jti uuid,
  p_user_id uuid,
  p_offline_created_at timestamptz
)
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_auth record;
  v_terminal text := NULLIF(trim(coalesce(p_terminal_id, '')), '');
  v_created timestamptz := coalesce(p_offline_created_at, now());
BEGIN
  IF v_terminal IS NULL THEN
    RAISE EXCEPTION 'BLOQUEIO (Revisão 2 §5.2): venda sincronizada do offline sem terminal identificado; sincronização recusada.'
      USING ERRCODE = '42501';
  END IF;
  IF p_offline_auth_jti IS NULL THEN
    RAISE EXCEPTION 'BLOQUEIO (Revisão 2 §5.2): venda sincronizada do offline sem autorização offline (offline_auth_jti ausente); venda nova não pode usar a exceção offline.'
      USING ERRCODE = '42501';
  END IF;

  SELECT oa.company_id, oa.user_id, oa.terminal_id, oa.issued_at,
         oa.expires_at, oa.revoked_at
    INTO v_auth
    FROM public.offline_authorizations oa
   WHERE oa.jti = p_offline_auth_jti;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'BLOQUEIO (Revisão 2 §5.2): autorização offline inexistente ou adulterada (jti não reconhecido); sincronização recusada.'
      USING ERRCODE = '42501';
  END IF;
  IF v_auth.company_id IS DISTINCT FROM p_company_id THEN
    RAISE EXCEPTION 'BLOQUEIO (Revisão 2 §5.2): autorização offline pertence a outra empresa; sincronização recusada.'
      USING ERRCODE = '42501';
  END IF;
  IF v_auth.terminal_id IS DISTINCT FROM v_terminal THEN
    RAISE EXCEPTION 'BLOQUEIO (Revisão 2 §5.2): autorização offline emitida para outro terminal; sincronização recusada.'
      USING ERRCODE = '42501';
  END IF;
  IF p_user_id IS NOT NULL AND v_auth.user_id IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'BLOQUEIO (Revisão 2 §5.2): autorização offline emitida para outro usuário; sincronização recusada.'
      USING ERRCODE = '42501';
  END IF;
  IF v_auth.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'BLOQUEIO (Revisão 2 §5.2): autorização offline revogada; sincronização recusada (reconciliação somente com autorização da Nexa).'
      USING ERRCODE = '42501';
  END IF;
  IF v_created < v_auth.issued_at - interval '5 minutes'
     OR v_created > v_auth.expires_at THEN
    RAISE EXCEPTION 'BLOQUEIO (Revisão 2 §5.2): venda fora da janela de validade da autorização offline; sincronização recusada.'
      USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.offline_terminals ot
     WHERE ot.company_id = p_company_id
       AND ot.terminal_id = v_terminal
       AND ot.status = 'active'
  ) THEN
    RAISE EXCEPTION 'BLOQUEIO (Revisão 2 §5.2): terminal offline não provisionado ou inativo para esta empresa; sincronização recusada.'
      USING ERRCODE = '42501';
  END IF;
END;
$$;

COMMENT ON FUNCTION public.assert_offline_sale_authorization(uuid, text, uuid, uuid, timestamptz) IS
  'Revisão 2 §5.2: valida a autorização offline registrada (empresa, terminal, usuário, revogação, janela de validade) exigida para synced_from_offline.';

REVOKE ALL ON FUNCTION public.assert_offline_sale_authorization(uuid, text, uuid, uuid, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assert_offline_sale_authorization(uuid, text, uuid, uuid, timestamptz)
  TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.enforce_offline_sale_authorization()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT coalesce(NEW.synced_from_offline, false) THEN
    RETURN NEW;
  END IF;

  -- Superadmin Nexa legítimo e manutenção direta no banco: bypass
  -- (reconciliação assistida). service_role NÃO tem bypass.
  IF public.is_nexa_superadmin_actor() THEN
    RETURN NEW;
  END IF;
  IF session_user IN ('postgres', 'supabase_admin') AND auth.uid() IS NULL
     AND coalesce(auth.role(), '') NOT IN ('service_role', 'authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  IF NEW.client_operation_id IS NULL THEN
    RAISE EXCEPTION 'BLOQUEIO (Revisão 2 §5.2): venda sincronizada do offline sem client_operation_id (identidade do replay); sincronização recusada.'
      USING ERRCODE = '42501';
  END IF;

  PERFORM public.assert_offline_sale_authorization(
    NEW.company_id,
    coalesce(NULLIF(trim(coalesce(NEW.offline_terminal_id, '')), ''), NEW.terminal_id),
    NEW.offline_auth_jti,
    NEW.user_id,
    NEW.offline_created_at
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_offline_sale_authorization ON public.sales;
CREATE TRIGGER trg_offline_sale_authorization
  BEFORE INSERT ON public.sales
  FOR EACH ROW EXECUTE FUNCTION public.enforce_offline_sale_authorization();

-- ============================================================================
-- 3. §5.3 — Somente consulta com licença suspensa/vencida (UPDATEs).
-- ============================================================================
CREATE OR REPLACE FUNCTION public.company_license_can_write(p_company_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(
    (public.get_company_license_state(p_company_id) ->> 'can_write_operations')::boolean,
    false
  );
$$;

REVOKE ALL ON FUNCTION public.company_license_can_write(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.company_license_can_write(uuid)
  TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.enforce_readonly_when_license_suspended()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old jsonb := to_jsonb(OLD);
  v_new jsonb := to_jsonb(NEW);
  v_company uuid := (v_new ->> 'company_id')::uuid;
  v_allowed text[];
  v_key text;
BEGIN
  -- Superadmin total, administração Nexa/service_role e manutenção
  -- direta não são barrados; efeito interno de RPC gated na entrada
  -- (contexto confiável) é reconciliação, não operação nova direta.
  IF public.is_nexa_superadmin_actor()
     OR public.is_nexa_commercial_admin()
     OR coalesce(current_setting('nexa.trusted_rpc', true), 'false') = 'true' THEN
    RETURN NEW;
  END IF;

  IF v_company IS NULL OR public.company_license_can_write(v_company) THEN
    RETURN NEW;
  END IF;

  -- Licença sem escrita daqui em diante: só reconciliação.
  IF TG_TABLE_NAME IN ('segment_orders', 'purchase_orders') THEN
    -- Cancelar pedido anterior é reconciliação; avançar é operação nova.
    IF (v_new ->> 'status') IN ('cancelled', 'canceled')
       AND (v_old ->> 'status') IS DISTINCT FROM (v_new ->> 'status') THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'BLOQUEIO (Revisão 2 §5.3): licença suspensa/vencida — modo somente consulta; alteração de pedido bloqueada (cancelamento de registro anterior e consulta/exportação preservados).'
      USING ERRCODE = '42501';
  END IF;

  -- Colunas de saldo/revisão são efeito do núcleo de estoque (guard
  -- próprio trg_guard_direct_product_stock_update, intacto) e da
  -- reconciliação; qualquer outra alteração é operação nova.
  v_allowed := CASE TG_TABLE_NAME
    WHEN 'products' THEN ARRAY['stock', 'reserved_stock', 'damaged_stock',
                               'committed_stock', 'stock_revision', 'updated_at']
    WHEN 'product_variants' THEN ARRAY['stock', 'stock_initialized', 'updated_at']
    ELSE ARRAY['updated_at']
  END;

  FOR v_key IN SELECT jsonb_object_keys(v_new)
  LOOP
    IF v_key = ANY (v_allowed) THEN
      CONTINUE;
    END IF;
    IF (v_new -> v_key) IS DISTINCT FROM (v_old -> v_key) THEN
      RAISE EXCEPTION 'BLOQUEIO (Revisão 2 §5.3): licença suspensa/vencida — modo somente consulta; alteração de "%" em % bloqueada (consulta, exportação e reconciliação de registros anteriores preservadas).', v_key, TG_TABLE_NAME
        USING ERRCODE = '42501';
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_readonly_products ON public.products;
CREATE TRIGGER trg_readonly_products
  BEFORE UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.enforce_readonly_when_license_suspended();

DROP TRIGGER IF EXISTS trg_readonly_product_variants ON public.product_variants;
CREATE TRIGGER trg_readonly_product_variants
  BEFORE UPDATE ON public.product_variants
  FOR EACH ROW EXECUTE FUNCTION public.enforce_readonly_when_license_suspended();

DROP TRIGGER IF EXISTS trg_readonly_customers ON public.customers;
CREATE TRIGGER trg_readonly_customers
  BEFORE UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.enforce_readonly_when_license_suspended();

DROP TRIGGER IF EXISTS trg_readonly_segment_orders ON public.segment_orders;
CREATE TRIGGER trg_readonly_segment_orders
  BEFORE UPDATE ON public.segment_orders
  FOR EACH ROW EXECUTE FUNCTION public.enforce_readonly_when_license_suspended();

DROP TRIGGER IF EXISTS trg_readonly_purchase_orders ON public.purchase_orders;
CREATE TRIGGER trg_readonly_purchase_orders
  BEFORE UPDATE ON public.purchase_orders
  FOR EACH ROW EXECUTE FUNCTION public.enforce_readonly_when_license_suspended();

-- Ajuste de estoque: assert explícito de licença (superadmin mantém
-- bypass; autorização excepcional = administração Nexa/superadmin).
-- Corpo idêntico ao de 202612130002 (38.2), só o assert novo.
CREATE OR REPLACE FUNCTION public.adjust_stock(
  _product uuid,
  _kind text,
  _qty numeric,
  _reason text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _comp uuid := public.current_company_id();
  v_current numeric(14,4);
  v_qty numeric(14,4) := ROUND(COALESCE(_qty, 0), 4);
  v_kind text := lower(trim(COALESCE(_kind, '')));
BEGIN
  IF auth.uid() IS NULL OR _comp IS NULL THEN
    RAISE EXCEPTION 'Empresa não identificada.';
  END IF;
  -- Revisão 2 §5.3: ajuste de estoque é operação nova; com licença
  -- suspensa/vencida só consulta/exportação/reconciliação.
  IF NOT public.is_nexa_superadmin_actor()
     AND NOT public.company_license_can_write(_comp) THEN
    RAISE EXCEPTION 'BLOQUEIO (Revisão 2 §5.3): licença suspensa/vencida — modo somente consulta; ajuste de estoque bloqueado sem autorização excepcional da Nexa.'
      USING ERRCODE = '42501';
  END IF;
  IF NOT public.has_company_permission('can_move_stock') THEN
    RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (38.2): Permissão can_move_stock exigida para movimentar estoque.';
  END IF;
  IF NULLIF(trim(coalesce(_reason, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Informe o motivo da movimentação de estoque.';
  END IF;

  SELECT COALESCE(stock, 0) INTO v_current
  FROM public.products
  WHERE id = _product AND company_id = _comp
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Acesso negado: produto não pertence à sua empresa.';
  END IF;

  PERFORM set_config('nexa.trusted_rpc', 'true', true);

  IF v_kind IN ('in', 'entrada') THEN
    IF v_qty <= 0 THEN RAISE EXCEPTION 'Informe uma quantidade válida.'; END IF;
    PERFORM public.apply_stock_movement_tx(
      _comp, _product, 'adjustment', v_qty, NULL,
      'manual_adjustment', _product::text, NULL, trim(_reason), auth.uid()
    );
  ELSIF v_kind IN ('out', 'saida') THEN
    IF v_qty <= 0 THEN RAISE EXCEPTION 'Informe uma quantidade válida.'; END IF;
    PERFORM public.apply_stock_movement_tx(
      _comp, _product, 'adjustment', -v_qty, NULL,
      'manual_adjustment', _product::text, NULL, trim(_reason), auth.uid()
    );
  ELSIF v_kind IN ('loss', 'perda') THEN
    IF v_qty <= 0 THEN RAISE EXCEPTION 'Informe uma quantidade válida.'; END IF;
    PERFORM public.apply_stock_movement_tx(
      _comp, _product, 'loss', -v_qty, NULL,
      'manual_loss', _product::text, NULL, trim(_reason), auth.uid()
    );
  ELSIF v_kind IN ('damage', 'avaria') THEN
    IF v_qty <= 0 THEN RAISE EXCEPTION 'Informe uma quantidade válida.'; END IF;
    PERFORM public.apply_stock_movement_tx(
      _comp, _product, 'damage', 0, NULL,
      'manual_damage', _product::text, NULL, trim(_reason), auth.uid(),
      false, 0, v_qty
    );
  ELSIF v_kind IN ('adjust', 'ajuste', 'inventory', 'inventario') THEN
    IF v_qty < 0 THEN
      RAISE EXCEPTION 'Estoque não pode ser negativo.';
    END IF;
    IF v_qty = v_current THEN
      RETURN;
    END IF;
    PERFORM public.apply_stock_movement_tx(
      _comp, _product, 'adjustment', v_qty - v_current, NULL,
      'inventory', _product::text, NULL, trim(_reason), auth.uid()
    );
  ELSE
    RAISE EXCEPTION 'Tipo de movimentação inválido: %', _kind;
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.adjust_stock(uuid, text, numeric, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.adjust_stock(uuid, text, numeric, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.adjust_stock(uuid, text, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_stock(uuid, text, numeric, text) TO service_role;
