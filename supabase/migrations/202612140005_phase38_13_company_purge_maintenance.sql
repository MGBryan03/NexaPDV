-- ============================================================================
-- FASE 38.13 — EXPURGO OFICIAL E AUDITÁVEL DE EMPRESA (manutenção)
--
-- Histórico comercial e auditoria continuam imutáveis no uso normal.
-- A única exceção é public.purge_company_tx(), executável apenas por
-- postgres/supabase_admin/service_role. Ela registra o expurgo em
-- superadmin_audit_logs ANTES de apagar e liga, só na transação, o GUC
-- nexa.allow_company_purge com o UUID exato da empresa. Os guards só
-- liberam DELETE quando papel privilegiado + GUC exato + linha daquela
-- empresa coincidem; UPDATE nunca é liberado por este caminho.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.company_purge_delete_authorized(p_company_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT p_company_id IS NOT NULL
     AND current_user IN ('postgres', 'supabase_admin', 'service_role')
     AND COALESCE(current_setting('nexa.allow_company_purge', true), '')
         = p_company_id::text;
$$;

COMMENT ON FUNCTION public.company_purge_delete_authorized(uuid) IS
  'Uso interno dos guards: true somente para DELETE de manutenção da empresa exata indicada no GUC transacional, por papel privilegiado.';

-- Registros permanentes (sales, stock_movements). stock_movements não tem
-- company_id: resolve a empresa pelo produto (ou pela venda, se houver).
CREATE OR REPLACE FUNCTION public.prevent_permanent_record_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_company_id uuid := NULLIF(to_jsonb(OLD) ->> 'company_id', '')::uuid;
BEGIN
  IF v_company_id IS NULL AND TG_TABLE_NAME = 'stock_movements' THEN
    SELECT p.company_id INTO v_company_id
      FROM public.products p
     WHERE p.id = NULLIF(to_jsonb(OLD) ->> 'product_id', '')::uuid;
    IF v_company_id IS NULL THEN
      SELECT s.company_id INTO v_company_id
        FROM public.sales s
       WHERE s.id = NULLIF(to_jsonb(OLD) ->> 'sale_id', '')::uuid;
    END IF;
  END IF;

  IF TG_OP = 'DELETE' AND public.company_purge_delete_authorized(v_company_id) THEN
    RETURN OLD;
  END IF;

  RAISE EXCEPTION 'Registro permanente: exclusão não permitida. Utilize o cancelamento.';
END;
$$;

-- Auditoria append-only. superadmin_audit_logs nunca entra no expurgo:
-- é onde o próprio registro do expurgo sobrevive.
CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_company_id uuid := NULLIF(to_jsonb(OLD) ->> 'company_id', '')::uuid;
BEGIN
  IF TG_OP = 'DELETE'
     AND TG_TABLE_NAME <> 'superadmin_audit_logs'
     AND public.company_purge_delete_authorized(v_company_id) THEN
    RETURN OLD;
  END IF;

  RAISE EXCEPTION 'Registros de auditoria são imutáveis (append-only) e protegidos por política de integridade.';
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_immutable_audit_logs()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_company_id uuid := NULLIF(to_jsonb(OLD) ->> 'company_id', '')::uuid;
BEGIN
  IF TG_OP = 'DELETE'
     AND TG_TABLE_NAME <> 'superadmin_audit_logs'
     AND public.company_purge_delete_authorized(v_company_id) THEN
    RETURN OLD;
  END IF;

  RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.5): Registros de auditoria (%) são imutáveis e não podem ser alterados ou excluídos.', TG_TABLE_NAME;
END;
$$;

-- Produto/fornecedor/cliente/perfil com histórico: só o expurgo oficial
-- da própria empresa libera; fora dele, a regra de desativar permanece.
CREATE OR REPLACE FUNCTION public.prevent_delete_with_commercial_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_has_history boolean := false;
  v_company_id uuid := NULLIF(to_jsonb(OLD) ->> 'company_id', '')::uuid;
