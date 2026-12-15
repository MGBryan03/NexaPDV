-- Correções residuais pré-piloto (auditoria 15/12/2026) §4.2 — Unidade 2.
--
-- Feature flags passam a controlar também as OPERAÇÕES no banco, não só
-- menu/rota/serviço: INSERT de operação nova nas tabelas-raiz de cada
-- módulo exige company_feature_enabled (cadeia completa: empresa existe,
-- plano permite, módulo com autorização individual quando parcial/piloto,
-- canal permite, licença permite escrita). Qualquer "não" bloqueia a
-- operação nova com 42501.
--
-- Preservado de propósito (consulta/exportação/reconciliação):
-- - SELECT/exportação não são tocados; company_feature_read_enabled
--   expõe a decisão de leitura (licença suspensa => leitura sim, escrita
--   não) para front e Edge Functions;
-- - venda sincronizada do offline autorizado (synced_from_offline) entra
--   mesmo com licença suspensa (can_sync_offline_pending);
-- - cancelar/estornar pedido omnichannel anterior continua permitido;
-- - service_role (Edge Functions, que checam a política antes: API =
--   nexa_connect + nexacommerce p/ pedido novo, offline-auth = offline,
--   fiscal = negado) e manutenção direta no banco não são barrados aqui;
-- - fiscal é a exceção: INSERT em fiscal_documents é negado para todos,
--   inclusive service_role (só manutenção direta do banco, superusuário
--   fora do alcance de GRANT, como documentado na Unidade 1).
--
-- Pix estático (pix_charges) e lançamentos financeiros gerados pela venda
-- NÃO ganham trigger: são meio de pagamento/efeito do PDV, não operação
-- nova do módulo parcial nexa_payments/financeiro isolado — decisão
-- conservadora registrada para correção do Miguel se quiser diferente.
-- O trigger de guarda de estoque NÃO é alterado.

-- ============================================================================
-- Política única com modo operate/read (mesma lógica de 202612150003;
-- read ignora apenas can_write_operations).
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
  IF v_id = 'nexa_fiscal' THEN
    RETURN false;
  END IF;

  SELECT release_channel, enabled_modules, offline_authorized
    INTO v_channel, v_enabled, v_offline_authorized
    FROM public.companies
   WHERE id = p_company_id;

  IF NOT FOUND THEN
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

