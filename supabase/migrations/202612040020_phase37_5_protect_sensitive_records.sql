-- ============================================================================
-- FASE 37.5 — BLOQUEIO DE ALTERAÇÕES DIRETAS EM REGISTROS SENSÍVEIS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_trusted_mutation()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF COALESCE(current_setting('nexa.trusted_rpc', true), 'false') = 'true' THEN
    RETURN true;
  END IF;

  IF current_user IN ('postgres', 'supabase_admin') THEN
    RETURN true;
  END IF;

  IF COALESCE(current_setting('request.jwt.claim.role', true), '') = 'service_role' THEN
    RETURN true;
  END IF;

  RETURN false;
END;
$$;

-- 1. VENDAS: bloquear alteração direta de totais, descontos, taxas e status
CREATE OR REPLACE FUNCTION public.guard_sensitive_sale_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF public.is_trusted_mutation() THEN
    RETURN NEW;
  END IF;

  IF NEW.subtotal IS DISTINCT FROM OLD.subtotal
     OR NEW.discount IS DISTINCT FROM OLD.discount
     OR NEW.surcharge IS DISTINCT FROM OLD.surcharge
     OR NEW.surcharge_amount IS DISTINCT FROM OLD.surcharge_amount
     OR NEW.delivery_fee IS DISTINCT FROM OLD.delivery_fee
     OR NEW.service_fee IS DISTINCT FROM OLD.service_fee
     OR NEW.total IS DISTINCT FROM OLD.total
     OR NEW.total_amount IS DISTINCT FROM OLD.total_amount
     OR NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.5): Alteração direta de valores ou status da venda não permitida. Utilize os fluxos autorizados.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_sensitive_sale_mutation ON public.sales;
CREATE TRIGGER trg_guard_sensitive_sale_mutation
  BEFORE UPDATE ON public.sales
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_sensitive_sale_mutation();

-- 2. ESTOQUE: unificar bloqueio em products, product_variants, stock_ledger e stock_movements
CREATE OR REPLACE FUNCTION public.guard_direct_product_stock_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.stock IS DISTINCT FROM OLD.stock
     OR NEW.reserved_stock IS DISTINCT FROM OLD.reserved_stock
     OR NEW.committed_stock IS DISTINCT FROM OLD.committed_stock THEN
    IF NOT public.is_trusted_mutation()
       AND COALESCE(current_setting('nexa.stock_ledger_authorized', true), 'false') <> 'true' THEN
      RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.5): Alteração direta de estoque bloqueada. Utilize apply_stock_movement_tx ou reservas autorizadas.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_direct_variant_stock_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.stock IS DISTINCT FROM OLD.stock THEN
    IF NOT public.is_trusted_mutation()
       AND COALESCE(current_setting('nexa.stock_ledger_authorized', true), 'false') <> 'true' THEN
      RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.5): Alteração direta de estoque de variação bloqueada.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_direct_variant_stock_update ON public.product_variants;
CREATE TRIGGER trg_guard_direct_variant_stock_update
  BEFORE UPDATE ON public.product_variants
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_direct_variant_stock_update();

CREATE OR REPLACE FUNCTION public.guard_immutable_stock_history()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_trusted_mutation() THEN
    RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.5): Registros de movimentação de estoque (%) são imutáveis.', TG_TABLE_NAME;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_immutable_stock_ledger ON public.stock_ledger;
CREATE TRIGGER trg_guard_immutable_stock_ledger
  BEFORE UPDATE OR DELETE ON public.stock_ledger
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_immutable_stock_history();

DROP TRIGGER IF EXISTS trg_guard_immutable_stock_movements ON public.stock_movements;
CREATE TRIGGER trg_guard_immutable_stock_movements
  BEFORE UPDATE OR DELETE ON public.stock_movements
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_immutable_stock_history();

-- 3. PAGAMENTOS: impedir marcação direta como pago/capturado ou edição de valores
CREATE OR REPLACE FUNCTION public.guard_sensitive_payment_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF public.is_trusted_mutation() THEN
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'payment_transactions' THEN
    IF NEW.status IS DISTINCT FROM OLD.status
       OR NEW.gross_amount IS DISTINCT FROM OLD.gross_amount
       OR NEW.net_amount IS DISTINCT FROM OLD.net_amount
       OR NEW.verified_by_provider IS DISTINCT FROM OLD.verified_by_provider THEN
      RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.5): Alteração direta de status ou valor de pagamento não permitida.';
    END IF;
  ELSIF TG_TABLE_NAME = 'financial_entries' THEN
    IF (NEW.paid IS TRUE AND OLD.paid IS DISTINCT FROM TRUE)
       OR NEW.amount IS DISTINCT FROM OLD.amount THEN
      RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.5): Baixa ou alteração direta de lançamento financeiro não permitida.';
    END IF;
  ELSIF TG_TABLE_NAME = 'sale_payments' THEN
    IF NEW.amount IS DISTINCT FROM OLD.amount
       OR NEW.net_amount IS DISTINCT FROM OLD.net_amount
       OR (NEW.reconciled IS TRUE AND OLD.reconciled IS DISTINCT FROM TRUE) THEN
      RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.5): Alteração direta de pagamento de venda não permitida.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_sensitive_payment_tx ON public.payment_transactions;
