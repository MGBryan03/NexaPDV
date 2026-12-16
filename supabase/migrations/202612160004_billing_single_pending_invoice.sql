-- Cobrança/upgrade (16/12/2026, prints do Miguel): empresa com 4
-- faturas pendentes simultâneas (Pro/Business/Enterprise e o legado
-- Profissional R$ 89,90), fila "Pagamentos PIX" do Superadmin em 0,
-- anual exibido como mensalidade e aprovação sem auditoria.
--
-- Causas encontradas:
-- 1. requestPlanChangeAndGenerateInvoice inseria direto em
--    saas_invoices (policy inv_insert_pending_own só exigia empresa +
--    status pending): sem cancelar a anterior, sem ciclo gravado
--    (a tabela nem tinha billing_cycle) e com valor calculado no
--    cliente — adulterável (final_amount qualquer).
-- 2. listPendingSaasInvoices selecionava billing_cycle inexistente:
--    a query errava e a fila exibia 0. A aprovação era update direto
--    do cliente: saas_subscriptions não tem policy de UPDATE, então
--    a baixa da assinatura era no-op silencioso (0 linhas), sem
--    justificativa/auditoria e sem idempotência (reaprovar estendia
--    de novo). Cupom/auto-renew idem: update direto sem policy.
-- 3. Anual cobrava 10x mensal (correto) mas sem gravar o ciclo a
--    aprovação liberava só 30 dias pelo ciclo da assinatura.
--
-- Correção: toda escrita de cobrança passa por RPC SECURITY DEFINER
-- transacional que recalcula preço do catálogo (saas_plans, cards =
-- fonte da verdade), mantém UMA fatura aberta por empresa (índice
-- único parcial + cancelamento auditado da anterior), fila e revisão
-- só para platform_staff nexa_admin com justificativa obrigatória e
-- aprovação idempotente. Plano atual nunca muda enquanto a fatura
-- aguarda: só muda na aprovação (ou no vencimento/tolerância da
-- máquina de estados existente). Downgrade aprovado agenda a troca
-- para o fim do ciclo pago, sem perda nem corte imediato.

-- ---------------------------------------------------------------------
-- 1. Schema: ciclo/kind/cupom/revisão na fatura; downgrade agendado.
-- ---------------------------------------------------------------------
ALTER TABLE public.saas_invoices
  ADD COLUMN IF NOT EXISTS billing_cycle text NOT NULL DEFAULT 'monthly',
  ADD COLUMN IF NOT EXISTS kind text,
  ADD COLUMN IF NOT EXISTS previous_plan_code text,
  ADD COLUMN IF NOT EXISTS coupon_code text,
  ADD COLUMN IF NOT EXISTS customer_note text,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancelled_reason text,
  ADD COLUMN IF NOT EXISTS superseded_by uuid,
  ADD COLUMN IF NOT EXISTS reviewed_by uuid,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS review_justification text;

ALTER TABLE public.saas_subscriptions
  ADD COLUMN IF NOT EXISTS scheduled_plan_code text,
  ADD COLUMN IF NOT EXISTS scheduled_plan_effective_at timestamptz;

-- Catálogo canônico dos cards (preços oficiais 16/12/2026); plano
-- legado fora dos cards (ex.: profissional) sai de venda, histórico
-- de faturas pagas dele é preservado como está.
UPDATE public.saas_plans SET monthly_price = 100.00, active = true  WHERE code = 'essencial';
UPDATE public.saas_plans SET monthly_price = 159.90, active = true  WHERE code = 'pro';
UPDATE public.saas_plans SET monthly_price = 229.90, active = true  WHERE code = 'business';
UPDATE public.saas_plans SET monthly_price = 349.90, active = true  WHERE code = 'enterprise';
UPDATE public.saas_plans SET active = false
 WHERE code NOT IN ('essencial', 'pro', 'business', 'enterprise');

-- Auditoria append-only de eventos da fatura (geração, substituição,
-- expiração, comprovante, aprovação/recusa/cancelamento).
CREATE TABLE IF NOT EXISTS public.saas_invoice_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES public.saas_invoices(id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  actor_user_id uuid,
  actor_email text,
  event text NOT NULL,
  justification text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.saas_invoice_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "saas_invoice_events_select" ON public.saas_invoice_events;
CREATE POLICY "saas_invoice_events_select" ON public.saas_invoice_events
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id() OR public.is_nexa_admin());
-- Sem policy de INSERT/UPDATE/DELETE: só as RPCs (definer) escrevem.
GRANT SELECT ON public.saas_invoice_events TO authenticated;

-- Rank dos planos dos cards para classificar upgrade/downgrade.
CREATE OR REPLACE FUNCTION public.billing_plan_rank(_code text)
RETURNS integer LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE lower(trim(coalesce(_code, '')))
    WHEN 'essencial' THEN 1 WHEN 'pro' THEN 2
    WHEN 'business' THEN 3 WHEN 'enterprise' THEN 4 ELSE 0 END;