BEGIN
  IF public.company_purge_delete_authorized(v_company_id) THEN
    RETURN OLD;
  END IF;

  IF TG_TABLE_NAME = 'products' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.sale_items WHERE product_id = OLD.id
      UNION ALL
      SELECT 1 FROM public.stock_movements WHERE product_id = OLD.id
    ) INTO v_has_history;

    IF NOT v_has_history AND to_regclass('public.purchase_order_items') IS NOT NULL THEN
      EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.purchase_order_items WHERE product_id = $1)'
         INTO v_has_history USING OLD.id;
    END IF;

    IF v_has_history THEN
      RAISE EXCEPTION 'Operação bloqueada: este produto possui histórico comercial/estoque. Desative-o (active = false) em vez de excluir.';
    END IF;

  ELSIF TG_TABLE_NAME = 'suppliers' THEN
    IF to_regclass('public.purchase_orders') IS NOT NULL THEN
      EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.purchase_orders WHERE supplier_id = $1)'
         INTO v_has_history USING OLD.id;
    END IF;

    IF v_has_history THEN
      RAISE EXCEPTION 'Operação bloqueada: este fornecedor possui compras registradas. Desative-o (active = false) em vez de excluir.';
    END IF;

  ELSIF TG_TABLE_NAME = 'customers' THEN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'sales' AND column_name = 'customer_id'
    ) THEN
      EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.sales WHERE customer_id = $1)'
         INTO v_has_history USING OLD.id;
    END IF;

    IF v_has_history THEN
      RAISE EXCEPTION 'Operação bloqueada: este cliente possui vendas registradas. Desative-o (active = false) em vez de excluir.';
    END IF;

  ELSIF TG_TABLE_NAME = 'user_profiles' THEN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'sales' AND column_name = 'operator_id'
    ) THEN
      EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.sales WHERE operator_id = $1)'
         INTO v_has_history USING OLD.id;
    END IF;

    IF NOT v_has_history AND to_regclass('public.cash_sessions') IS NOT NULL THEN
      EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.cash_sessions WHERE opened_by = $1 OR closed_by = $1)'
         INTO v_has_history USING OLD.id;
    END IF;

    IF v_has_history THEN
      RAISE EXCEPTION 'Operação bloqueada: este funcionário possui vendas ou sessões de caixa vinculadas. Desative-o (status = ''inativo'') em vez de excluir.';
    END IF;
  END IF;

  RETURN OLD;
END;
$fn$;

-- Guards de ledger/caixa/estoque/recebimento/fiscal e licença: DELETE do
-- expurgo oficial da própria empresa passa; todo o resto, como antes.
CREATE OR REPLACE FUNCTION public.guard_financial_ledger_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'DELETE'
     AND public.company_purge_delete_authorized(
           NULLIF(to_jsonb(OLD) ->> 'company_id', '')::uuid) THEN
    RETURN OLD;
  END IF;
  IF public.is_trusted_mutation() THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  RAISE EXCEPTION 'BLOQUEIO (38.16): Ledger/transferência/baixa só pelas RPCs financeiras.';
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_cash_movement_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'DELETE'
     AND public.company_purge_delete_authorized(
           NULLIF(to_jsonb(OLD) ->> 'company_id', '')::uuid) THEN
    RETURN OLD;
  END IF;
  IF public.is_trusted_mutation() THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  RAISE EXCEPTION 'BLOQUEIO (38.14): Movimento de gaveta só pelas RPCs de caixa/reversão/baixa.';
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_immutable_cash_movements()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE'
     AND public.company_purge_delete_authorized(
           NULLIF(to_jsonb(OLD) ->> 'company_id', '')::uuid) THEN
    RETURN OLD;
  END IF;
  IF NOT public.is_trusted_mutation() THEN
    RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.5): Movimentações de caixa não podem ser alteradas ou excluídas diretamente.';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_immutable_stock_history()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_company_id uuid := NULLIF(to_jsonb(OLD) ->> 'company_id', '')::uuid;
BEGIN
  IF v_company_id IS NULL AND TG_TABLE_NAME = 'stock_movements' THEN
    SELECT p.company_id INTO v_company_id
      FROM public.products p
     WHERE p.id = NULLIF(to_jsonb(OLD) ->> 'product_id', '')::uuid;
  END IF;
  IF TG_OP = 'DELETE' AND public.company_purge_delete_authorized(v_company_id) THEN
    RETURN OLD;
  END IF;
  IF NOT public.is_trusted_mutation() THEN
    RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.5): Registros de movimentação de estoque (%) são imutáveis.', TG_TABLE_NAME;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_purchase_receipt_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'DELETE'
     AND public.company_purge_delete_authorized(
           NULLIF(to_jsonb(OLD) ->> 'company_id', '')::uuid) THEN
    RETURN OLD;
  END IF;
  IF public.is_trusted_mutation() THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  RAISE EXCEPTION 'BLOQUEIO (38.7): Recebimento de compra só é registrado por receive_purchase_order_tx.';
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_fiscal_providers_direct_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE'
     AND public.company_purge_delete_authorized(
           NULLIF(to_jsonb(OLD) ->> 'company_id', '')::uuid) THEN
    RETURN OLD;
  END IF;
  IF public.is_trusted_mutation() THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'BLOQUEIO FISCAL (38.19): fiscal_providers só muda via RPC guardada de configuração.';
END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_active_license_for_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_company_id uuid;
  v_state jsonb;
  v_is_offline_sync boolean := false;