CREATE TRIGGER trg_guard_sensitive_payment_tx
  BEFORE UPDATE ON public.payment_transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_sensitive_payment_mutation();

DROP TRIGGER IF EXISTS trg_guard_sensitive_financial_entry ON public.financial_entries;
CREATE TRIGGER trg_guard_sensitive_financial_entry
  BEFORE UPDATE ON public.financial_entries
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_sensitive_payment_mutation();

DROP TRIGGER IF EXISTS trg_guard_sensitive_sale_payment ON public.sale_payments;
CREATE TRIGGER trg_guard_sensitive_sale_payment
  BEFORE UPDATE ON public.sale_payments
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_sensitive_payment_mutation();

-- 4. DOCUMENTOS FISCAIS: exigir fluxo autorizado + comprovação SEFAZ para 'authorized'
CREATE OR REPLACE FUNCTION public.enforce_verified_fiscal_authorization()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status
     OR NEW.access_key IS DISTINCT FROM OLD.access_key
     OR NEW.protocol_number IS DISTINCT FROM OLD.protocol_number
     OR NEW.xml_authorized IS DISTINCT FROM OLD.xml_authorized THEN
    IF NOT public.is_trusted_mutation() THEN
      RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.5): Alteração direta de documento fiscal bloqueada. Utilize apply_fiscal_provider_result_tx.';
    END IF;
  END IF;

  IF NEW.status = 'authorized' THEN
    IF NEW.verified_by_sefaz IS DISTINCT FROM true
       OR NEW.authorization_source <> 'provider_sefaz'
       OR NULLIF(TRIM(COALESCE(NEW.protocol_number, '')), '') IS NULL
       OR NULLIF(TRIM(COALESCE(NEW.xml_authorized, '')), '') IS NULL THEN
      RAISE EXCEPTION 'BLOQUEIO FISCAL: Documento não pode ser marcado como authorized sem protocolo e XML verificados pelo provedor fiscal.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 5. CAIXA: proteger saldos de sessão e imutabilidade de movimentações de caixa
CREATE OR REPLACE FUNCTION public.guard_sensitive_cash_session_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF public.is_trusted_mutation() THEN
    RETURN NEW;
  END IF;

  IF NEW.opening_amount IS DISTINCT FROM OLD.opening_amount
     OR NEW.expected_amount IS DISTINCT FROM OLD.expected_amount
     OR NEW.counted_amount IS DISTINCT FROM OLD.counted_amount
     OR NEW.difference_amount IS DISTINCT FROM OLD.difference_amount
     OR NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.5): Alteração direta de saldo ou status do caixa não permitida.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_sensitive_cash_session ON public.cash_sessions;
CREATE TRIGGER trg_guard_sensitive_cash_session
  BEFORE UPDATE ON public.cash_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_sensitive_cash_session_mutation();

CREATE OR REPLACE FUNCTION public.guard_immutable_cash_movements()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_trusted_mutation() THEN
    RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.5): Movimentações de caixa não podem ser alteradas ou excluídas diretamente.';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_immutable_cash_movements ON public.cash_movements;
CREATE TRIGGER trg_guard_immutable_cash_movements
  BEFORE UPDATE OR DELETE ON public.cash_movements
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_immutable_cash_movements();

-- 6. ASSINATURAS: bloquear ativação ou mudança direta de plano/validade
CREATE OR REPLACE FUNCTION public.guard_sensitive_subscription_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF public.is_trusted_mutation() OR public.is_nexapdv_superadmin() THEN
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
     OR NEW.plan_code IS DISTINCT FROM OLD.plan_code
     OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
     OR NEW.grace_until IS DISTINCT FROM OLD.grace_until THEN
    RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.5): Alteração direta de assinatura/plano não permitida.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_sensitive_subscription ON public.saas_subscriptions;
CREATE TRIGGER trg_guard_sensitive_subscription
  BEFORE UPDATE ON public.saas_subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_sensitive_subscription_mutation();