CREATE OR REPLACE FUNCTION public.company_feature_enabled(
  p_company_id uuid,
  p_feature text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.company_feature_enabled_mode(p_company_id, p_feature, 'operate');
$$;

REVOKE ALL ON FUNCTION public.company_feature_enabled(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.company_feature_enabled(uuid, text)
  TO authenticated, service_role;

-- Leitura preservada com licença suspensa (consulta/exportação/
-- reconciliação de registros anteriores de módulo que a empresa tinha).
CREATE OR REPLACE FUNCTION public.company_feature_read_enabled(
  p_company_id uuid,
  p_feature text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.company_feature_enabled_mode(p_company_id, p_feature, 'read');
$$;

REVOKE ALL ON FUNCTION public.company_feature_read_enabled(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.company_feature_read_enabled(uuid, text)
  TO authenticated, service_role;

COMMENT ON FUNCTION public.company_feature_read_enabled(uuid, text) IS
  'Pré-piloto 4.2: consulta/exportação/reconciliação permitidas mesmo com licença suspensa, para módulo que a empresa tinha habilitado. Fiscal: sempre false.';

-- ============================================================================
-- Assert + triggers de operação nova.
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
  -- Fiscal negado para todos (inclusive service_role); só manutenção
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

CREATE OR REPLACE FUNCTION public.enforce_company_feature_on_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row jsonb := to_jsonb(NEW);
BEGIN
  -- Sincronização de venda offline já realizada: reconciliação preservada.
  IF TG_TABLE_NAME = 'sales'
     AND coalesce((v_row ->> 'synced_from_offline')::boolean, false) THEN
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

-- Avançar pedido omnichannel é operação nova; cancelar/estornar é
-- reconciliação de registro anterior e continua permitido.
CREATE OR REPLACE FUNCTION public.enforce_nexacommerce_on_order_advance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.order_status IS DISTINCT FROM OLD.order_status
     AND NEW.order_status NOT IN ('cancelled', 'refunded') THEN
    PERFORM public.assert_company_feature(NEW.company_id, 'nexacommerce');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_feature_gate_sales ON public.sales;
CREATE TRIGGER trg_feature_gate_sales
  BEFORE INSERT ON public.sales
  FOR EACH ROW EXECUTE FUNCTION public.enforce_company_feature_on_insert('pdv');

DROP TRIGGER IF EXISTS trg_feature_gate_products ON public.products;
CREATE TRIGGER trg_feature_gate_products
  BEFORE INSERT ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.enforce_company_feature_on_insert('estoque');

DROP TRIGGER IF EXISTS trg_feature_gate_purchase_orders ON public.purchase_orders;
CREATE TRIGGER trg_feature_gate_purchase_orders
  BEFORE INSERT ON public.purchase_orders
  FOR EACH ROW EXECUTE FUNCTION public.enforce_company_feature_on_insert('compras');

DROP TRIGGER IF EXISTS trg_feature_gate_customers ON public.customers;
CREATE TRIGGER trg_feature_gate_customers
  BEFORE INSERT ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.enforce_company_feature_on_insert('crm');

DROP TRIGGER IF EXISTS trg_feature_gate_cash_sessions ON public.cash_sessions;
CREATE TRIGGER trg_feature_gate_cash_sessions
  BEFORE INSERT ON public.cash_sessions
  FOR EACH ROW EXECUTE FUNCTION public.enforce_company_feature_on_insert('caixa');

DROP TRIGGER IF EXISTS trg_feature_gate_segment_orders ON public.segment_orders;
CREATE TRIGGER trg_feature_gate_segment_orders
  BEFORE INSERT ON public.segment_orders
  FOR EACH ROW EXECUTE FUNCTION public.enforce_company_feature_on_insert('operacoes');

DROP TRIGGER IF EXISTS trg_feature_gate_omnichannel_orders ON public.omnichannel_orders;
CREATE TRIGGER trg_feature_gate_omnichannel_orders
  BEFORE INSERT ON public.omnichannel_orders
  FOR EACH ROW EXECUTE FUNCTION public.enforce_company_feature_on_insert('nexacommerce');

DROP TRIGGER IF EXISTS trg_feature_gate_omnichannel_advance ON public.omnichannel_orders;
CREATE TRIGGER trg_feature_gate_omnichannel_advance
  BEFORE UPDATE OF order_status ON public.omnichannel_orders
  FOR EACH ROW EXECUTE FUNCTION public.enforce_nexacommerce_on_order_advance();

DROP TRIGGER IF EXISTS trg_feature_gate_api_keys ON public.api_keys;
CREATE TRIGGER trg_feature_gate_api_keys
  BEFORE INSERT ON public.api_keys
  FOR EACH ROW EXECUTE FUNCTION public.enforce_company_feature_on_insert('nexa_connect');

DROP TRIGGER IF EXISTS trg_feature_gate_webhook_endpoints ON public.webhook_endpoints;
CREATE TRIGGER trg_feature_gate_webhook_endpoints
  BEFORE INSERT ON public.webhook_endpoints
  FOR EACH ROW EXECUTE FUNCTION public.enforce_company_feature_on_insert('nexa_connect');

DROP TRIGGER IF EXISTS trg_feature_gate_integration_connections ON public.integration_connections;
CREATE TRIGGER trg_feature_gate_integration_connections
  BEFORE INSERT ON public.integration_connections
  FOR EACH ROW EXECUTE FUNCTION public.enforce_company_feature_on_insert('nexa_connect');

DROP TRIGGER IF EXISTS trg_feature_gate_fiscal_documents ON public.fiscal_documents;
CREATE TRIGGER trg_feature_gate_fiscal_documents
  BEFORE INSERT ON public.fiscal_documents
  FOR EACH ROW EXECUTE FUNCTION public.enforce_company_feature_on_insert('nexa_fiscal');