BEGIN
  IF TG_OP = 'DELETE'
     AND public.company_purge_delete_authorized(
           NULLIF(to_jsonb(OLD) ->> 'company_id', '')::uuid) THEN
    RETURN OLD;
  END IF;

  IF public.is_nexa_admin() OR auth.role() = 'service_role' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  v_company_id := COALESCE(
    NULLIF(to_jsonb(NEW) ->> 'company_id', '')::uuid,
    NULLIF(to_jsonb(OLD) ->> 'company_id', '')::uuid
  );

  IF v_company_id IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_TABLE_NAME = 'sales' AND TG_OP = 'INSERT' THEN
    IF coalesce((to_jsonb(NEW) ->> 'synced_from_offline')::boolean, false) = true
       OR NULLIF(to_jsonb(NEW) ->> 'client_operation_id', '') IS NOT NULL THEN
      v_is_offline_sync := true;
    END IF;
  ELSIF TG_TABLE_NAME = 'sale_items' AND TG_OP = 'INSERT' THEN
    IF EXISTS (
      SELECT 1 FROM public.sales s
      WHERE s.id = (to_jsonb(NEW) ->> 'sale_id')::uuid
        AND (s.synced_from_offline = true OR s.client_operation_id IS NOT NULL)
    ) THEN
      v_is_offline_sync := true;
    END IF;
  END IF;

  IF v_is_offline_sync THEN
    RETURN NEW;
  END IF;

  v_state := public.get_company_license_state(v_company_id);
  IF NOT coalesce((v_state ->> 'can_write_operations')::boolean, false) THEN
    RAISE EXCEPTION 'Licença %: novas operações estão bloqueadas. Seus dados estão preservados para consulta e exportação; regularize a assinatura para reativar.',
      coalesce(v_state ->> 'effective_status', 'suspensa');
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

-- ============================================================================
-- Função oficial de expurgo.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.purge_company_tx(
  p_company_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_company_name text;
  v_counts jsonb := '{}'::jsonb;
  v_total bigint := 0;
  v_table text;
  v_column text;
  v_count bigint;
  v_remaining text[];
  v_progress boolean;
  v_audit_id uuid;
  v_actor_role text := COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    session_user::text
  );