$$;
REVOKE ALL ON FUNCTION public.billing_plan_rank(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.billing_plan_rank(text) TO authenticated, service_role;

-- ---------------------------------------------------------------------
-- 2. Normalização dos dados existentes (dev): status legado, kind e
--    UMA fatura aberta por empresa — fica a mais recente, as demais
--    são canceladas com motivo/auditoria. Histórico pago intocado.
-- ---------------------------------------------------------------------
UPDATE public.saas_invoices SET status = 'pending' WHERE status = 'awaiting_approval';

UPDATE public.saas_invoices i SET
  previous_plan_code = coalesce(i.previous_plan_code, s.plan_code),
  kind = coalesce(i.kind, CASE
    WHEN s.plan_code IS NULL THEN 'activation'
    WHEN i.plan_code = s.plan_code THEN 'renewal'
    WHEN public.billing_plan_rank(i.plan_code) > public.billing_plan_rank(s.plan_code) THEN 'upgrade'
    WHEN public.billing_plan_rank(i.plan_code) BETWEEN 1 AND 3
     AND public.billing_plan_rank(i.plan_code) < public.billing_plan_rank(s.plan_code) THEN 'downgrade'
    ELSE 'plan_change' END)
FROM public.saas_subscriptions s
WHERE s.company_id = i.company_id;

DO $$
DECLARE v_row record;
BEGIN
  FOR v_row IN
    SELECT i.id, i.company_id, i.plan_code, i.status,
           first_value(i.id) OVER w AS kept_id
      FROM public.saas_invoices i
     WHERE i.status IN ('pending', 'overdue')
    WINDOW w AS (PARTITION BY i.company_id ORDER BY i.created_at DESC, i.id DESC)
  LOOP
    IF v_row.id <> v_row.kept_id THEN
      UPDATE public.saas_invoices SET
        status = 'cancelled', cancelled_at = now(),
        cancelled_reason = 'Cancelada na normalização de 16/12/2026: só a fatura pendente mais recente da empresa permanece válida.',
        superseded_by = v_row.kept_id
      WHERE id = v_row.id;
      INSERT INTO public.saas_invoice_events (invoice_id, company_id, event, justification, metadata)
      VALUES (v_row.id, v_row.company_id, 'cancelled_superseded',
              'Normalização 16/12/2026: uma fatura pendente por empresa.',
              jsonb_build_object('previous_status', v_row.status, 'plan_code', v_row.plan_code,
                                 'superseded_by', v_row.kept_id, 'source', 'migration_202612160004'));
    END IF;
  END LOOP;
END $$;

-- Garantia no banco: nunca duas faturas abertas da mesma empresa,
-- nem por escrita direta futura nem por concorrência.
CREATE UNIQUE INDEX IF NOT EXISTS uq_saas_invoices_one_open_per_company
  ON public.saas_invoices (company_id)
  WHERE status IN ('pending', 'overdue');

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conname = 'saas_invoices_status_canonical'
                    AND conrelid = 'public.saas_invoices'::regclass) THEN
    ALTER TABLE public.saas_invoices ADD CONSTRAINT saas_invoices_status_canonical
      CHECK (status IN ('pending', 'overdue', 'paid', 'refunded', 'cancelled', 'rejected'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conname = 'saas_invoices_billing_cycle_canonical'
                    AND conrelid = 'public.saas_invoices'::regclass) THEN
    ALTER TABLE public.saas_invoices ADD CONSTRAINT saas_invoices_billing_cycle_canonical
      CHECK (billing_cycle IN ('monthly', 'yearly'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conname = 'saas_invoices_amounts_nonnegative'
                    AND conrelid = 'public.saas_invoices'::regclass) THEN
    ALTER TABLE public.saas_invoices ADD CONSTRAINT saas_invoices_amounts_nonnegative
      CHECK (amount >= 0 AND discount_amount >= 0 AND final_amount >= 0
             AND discount_amount <= amount);
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- 3. RLS: escrita de cobrança só via RPC. Leitura da própria empresa
--    ou do nexa_admin. Cupons não são mais listáveis pelo cliente
--    (validação só pela RPC, sem vazar códigos). Configuração PIX e
--    planos: escrita só nexa_admin (antes não havia policy e salvar
--    pelo painel falhava/no-op).
-- ---------------------------------------------------------------------
DROP POLICY IF EXISTS "inv_insert_pending_own" ON public.saas_invoices;
DROP POLICY IF EXISTS "inv_admin_update_delete" ON public.saas_invoices;
DROP POLICY IF EXISTS "inv_select_own_or_admin" ON public.saas_invoices;
CREATE POLICY "inv_select_own_or_admin" ON public.saas_invoices
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id() OR public.is_nexa_admin());

DROP POLICY IF EXISTS "saas_coupons_read_auth" ON public.saas_coupons;

DROP POLICY IF EXISTS "billing_settings_admin_write" ON public.saas_billing_settings;
CREATE POLICY "billing_settings_admin_write" ON public.saas_billing_settings
  FOR ALL TO authenticated
  USING (public.is_nexa_admin()) WITH CHECK (public.is_nexa_admin());

DROP POLICY IF EXISTS "saas_plans_admin_write" ON public.saas_plans;
CREATE POLICY "saas_plans_admin_write" ON public.saas_plans
  FOR INSERT TO authenticated WITH CHECK (public.is_nexa_admin());
DROP POLICY IF EXISTS "saas_plans_admin_update" ON public.saas_plans;
CREATE POLICY "saas_plans_admin_update" ON public.saas_plans
  FOR UPDATE TO authenticated
  USING (public.is_nexa_admin()) WITH CHECK (public.is_nexa_admin());

-- Guard da assinatura reconhece as RPCs de cobrança (flag transacional
-- posta só depois da validação de quem chama; PostgREST não expõe
-- set_config ao cliente) e protege o downgrade agendado.
CREATE OR REPLACE FUNCTION public.guard_sensitive_subscription_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF (public.is_trusted_mutation() AND auth.uid() IS NULL)
     OR coalesce(current_setting('nexa.billing_rpc', true), 'false') = 'true'
     OR public.is_nexapdv_superadmin()
     OR public.is_nexa_commercial_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.company_id IS DISTINCT FROM OLD.company_id
     OR NEW.status IS DISTINCT FROM OLD.status
     OR NEW.plan_code IS DISTINCT FROM OLD.plan_code
     OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
     OR NEW.grace_until IS DISTINCT FROM OLD.grace_until
     OR NEW.trial_ends_at IS DISTINCT FROM OLD.trial_ends_at
     OR NEW.discount_percent IS DISTINCT FROM OLD.discount_percent
     OR NEW.applied_coupon IS DISTINCT FROM OLD.applied_coupon
     OR NEW.billing_cycle IS DISTINCT FROM OLD.billing_cycle
     OR NEW.auto_renew IS DISTINCT FROM OLD.auto_renew
     OR NEW.scheduled_plan_code IS DISTINCT FROM OLD.scheduled_plan_code
     OR NEW.scheduled_plan_effective_at IS DISTINCT FROM OLD.scheduled_plan_effective_at
     OR NEW.gateway_customer_id IS DISTINCT FROM OLD.gateway_customer_id
     OR NEW.gateway_subscription_id IS DISTINCT FROM OLD.gateway_subscription_id THEN
    RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.5/pré-piloto 4.1): Alteração direta de assinatura/plano/licenciamento não permitida; somente a administração Nexa.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------