-- 7. FUNCIONÁRIOS: bloquear alteração do próprio cargo e exigir fluxo autorizado
CREATE OR REPLACE FUNCTION public.guard_sensitive_membership_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.user_id = auth.uid() AND (
    NEW.role_id IS DISTINCT FROM OLD.role_id
    OR NEW.role IS DISTINCT FROM OLD.role
    OR NEW.status IS DISTINCT FROM OLD.status
  ) THEN
    RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.5): Usuário não pode alterar o próprio cargo ou status de vínculo.';
  END IF;

  IF NOT public.is_trusted_mutation() THEN
    IF NEW.role_id IS DISTINCT FROM OLD.role_id
       OR NEW.role IS DISTINCT FROM OLD.role
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.company_id IS DISTINCT FROM OLD.company_id THEN
      RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.5): Alteração direta de cargo/vínculo bloqueada. Utilize update_company_member.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_sensitive_membership ON public.user_company_memberships;
CREATE TRIGGER trg_guard_sensitive_membership
  BEFORE UPDATE ON public.user_company_memberships
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_sensitive_membership_mutation();

-- 8. AUDITORIA: imutabilidade estrita (append-only) contra UPDATE e DELETE
CREATE OR REPLACE FUNCTION public.guard_immutable_audit_logs()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user IN ('postgres', 'supabase_admin')
     AND COALESCE(current_setting('nexa.allow_audit_maintenance', true), 'false') = 'true' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.5): Registros de auditoria (%) são imutáveis e não podem ser alterados ou excluídos.', TG_TABLE_NAME;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_immutable_audit_logs ON public.audit_logs;
CREATE TRIGGER trg_guard_immutable_audit_logs
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_immutable_audit_logs();

DROP TRIGGER IF EXISTS trg_guard_immutable_security_logs ON public.security_logs;
CREATE TRIGGER trg_guard_immutable_security_logs
  BEFORE UPDATE OR DELETE ON public.security_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_immutable_audit_logs();

DROP TRIGGER IF EXISTS trg_guard_immutable_superadmin_audit_logs ON public.superadmin_audit_logs;
CREATE TRIGGER trg_guard_immutable_superadmin_audit_logs
  BEFORE UPDATE OR DELETE ON public.superadmin_audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_immutable_audit_logs();

-- 9. RESERVAS: bloquear confirmação ou liberação direta de reservas de estoque
CREATE OR REPLACE FUNCTION public.guard_sensitive_stock_reservation_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF public.is_trusted_mutation() THEN
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
     OR NEW.quantity IS DISTINCT FROM OLD.quantity
     OR NEW.product_id IS DISTINCT FROM OLD.product_id THEN
    RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.5): Confirmação, liberação ou alteração direta de reserva de estoque não permitida.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_sensitive_stock_reservation ON public.stock_reservations;
CREATE TRIGGER trg_guard_sensitive_stock_reservation
  BEFORE UPDATE ON public.stock_reservations
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_sensitive_stock_reservation_mutation();

-- 10. HABILITAR CONTEXTO CONFIÁVEL (nexa.trusted_rpc) NAS RPCs AUTORIZADAS EXISTENTES
DO $$
DECLARE
  v_proc record;
  v_def text;
  v_patched text;
BEGIN
  FOR v_proc IN
    SELECT p.oid, p.proname
    FROM pg_proc p
    JOIN pg_namespace n ON p.pronamespace = n.oid
    WHERE n.nspname = 'public'
      AND p.proname IN (
        'checkout_sale_v2',
        'cancel_sale',
        'process_sale_refund',
        'apply_stock_movement_tx',
        'adjust_stock',
        'record_sale_payments_tx',
        'create_payment_refund_tx',
        'process_verified_pix_webhook_tx',
        'generate_payment_reconciliation',
        'prepare_fiscal_document_tx',
        'apply_fiscal_provider_result_tx',
        'review_cash_session',
        'superadmin_update_subscription',
        'update_company_member',
        'revoke_member_sessions',
        'create_omnichannel_order_tx',
        'transition_omnichannel_order_tx',
        'release_expired_stock_reservations'
      )
  LOOP
    v_def := pg_get_functiondef(v_proc.oid);
    IF position('nexa.trusted_rpc' in v_def) = 0 THEN
      v_patched := regexp_replace(
        v_def,
        'BEGIN\s*\n',
        E'BEGIN\n  PERFORM set_config(''nexa.trusted_rpc'', ''true'', true);\n',
        'i'
      );
      IF v_patched <> v_def THEN
        EXECUTE v_patched;
      END IF;
    END IF;
  END LOOP;
END;
$$;