BEGIN
  IF session_user NOT IN ('postgres', 'supabase_admin', 'service_role')
     AND NOT (session_user = 'authenticator' AND v_actor_role = 'service_role') THEN
    RAISE EXCEPTION 'Expurgo de empresa restrito a manutenção (postgres/service_role).'
      USING ERRCODE = '42501';
  END IF;

  IF p_company_id IS NULL OR COALESCE(btrim(p_reason), '') = '' THEN
    RAISE EXCEPTION 'Expurgo exige company_id e motivo não vazio.';
  END IF;

  SELECT name INTO v_company_name
    FROM public.companies
   WHERE id = p_company_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Empresa % não encontrada para expurgo.', p_company_id
      USING ERRCODE = 'P0002';
  END IF;

  -- Contagens prévias: tabelas filhas sem company_id + todas as tabelas
  -- públicas com company_id (e target_company_id, exceto a auditoria de
  -- plataforma, que sobrevive).
  FOR v_table, v_column IN
    SELECT 'sale_refund_items', 'refund_id'
    UNION ALL SELECT 'sale_items', 'sale_id'
    UNION ALL SELECT 'stock_movements', 'product_id'
    UNION ALL SELECT 'api_rate_limit_buckets', 'api_key_id'
  LOOP
    IF to_regclass('public.' || v_table) IS NULL THEN
      CONTINUE;
    END IF;
    IF v_table = 'sale_refund_items' THEN
      SELECT count(*) INTO v_count
        FROM public.sale_refund_items i
        JOIN public.sale_refunds r ON r.id = i.refund_id
       WHERE r.company_id = p_company_id;
    ELSIF v_table = 'sale_items' THEN
      SELECT count(*) INTO v_count
        FROM public.sale_items i
        JOIN public.sales s ON s.id = i.sale_id
       WHERE s.company_id = p_company_id;
    ELSIF v_table = 'stock_movements' THEN
      SELECT count(*) INTO v_count
        FROM public.stock_movements m
        JOIN public.products p ON p.id = m.product_id
       WHERE p.company_id = p_company_id;
    ELSE
      SELECT count(*) INTO v_count
        FROM public.api_rate_limit_buckets b
        JOIN public.api_keys k ON k.id = b.api_key_id
       WHERE k.company_id = p_company_id;
    END IF;
    IF v_count > 0 THEN
      v_counts := v_counts || jsonb_build_object(v_table, v_count);
      v_total := v_total + v_count;
    END IF;
  END LOOP;

  FOR v_table, v_column IN
    SELECT c.table_name, c.column_name
      FROM information_schema.columns c
      JOIN information_schema.tables t
        ON t.table_schema = c.table_schema AND t.table_name = c.table_name
     WHERE c.table_schema = 'public'
       AND t.table_type = 'BASE TABLE'
       AND c.column_name IN ('company_id', 'target_company_id')
       AND c.table_name <> 'superadmin_audit_logs'
     ORDER BY c.table_name
  LOOP
    EXECUTE format('SELECT count(*) FROM public.%I WHERE %I = $1', v_table, v_column)
      INTO v_count USING p_company_id;
    IF v_count > 0 THEN
      v_counts := v_counts || jsonb_build_object(v_table, v_count);
      v_total := v_total + v_count;
    END IF;
  END LOOP;

  -- Registro ANTES de apagar, em auditoria de plataforma que sobrevive
  -- (target_company_id vira NULL no delete da empresa; o metadata guarda
  -- id, nome, motivo e contagens).
  INSERT INTO public.superadmin_audit_logs (
    admin_user_id, admin_email, target_company_id, action, justification, metadata
  ) VALUES (
    COALESCE(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid),
    COALESCE(
      NULLIF(auth.jwt() ->> 'email', ''),
      session_user::text || '@nexa.local'
    ),
    p_company_id,
    'company_purge',
    p_reason,
    jsonb_build_object(
      'company_id', p_company_id,
      'company_name', v_company_name,
      'reason', p_reason,
      'actor_session_user', session_user::text,
      'actor_role', v_actor_role,
      'counts_by_table', v_counts,
      'total_rows', v_total,
      'purged_at', now()
    )
  )
  RETURNING id INTO v_audit_id;

  -- GUC escopado à empresa exata, só nesta transação.
  PERFORM set_config('nexa.allow_company_purge', p_company_id::text, true);

  -- Filhas sem company_id primeiro.
  DELETE FROM public.sale_refund_items i
   USING public.sale_refunds r
   WHERE r.id = i.refund_id AND r.company_id = p_company_id;
  DELETE FROM public.sale_items i
   USING public.sales s
   WHERE s.id = i.sale_id AND s.company_id = p_company_id;
  DELETE FROM public.stock_movements m
   USING public.products p
   WHERE p.id = m.product_id AND p.company_id = p_company_id;
  IF to_regclass('public.api_rate_limit_buckets') IS NOT NULL THEN
    DELETE FROM public.api_rate_limit_buckets b
     USING public.api_keys k
     WHERE k.id = b.api_key_id AND k.company_id = p_company_id;
  END IF;

  -- Tabelas com company_id/target_company_id em passes até esvaziar:
  -- FK entre tabelas da mesma empresa pode exigir ordem; cada passe
  -- remove o que já está livre e adia o restante.
  SELECT array_agg(c.table_name || ':' || c.column_name ORDER BY c.table_name)
    INTO v_remaining
    FROM information_schema.columns c
    JOIN information_schema.tables t
      ON t.table_schema = c.table_schema AND t.table_name = c.table_name
   WHERE c.table_schema = 'public'
     AND t.table_type = 'BASE TABLE'
     AND c.column_name IN ('company_id', 'target_company_id')
     AND c.table_name <> 'superadmin_audit_logs';

  LOOP
    EXIT WHEN v_remaining IS NULL OR cardinality(v_remaining) = 0;
    v_progress := false;
    DECLARE
      v_next text[] := '{}';
      v_item text;
    BEGIN
      FOREACH v_item IN ARRAY v_remaining LOOP
        v_table := split_part(v_item, ':', 1);
        v_column := split_part(v_item, ':', 2);
        BEGIN
          EXECUTE format('DELETE FROM public.%I WHERE %I = $1', v_table, v_column)
            USING p_company_id;
          v_progress := true;
        EXCEPTION WHEN foreign_key_violation OR restrict_violation THEN
          v_next := array_append(v_next, v_item);
        END;
      END LOOP;
      v_remaining := v_next;
    END;
    IF NOT v_progress THEN
      RAISE EXCEPTION 'Expurgo bloqueado por FK circular entre tabelas da empresa %: %',
        p_company_id, v_remaining;
    END IF;
  END LOOP;

  DELETE FROM public.companies WHERE id = p_company_id;

  PERFORM set_config('nexa.allow_company_purge', '', true);

  RETURN jsonb_build_object(
    'ok', true,
    'company_id', p_company_id,
    'company_name', v_company_name,
    'audit_log_id', v_audit_id,
    'counts_by_table', v_counts,
    'total_rows', v_total
  );
END;
$$;

COMMENT ON FUNCTION public.purge_company_tx(uuid, text) IS
  'Expurgo oficial e auditável de uma empresa (manutenção postgres/service_role). Registra em superadmin_audit_logs antes de apagar. Não remove auth.users.';

REVOKE ALL ON FUNCTION public.purge_company_tx(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_company_tx(uuid, text) TO service_role;