-- 4. Helpers internos (sem EXECUTE para authenticated).
-- ---------------------------------------------------------------------
-- Libera o cupom de uma fatura que não será paga (cancelada/recusada/
-- expirada/substituída): o uso volta a ficar disponível.
CREATE OR REPLACE FUNCTION public.billing_release_coupon(_invoice_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_code text;
BEGIN
  SELECT coupon_code INTO v_code FROM public.saas_invoices WHERE id = _invoice_id;
  IF v_code IS NOT NULL THEN
    UPDATE public.saas_coupons
       SET used_count = greatest(0, used_count - 1)
     WHERE code = v_code;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.billing_release_coupon(uuid) FROM PUBLIC, anon, authenticated;

-- Cancela fatura aberta com motivo + auditoria (uso interno).
CREATE OR REPLACE FUNCTION public.billing_cancel_open_invoice(
  _invoice_id uuid, _event text, _reason text, _superseded_by uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_inv public.saas_invoices%ROWTYPE;
BEGIN
  SELECT * INTO v_inv FROM public.saas_invoices WHERE id = _invoice_id FOR UPDATE;
  IF NOT FOUND OR v_inv.status NOT IN ('pending', 'overdue') THEN RETURN; END IF;
  PERFORM public.billing_release_coupon(_invoice_id);
  UPDATE public.saas_invoices SET
    status = 'cancelled', cancelled_at = now(), cancelled_reason = _reason,
    superseded_by = coalesce(_superseded_by, superseded_by)
  WHERE id = _invoice_id;
  INSERT INTO public.saas_invoice_events
    (invoice_id, company_id, actor_user_id, actor_email, event, justification, metadata)
  VALUES (_invoice_id, v_inv.company_id, auth.uid(), auth.jwt() ->> 'email', _event, _reason,
          jsonb_build_object('previous_status', v_inv.status, 'plan_code', v_inv.plan_code,
                             'billing_cycle', v_inv.billing_cycle,
                             'final_amount', v_inv.final_amount,
                             'superseded_by', _superseded_by));
END;
$$;
REVOKE ALL ON FUNCTION public.billing_cancel_open_invoice(uuid, text, text, uuid)
  FROM PUBLIC, anon, authenticated;

-- Fatura vencida não fica pendente para sempre: passou do vencimento
-- vira overdue; 7 dias depois expira (cancelada, cupom liberado).
-- Downgrade agendado cuja data chegou é aplicado aqui.
CREATE OR REPLACE FUNCTION public.billing_reconcile_company(_company_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_inv record; v_sub public.saas_subscriptions%ROWTYPE;
BEGIN
  PERFORM set_config('nexa.billing_rpc', 'true', true);
  FOR v_inv IN
    SELECT id FROM public.saas_invoices
     WHERE company_id = _company_id AND status IN ('pending', 'overdue')
       AND due_date < now() - interval '7 days'
  LOOP
    PERFORM public.billing_cancel_open_invoice(v_inv.id, 'cancelled_expired',
      'Fatura expirada: vencimento ultrapassado há mais de 7 dias sem pagamento aprovado.');
  END LOOP;
  UPDATE public.saas_invoices SET status = 'overdue'
   WHERE company_id = _company_id AND status = 'pending' AND due_date < now();

  SELECT * INTO v_sub FROM public.saas_subscriptions WHERE company_id = _company_id FOR UPDATE;
  IF FOUND AND v_sub.scheduled_plan_code IS NOT NULL
     AND v_sub.scheduled_plan_effective_at IS NOT NULL
     AND v_sub.scheduled_plan_effective_at <= now() THEN
    UPDATE public.saas_subscriptions SET
      plan_code = v_sub.scheduled_plan_code,
      scheduled_plan_code = NULL, scheduled_plan_effective_at = NULL,
      updated_at = now()
    WHERE id = v_sub.id;
    INSERT INTO public.superadmin_audit_logs
      (admin_user_id, admin_email, target_company_id, action, justification, metadata)
    VALUES (coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid),
            coalesce(auth.jwt() ->> 'email', 'sistema'),
            _company_id, 'SCHEDULED_DOWNGRADE_APPLIED',
            'Downgrade agendado aplicado no fim do ciclo pago.',
            jsonb_build_object('previous_plan', v_sub.plan_code,
                               'new_plan', v_sub.scheduled_plan_code,
                               'effective_at', v_sub.scheduled_plan_effective_at));
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.billing_reconcile_company(uuid) FROM PUBLIC, anon, authenticated;

-- Quem pode agir pela empresa: membro ativo dela ou nexa_admin.
CREATE OR REPLACE FUNCTION public.billing_assert_company_actor(_company_id uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_admin boolean := public.is_nexa_admin();
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sessão necessária para cobrança.' USING ERRCODE = '42501';
  END IF;
  IF NOT v_admin AND public.current_company_id() IS DISTINCT FROM _company_id THEN
    RAISE EXCEPTION 'Sem permissão para a cobrança desta empresa.' USING ERRCODE = '42501';
  END IF;
  RETURN v_admin;
END;
$$;
REVOKE ALL ON FUNCTION public.billing_assert_company_actor(uuid) FROM PUBLIC, anon, authenticated;

-- Validação de cupom (sem consumir): ativo, validade, limite global e
-- reuso pela mesma empresa (já pago ou na fatura aberta = recusado).
CREATE OR REPLACE FUNCTION public.billing_validate_coupon(_company_id uuid, _code text)
RETURNS public.saas_coupons LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_coupon public.saas_coupons%ROWTYPE; v_code text := upper(trim(coalesce(_code, '')));
BEGIN
  SELECT * INTO v_coupon FROM public.saas_coupons WHERE code = v_code AND active = true FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cupom inválido ou expirado.'; END IF;
  IF v_coupon.valid_until IS NOT NULL AND v_coupon.valid_until < now() THEN
    RAISE EXCEPTION 'Este cupom já passou da data de validade.';
  END IF;
  IF v_coupon.max_uses IS NOT NULL AND v_coupon.used_count >= v_coupon.max_uses THEN
    RAISE EXCEPTION 'Este cupom atingiu o limite máximo de utilizações.';
  END IF;
  IF v_coupon.discount_percent <= 0 OR v_coupon.discount_percent > 100 THEN
    RAISE EXCEPTION 'Cupom com desconto inválido.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.saas_invoices
              WHERE company_id = _company_id AND coupon_code = v_code
                AND status = 'paid') THEN
    RAISE EXCEPTION 'Este cupom já foi utilizado por esta empresa.';
  END IF;
  RETURN v_coupon;
END;
$$;
REVOKE ALL ON FUNCTION public.billing_validate_coupon(uuid, text) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------
-- 5. RPC do cliente: gerar fatura (renovação/upgrade/downgrade/troca
--    de ciclo). Preço sempre do catálogo; fatura aberta anterior é
--    cancelada automaticamente (só a última vale); pedido idêntico
--    ao já aberto devolve a mesma fatura (duplo clique não duplica).
--    NÃO altera plano/status/vencimento da assinatura.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.request_plan_invoice(
  _company_id uuid, _plan_code text, _billing_cycle text,
  _payment_method text DEFAULT 'pix', _coupon_code text DEFAULT NULL,
  _customer_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_admin boolean; v_plan public.saas_plans%ROWTYPE;
  v_sub public.saas_subscriptions%ROWTYPE; v_open public.saas_invoices%ROWTYPE;
  v_coupon public.saas_coupons%ROWTYPE; v_cycle text := lower(trim(coalesce(_billing_cycle, 'monthly')));
  v_method text := lower(trim(coalesce(_payment_method, 'pix')));
  v_code text := nullif(upper(trim(coalesce(_coupon_code, ''))), '');
  v_amount numeric; v_discount numeric := 0; v_kind text; v_due timestamptz;
  v_vigente boolean; v_new public.saas_invoices%ROWTYPE; v_new_id uuid := gen_random_uuid();
BEGIN
  v_admin := public.billing_assert_company_actor(_company_id);
  IF v_cycle NOT IN ('monthly', 'yearly') THEN
    RAISE EXCEPTION 'Ciclo de cobrança inválido: %', _billing_cycle;
  END IF;
  IF v_method NOT IN ('pix', 'credit_card', 'boleto') THEN
    RAISE EXCEPTION 'Forma de pagamento inválida: %', _payment_method;
  END IF;
  SELECT * INTO v_plan FROM public.saas_plans
   WHERE code = lower(trim(coalesce(_plan_code, ''))) AND active = true
     AND code IN ('essencial', 'pro', 'business', 'enterprise');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Plano não disponível para contratação: %', coalesce(_plan_code, '(vazio)');
  END IF;

  PERFORM public.billing_reconcile_company(_company_id);
  SELECT * INTO v_sub FROM public.saas_subscriptions WHERE company_id = _company_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Assinatura da empresa não encontrada; fale com o suporte Nexa.';
  END IF;

  -- Idempotência do mesmo pedido: mesma fatura aberta, sem gerar outra.
  SELECT * INTO v_open FROM public.saas_invoices
   WHERE company_id = _company_id AND status IN ('pending', 'overdue') FOR UPDATE;
  IF FOUND AND v_open.plan_code = v_plan.code AND v_open.billing_cycle = v_cycle
     AND v_open.payment_method = v_method
     AND coalesce(v_open.coupon_code, '') = coalesce(v_code, '') THEN
    RETURN to_jsonb(v_open) || jsonb_build_object('reused', true);
  END IF;

  -- Só a última fatura vale: a aberta anterior é cancelada/
  -- desconsiderada antes (índice único de uma aberta por empresa) e
  -- o cupom dela é liberado; se algo abaixo falhar, tudo desfaz.
  IF v_open.id IS NOT NULL THEN
    PERFORM public.billing_cancel_open_invoice(v_open.id, 'cancelled_superseded',
      'Substituída por nova fatura (' || v_plan.code || '/' || v_cycle ||
      '): só a fatura pendente mais recente da empresa é válida.', v_new_id);
  END IF;

  -- Cupom validado e consumido atomicamente na geração; se a fatura
  -- for substituída/cancelada/recusada/expirar, o uso é liberado.
  IF v_code IS NOT NULL THEN
    v_coupon := public.billing_validate_coupon(_company_id, v_code);
  END IF;

  -- Anual = total do ano com 2 meses grátis (10x mensal), cobrado de
  -- uma vez no QR — nunca mensalidade disfarçada.
  v_amount := round(v_plan.monthly_price * CASE WHEN v_cycle = 'yearly' THEN 10 ELSE 1 END, 2);
  IF v_code IS NOT NULL THEN
    v_discount := round(v_amount * v_coupon.discount_percent / 100, 2);
  END IF;

  v_vigente := lower(trim(coalesce(v_sub.status, ''))) IN ('active', 'ativo', 'trialing', 'past_due')
               AND (v_sub.expires_at IS NULL OR v_sub.expires_at > now());
  v_kind := CASE
    WHEN NOT v_vigente THEN 'activation'
    WHEN v_plan.code = v_sub.plan_code THEN 'renewal'
    WHEN public.billing_plan_rank(v_plan.code) > public.billing_plan_rank(v_sub.plan_code) THEN 'upgrade'
    ELSE 'downgrade' END;
  -- Downgrade de ciclo vigente vence no fim do período já pago.
  v_due := CASE WHEN v_kind = 'downgrade' AND v_sub.expires_at > now() + interval '3 days'
                THEN v_sub.expires_at ELSE now() + interval '3 days' END;

  INSERT INTO public.saas_invoices
    (id, company_id, plan_code, previous_plan_code, kind, billing_cycle, amount,
     discount_amount, final_amount, status, payment_method, coupon_code,
     customer_note, due_date)
  VALUES (v_new_id, _company_id, v_plan.code, v_sub.plan_code, v_kind, v_cycle, v_amount,
          v_discount, v_amount - v_discount, 'pending', v_method, v_code,
          nullif(trim(coalesce(_customer_note, '')), ''), v_due)
  RETURNING * INTO v_new;

  IF v_code IS NOT NULL THEN
    UPDATE public.saas_coupons SET used_count = used_count + 1 WHERE id = v_coupon.id;
  END IF;

  INSERT INTO public.saas_invoice_events
    (invoice_id, company_id, actor_user_id, actor_email, event, metadata)
  VALUES (v_new.id, _company_id, auth.uid(), auth.jwt() ->> 'email', 'created',
          jsonb_build_object('kind', v_kind, 'plan_code', v_plan.code,
                             'previous_plan_code', v_sub.plan_code,
                             'billing_cycle', v_cycle, 'amount', v_amount,
                             'discount_amount', v_discount,
                             'final_amount', v_new.final_amount,
                             'coupon_code', v_code, 'actor_is_nexa_admin', v_admin,
                             'superseded_invoice_id', v_open.id));
  RETURN to_jsonb(v_new) || jsonb_build_object('reused', false);
END;
$$;
REVOKE ALL ON FUNCTION public.request_plan_invoice(uuid, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_plan_invoice(uuid, text, text, text, text, text) TO authenticated;

-- Prévia de cupom para a tela (não consome uso).
CREATE OR REPLACE FUNCTION public.validate_saas_coupon(_company_id uuid, _code text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_coupon public.saas_coupons%ROWTYPE;
BEGIN
  PERFORM public.billing_assert_company_actor(_company_id);
  v_coupon := public.billing_validate_coupon(_company_id, _code);
  RETURN jsonb_build_object('code', v_coupon.code,
                            'discount_percent', v_coupon.discount_percent,
                            'description', v_coupon.description);
END;
$$;
REVOKE ALL ON FUNCTION public.validate_saas_coupon(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.validate_saas_coupon(uuid, text) TO authenticated;

-- Comprovante/observação do cliente na fatura aberta (ex.: horário e
-- identificador do Pix enviado ao suporte).
CREATE OR REPLACE FUNCTION public.set_invoice_customer_note(_invoice_id uuid, _note text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_inv public.saas_invoices%ROWTYPE;
BEGIN
  SELECT * INTO v_inv FROM public.saas_invoices WHERE id = _invoice_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Fatura não encontrada.'; END IF;
  PERFORM public.billing_assert_company_actor(v_inv.company_id);
  IF v_inv.status NOT IN ('pending', 'overdue') THEN
    RAISE EXCEPTION 'Só fatura pendente aceita comprovante/observação.';
  END IF;
  UPDATE public.saas_invoices
     SET customer_note = nullif(left(trim(coalesce(_note, '')), 500), '')
   WHERE id = _invoice_id RETURNING * INTO v_inv;
  INSERT INTO public.saas_invoice_events
    (invoice_id, company_id, actor_user_id, actor_email, event, metadata)
  VALUES (_invoice_id, v_inv.company_id, auth.uid(), auth.jwt() ->> 'email',
          'customer_note', jsonb_build_object('note', v_inv.customer_note));
  RETURN to_jsonb(v_inv);
END;
$$;
REVOKE ALL ON FUNCTION public.set_invoice_customer_note(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_invoice_customer_note(uuid, text) TO authenticated;

-- Cliente cancela a própria fatura pendente (auditado, cupom liberado).
CREATE OR REPLACE FUNCTION public.cancel_my_pending_invoice(_invoice_id uuid, _reason text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_inv public.saas_invoices%ROWTYPE;
BEGIN
  SELECT * INTO v_inv FROM public.saas_invoices WHERE id = _invoice_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Fatura não encontrada.'; END IF;
  PERFORM public.billing_assert_company_actor(v_inv.company_id);
  IF v_inv.status NOT IN ('pending', 'overdue') THEN
    RAISE EXCEPTION 'Só fatura pendente pode ser cancelada.';
  END IF;
  PERFORM public.billing_cancel_open_invoice(_invoice_id, 'cancelled_by_customer',
    coalesce(nullif(trim(coalesce(_reason, '')), ''), 'Cancelada pelo cliente.'));
  SELECT * INTO v_inv FROM public.saas_invoices WHERE id = _invoice_id;
  RETURN to_jsonb(v_inv);
END;
$$;
REVOKE ALL ON FUNCTION public.cancel_my_pending_invoice(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_my_pending_invoice(uuid, text) TO authenticated;

-- Renovação automática (antes update direto sem policy = no-op).
CREATE OR REPLACE FUNCTION public.set_subscription_auto_renew(_company_id uuid, _auto_renew boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.billing_assert_company_actor(_company_id);
  PERFORM set_config('nexa.billing_rpc', 'true', true);
  UPDATE public.saas_subscriptions
     SET auto_renew = coalesce(_auto_renew, true), updated_at = now()
   WHERE company_id = _company_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Assinatura da empresa não encontrada.'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.set_subscription_auto_renew(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_subscription_auto_renew(uuid, boolean) TO authenticated;

-- Reconciliação ao abrir Minha Assinatura (expira vencida antiga,
-- marca overdue, aplica downgrade agendado vencido).
CREATE OR REPLACE FUNCTION public.reconcile_my_billing(_company_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.billing_assert_company_actor(_company_id);
  PERFORM public.billing_reconcile_company(_company_id);
END;
$$;
REVOKE ALL ON FUNCTION public.reconcile_my_billing(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reconcile_my_billing(uuid) TO authenticated;

-- ---------------------------------------------------------------------
-- 6. Superadmin: fila de pedidos de troca (só platform_staff
--    nexa_admin) refletindo as faturas abertas reais.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.superadmin_list_pending_invoices()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_company record; v_result jsonb;
BEGIN
  IF NOT public.is_nexa_admin() THEN
    RAISE EXCEPTION 'Apenas Administrador Nexa (platform_staff) acessa a fila de pagamentos.'
      USING ERRCODE = '42501';
  END IF;
  FOR v_company IN
    SELECT DISTINCT company_id FROM public.saas_invoices WHERE status IN ('pending', 'overdue')
  LOOP
    PERFORM public.billing_reconcile_company(v_company.company_id);
  END LOOP;
  SELECT coalesce(jsonb_agg(row ORDER BY row ->> 'created_at' DESC), '[]'::jsonb) INTO v_result
  FROM (
    SELECT jsonb_build_object(
      'id', i.id, 'company_id', i.company_id, 'company_name', c.name,
      'current_plan_code', s.plan_code, 'plan_code', i.plan_code,
      'kind', i.kind, 'billing_cycle', i.billing_cycle,
      'amount', i.amount, 'discount_amount', i.discount_amount,
      'final_amount', i.final_amount, 'coupon_code', i.coupon_code,
      'payment_method', i.payment_method, 'status', i.status,
      'due_date', i.due_date, 'created_at', i.created_at,
      'customer_note', i.customer_note,
      'subscription_expires_at', s.expires_at,
      'scheduled_plan_code', s.scheduled_plan_code) AS row
    FROM public.saas_invoices i
    JOIN public.companies c ON c.id = i.company_id
    LEFT JOIN public.saas_subscriptions s ON s.company_id = i.company_id
    WHERE i.status IN ('pending', 'overdue')
  ) q;
  RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION public.superadmin_list_pending_invoices() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.superadmin_list_pending_invoices() TO authenticated;

-- Baixa de fatura paga (núcleo interno): idempotente, vencimento da
-- licença coerente com a fatura (ciclo dela, empilhando sobre o
-- período vigente na renovação/upgrade; downgrade agenda a troca).
CREATE OR REPLACE FUNCTION public.billing_apply_paid_invoice(
  _invoice_id uuid, _justification text, _source text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_inv public.saas_invoices%ROWTYPE; v_sub public.saas_subscriptions%ROWTYPE;
  v_base timestamptz; v_new_expires timestamptz; v_interval interval;
  v_scheduled boolean := false;
BEGIN
  PERFORM set_config('nexa.billing_rpc', 'true', true);
  SELECT * INTO v_inv FROM public.saas_invoices WHERE id = _invoice_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Fatura não encontrada.'; END IF;
  IF v_inv.status = 'paid' THEN
    -- Idempotência: reaplicar não estende o vencimento de novo.
    SELECT * INTO v_sub FROM public.saas_subscriptions WHERE company_id = v_inv.company_id;
    RETURN jsonb_build_object('invoice', to_jsonb(v_inv), 'already_paid', true,
                              'plan_code', v_sub.plan_code, 'expires_at', v_sub.expires_at);
  END IF;
  IF v_inv.status NOT IN ('pending', 'overdue') THEN
    RAISE EXCEPTION 'Fatura % não pode ser aprovada (status %).', _invoice_id, v_inv.status;
  END IF;
  SELECT * INTO v_sub FROM public.saas_subscriptions WHERE company_id = v_inv.company_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Assinatura da empresa não encontrada.'; END IF;

  v_interval := CASE WHEN v_inv.billing_cycle = 'yearly'
                     THEN interval '1 year' ELSE interval '1 month' END;
  v_base := CASE WHEN v_sub.expires_at IS NOT NULL AND v_sub.expires_at > now()
                  AND lower(trim(coalesce(v_sub.status, '')))
                      IN ('active', 'ativo', 'trialing', 'past_due')
                 THEN v_sub.expires_at ELSE now() END;
  v_new_expires := v_base + v_interval;

  UPDATE public.saas_invoices SET
    status = 'paid', paid_at = now(), reviewed_by = auth.uid(),
    reviewed_at = now(), review_justification = _justification
  WHERE id = _invoice_id RETURNING * INTO v_inv;

  IF v_inv.kind = 'downgrade' AND v_base > now() THEN
    -- Ciclo atual já pago no plano maior: troca só no fim dele, e o
    -- pagamento estende o vencimento pelo ciclo contratado.
    v_scheduled := true;
    UPDATE public.saas_subscriptions SET
      status = 'active', billing_cycle = v_inv.billing_cycle,
      expires_at = v_new_expires, grace_until = NULL,
      scheduled_plan_code = v_inv.plan_code,
      scheduled_plan_effective_at = v_base,
      applied_coupon = NULL, discount_percent = 0, updated_at = now()
    WHERE id = v_sub.id;
  ELSE
    UPDATE public.saas_subscriptions SET
      plan_code = v_inv.plan_code, status = 'active',
      billing_cycle = v_inv.billing_cycle, expires_at = v_new_expires,
      grace_until = NULL, scheduled_plan_code = NULL,
      scheduled_plan_effective_at = NULL,
      applied_coupon = NULL, discount_percent = 0, updated_at = now()
    WHERE id = v_sub.id;
  END IF;

  INSERT INTO public.saas_invoice_events
    (invoice_id, company_id, actor_user_id, actor_email, event, justification, metadata)
  VALUES (_invoice_id, v_inv.company_id, auth.uid(), auth.jwt() ->> 'email',
          'approved_paid', _justification,
          jsonb_build_object('source', _source, 'kind', v_inv.kind,
                             'previous_plan_code', v_sub.plan_code,
                             'plan_code', v_inv.plan_code,
                             'billing_cycle', v_inv.billing_cycle,
                             'final_amount', v_inv.final_amount,
                             'previous_expires_at', v_sub.expires_at,
                             'new_expires_at', v_new_expires,
                             'scheduled_downgrade', v_scheduled));
  RETURN jsonb_build_object('invoice', to_jsonb(v_inv), 'already_paid', false,
                            'plan_code', CASE WHEN v_scheduled THEN v_sub.plan_code
                                              ELSE v_inv.plan_code END,
                            'scheduled_plan_code', CASE WHEN v_scheduled THEN v_inv.plan_code END,
                            'expires_at', v_new_expires);
END;
$$;
REVOKE ALL ON FUNCTION public.billing_apply_paid_invoice(uuid, text, text)
  FROM PUBLIC, anon, authenticated;

-- Revisão do superadmin: aprovar (baixa + ativa/agenda), recusar ou
-- cancelar, sempre com justificativa e auditoria — inclusive na
-- própria empresa do administrador.
CREATE OR REPLACE FUNCTION public.superadmin_review_invoice(
  _invoice_id uuid, _decision text, _justification text, _observation text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_inv public.saas_invoices%ROWTYPE; v_decision text := lower(trim(coalesce(_decision, '')));
  v_just text := trim(coalesce(_justification, '')); v_result jsonb; v_own boolean;
BEGIN
  IF NOT public.is_nexa_admin() THEN
    RAISE EXCEPTION 'Apenas Administrador Nexa (platform_staff) revisa pagamentos.'
      USING ERRCODE = '42501';
  END IF;
  IF v_decision NOT IN ('approve', 'reject', 'cancel') THEN
    RAISE EXCEPTION 'Decisão inválida: % (approve/reject/cancel).', _decision;
  END IF;
  IF length(v_just) < 10 THEN
    RAISE EXCEPTION 'Justificativa obrigatória (mínimo 10 caracteres) para auditoria.';
  END IF;
  SELECT * INTO v_inv FROM public.saas_invoices WHERE id = _invoice_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Fatura não encontrada.'; END IF;
  v_own := public.current_company_id() = v_inv.company_id;
  IF nullif(trim(coalesce(_observation, '')), '') IS NOT NULL THEN
    UPDATE public.saas_invoices
       SET customer_note = left(trim(_observation), 500)
     WHERE id = _invoice_id;
  END IF;

  IF v_decision = 'approve' THEN
    v_result := public.billing_apply_paid_invoice(_invoice_id, v_just, 'superadmin_queue');
  ELSE
    IF v_inv.status NOT IN ('pending', 'overdue') THEN
      RAISE EXCEPTION 'Fatura % não está pendente (status %).', _invoice_id, v_inv.status;
    END IF;
    PERFORM public.billing_release_coupon(_invoice_id);
    UPDATE public.saas_invoices SET
      status = CASE WHEN v_decision = 'reject' THEN 'rejected' ELSE 'cancelled' END,
      cancelled_at = now(), cancelled_reason = v_just,
      reviewed_by = auth.uid(), reviewed_at = now(), review_justification = v_just
    WHERE id = _invoice_id RETURNING * INTO v_inv;
    INSERT INTO public.saas_invoice_events
      (invoice_id, company_id, actor_user_id, actor_email, event, justification, metadata)
    VALUES (_invoice_id, v_inv.company_id, auth.uid(), auth.jwt() ->> 'email',
            CASE WHEN v_decision = 'reject' THEN 'rejected' ELSE 'cancelled_by_admin' END,
            v_just, jsonb_build_object('plan_code', v_inv.plan_code,
                                       'final_amount', v_inv.final_amount,
                                       'own_company', v_own));
    v_result := jsonb_build_object('invoice', to_jsonb(v_inv), 'already_paid', false);
  END IF;

  INSERT INTO public.superadmin_audit_logs
    (admin_user_id, admin_email, target_company_id, action, justification, metadata)
  VALUES (auth.uid(), coalesce(auth.jwt() ->> 'email', 'nexa_admin'), v_inv.company_id,
          'INVOICE_' || upper(v_decision), v_just,
          jsonb_build_object('invoice_id', _invoice_id, 'plan_code', v_inv.plan_code,
                             'kind', v_inv.kind, 'billing_cycle', v_inv.billing_cycle,
                             'final_amount', v_inv.final_amount,
                             'own_company', v_own, 'result', v_result));
  RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION public.superadmin_review_invoice(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.superadmin_review_invoice(uuid, text, text, text) TO authenticated;

-- Webhook do gateway (service_role, via edge function autenticada por
-- assinatura): mesma baixa idempotente da fila manual.
CREATE OR REPLACE FUNCTION public.billing_webhook_apply_invoice(
  _invoice_id uuid, _event_type text, _gateway_event_id text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_inv public.saas_invoices%ROWTYPE; v_result jsonb;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Webhook de cobrança só via service_role.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_inv FROM public.saas_invoices WHERE id = _invoice_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Fatura não encontrada.'; END IF;
  IF _event_type = 'subscription.paid' THEN
    v_result := public.billing_apply_paid_invoice(_invoice_id,
      'Pagamento confirmado via webhook do gateway (' ||
      coalesce(_gateway_event_id, 'sem id') || ').', 'gateway_webhook');
    UPDATE public.saas_invoices
       SET gateway_event_id = coalesce(_gateway_event_id, gateway_event_id)
     WHERE id = _invoice_id;
    RETURN v_result;
  ELSIF _event_type = 'subscription.past_due' THEN
    PERFORM set_config('nexa.billing_rpc', 'true', true);
    UPDATE public.saas_subscriptions SET
      status = 'past_due',
      grace_until = coalesce(grace_until, now() + interval '5 days'),
      updated_at = now()
    WHERE company_id = v_inv.company_id AND status = 'active';
    RETURN jsonb_build_object('ok', true, 'event_type', _event_type);
  ELSIF _event_type = 'subscription.canceled' THEN
    PERFORM set_config('nexa.billing_rpc', 'true', true);
    UPDATE public.saas_subscriptions SET status = 'suspended', updated_at = now()
     WHERE company_id = v_inv.company_id;
    RETURN jsonb_build_object('ok', true, 'event_type', _event_type);
  END IF;
  RAISE EXCEPTION 'Tipo de evento de assinatura não suportado: %', _event_type;
END;
$$;
REVOKE ALL ON FUNCTION public.billing_webhook_apply_invoice(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.billing_webhook_apply_invoice(uuid, text, text) TO service_role;

-- ---------------------------------------------------------------------
-- 7. Licença: downgrade agendado vencido já vale no estado efetivo
--    (módulos/limites do plano novo), mesmo antes da reconciliação
--    gravar a troca; plano vigente nunca some por fatura pendente.
-- ---------------------------------------------------------------------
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
  v_effective_plan_code text;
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

  SELECT * INTO v_sub FROM public.saas_subscriptions
   WHERE company_id = _company_id
   ORDER BY CASE lower(trim(status))
              WHEN 'active' THEN 0 WHEN 'ativo' THEN 0
              WHEN 'trialing' THEN 0 WHEN 'past_due' THEN 0
              WHEN 'pending_activation' THEN 1
              WHEN 'suspended' THEN 2 WHEN 'suspenso' THEN 2
              WHEN 'bloqueado' THEN 2 WHEN 'canceled' THEN 2
              WHEN 'cancelled' THEN 2 WHEN 'cancelado' THEN 2
              WHEN 'inativo' THEN 2
              ELSE 3
            END,
            updated_at DESC NULLS LAST, id
   LIMIT 1;

  IF NOT FOUND THEN
    SELECT * INTO v_plan FROM public.saas_plans WHERE code = 'essencial' LIMIT 1;
    v_raw_status := 'active';
    v_effective_plan_code := 'essencial';
  ELSE
    v_raw_status := lower(coalesce(v_sub.status, 'pending_activation'));
    v_effective_plan_code := CASE
      WHEN v_sub.scheduled_plan_code IS NOT NULL
       AND v_sub.scheduled_plan_effective_at IS NOT NULL
       AND v_sub.scheduled_plan_effective_at <= now()
      THEN v_sub.scheduled_plan_code ELSE v_sub.plan_code END;
    SELECT * INTO v_plan FROM public.saas_plans WHERE code = v_effective_plan_code LIMIT 1;
    IF NOT FOUND THEN
      SELECT * INTO v_plan FROM public.saas_plans WHERE code = 'essencial' LIMIT 1;
    END IF;
  END IF;

  v_grace_days := greatest(0, coalesce(v_plan.grace_period_days, 5));
  IF v_sub.grace_until IS NOT NULL THEN
    v_grace_deadline := v_sub.grace_until;
  ELSIF v_sub.expires_at IS NOT NULL THEN
    v_grace_deadline := v_sub.expires_at + make_interval(days => v_grace_days);
  ELSE
    v_grace_deadline := NULL;
  END IF;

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
    'plan_code', coalesce(v_plan.code, v_effective_plan_code, 'essencial'),
    'plan_name', coalesce(v_plan.name, 'Essencial'),
    'scheduled_plan_code', v_sub.scheduled_plan_code,
    'scheduled_plan_effective_at', v_sub.scheduled_plan_effective_at,
    'raw_status', v_raw_status,
    'effective_status', v_effective_status,
    'can_write_operations', v_can_write,
    'can_read_and_export', true,
    'can_sync_offline_pending', true,
    'expires_at', v_sub.expires_at,
    'grace_until', v_grace_deadline,
    'grace_period_days', v_grace_days,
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
REVOKE ALL ON FUNCTION public.get_company_license_state(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_company_license_state(uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.request_plan_invoice(uuid, text, text, text, text, text) IS
  'Gera a única fatura aberta da empresa recalculando o preço do catálogo; substitui (cancela auditado) qualquer fatura pendente anterior de outro plano/ciclo. Não altera o plano vigente.';
COMMENT ON FUNCTION public.superadmin_review_invoice(uuid, text, text, text) IS
  'Fila do superadmin (platform_staff nexa_admin): aprovar baixa a fatura e ativa/agenda o plano; recusar/cancelar libera cupom. Justificativa obrigatória, auditoria sempre, aprovação idempotente.';
