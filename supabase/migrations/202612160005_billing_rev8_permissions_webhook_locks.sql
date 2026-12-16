-- Auditoria Revisão 8 (16/12/2026) §5.2/§5.4/§5.5 — motor de cobrança.
--
-- §5.2 Permissões comerciais por cargo (decisão conservadora do PDF):
--   consultar assinatura/faturas : proprietário + gerente + superadmin
--   solicitar upgrade/downgrade, gerar/cancelar fatura, cupom,
--   comprovante e renovação automática : só proprietário + superadmin
--   aprovar pagamento            : só superadmin (platform_staff)
--   caixa/estoquista/financeiro  : sem acesso comercial (nem leitura)
-- Vale no backend (RPC + RLS), não só na UI. Gerente NÃO recebe
-- permissão comercial de escrita nesta revisão.
--
-- §5.5 Ordem única de locks em todas as RPCs financeiras:
--   assinatura -> fatura -> cupom
-- (antes: geração travava assinatura->fatura e aprovação
-- fatura->assinatura; inversão = deadlock sob concorrência).
--
-- §5.4 Webhook de cobrança automática segue DESABILITADO
-- comercialmente até homologação específica: a RPC recusa sem
-- saas_billing_settings.webhook_active = true (e a Edge exige ainda
-- SAAS_BILLING_WEBHOOK_ENABLED=true + segredo). Correções seguras já
-- aplicadas para quando homologar: company_id do evento confrontado
-- com a dona da fatura dentro da RPC; evento registrado ANTES do
-- processamento financeiro (idempotência por unique; erro de
-- inserção que não é duplicado propaga, nunca vira "replay");
-- evento antigo/fora de ordem não suspende licença mais recente;
-- pagamento de fatura cancelada/substituída/recusada NÃO ativa
-- automaticamente (reconciliação manual, §5.3).

-- ---------------------------------------------------------------------
-- 1. Cargo comercial do ator (fonte: user_profiles ativo da empresa,
--    slug do cargo vinculado ou do perfil; superadmin = platform_staff).
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.billing_actor_role(_company_id uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_slug text;
BEGIN
  IF auth.uid() IS NULL THEN RETURN 'none'; END IF;
  IF public.is_nexa_admin() THEN RETURN 'nexa_admin'; END IF;
  SELECT lower(trim(coalesce(cr.slug, up.role, ''))) INTO v_slug
    FROM public.user_profiles up
    LEFT JOIN public.company_roles cr
      ON cr.id = up.role_id AND cr.company_id = up.company_id
   WHERE up.id = auth.uid()
     AND up.company_id = _company_id
     AND lower(coalesce(up.status, 'pendente')) = 'ativo'
   LIMIT 1;
  RETURN coalesce(nullif(v_slug, ''), 'none');
END;
$$;
REVOKE ALL ON FUNCTION public.billing_actor_role(uuid) FROM PUBLIC, anon, authenticated;

-- Leitura comercial (RLS): proprietário/gerente da própria empresa
-- ou superadmin Nexa. Caixa/estoquista/financeiro: false.
CREATE OR REPLACE FUNCTION public.billing_actor_can_read(_company_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.billing_actor_role(_company_id)
         IN ('nexa_admin', 'proprietario', 'owner', 'gerente', 'manager');
$$;
REVOKE ALL ON FUNCTION public.billing_actor_can_read(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.billing_actor_can_read(uuid) TO authenticated;

-- Configuração de cobrança (chave PIX etc.) só para quem pode ler a
-- própria assinatura ou superadmin; não é dado de qualquer funcionário.
CREATE OR REPLACE FUNCTION public.billing_actor_can_read_settings()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_nexa_admin()
      OR public.billing_actor_can_read(public.current_company_id());
$$;
REVOKE ALL ON FUNCTION public.billing_actor_can_read_settings() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.billing_actor_can_read_settings() TO authenticated;

-- Assert por modo: 'read' (proprietário+gerente+superadmin) ou
-- 'write' (proprietário+superadmin). Retorna true se superadmin.
DROP FUNCTION IF EXISTS public.billing_assert_company_actor(uuid);
CREATE OR REPLACE FUNCTION public.billing_assert_company_actor(
  _company_id uuid, _mode text DEFAULT 'write')
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_role text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sessão necessária para cobrança.' USING ERRCODE = '42501';
  END IF;
  v_role := public.billing_actor_role(_company_id);
  IF v_role = 'nexa_admin' THEN RETURN true; END IF;
  IF _mode = 'read' AND v_role IN ('proprietario', 'owner', 'gerente', 'manager') THEN
    RETURN false;
  END IF;
  IF _mode = 'write' AND v_role IN ('proprietario', 'owner') THEN
    RETURN false;
  END IF;
  RAISE EXCEPTION 'Sem permissão comercial para esta operação (cargo %): consultar é do proprietário/gerente; alterar plano, fatura ou renovação é só do proprietário.',
    v_role USING ERRCODE = '42501';
END;
$$;
REVOKE ALL ON FUNCTION public.billing_assert_company_actor(uuid, text)
  FROM PUBLIC, anon, authenticated;

-- RLS de leitura comercial por cargo (assinatura, faturas, eventos).
DROP POLICY IF EXISTS "sub_select_own_or_admin" ON public.saas_subscriptions;
CREATE POLICY "sub_select_billing_readers" ON public.saas_subscriptions
  FOR SELECT TO authenticated
  USING (public.billing_actor_can_read(company_id));
DROP POLICY IF EXISTS "inv_select_own_or_admin" ON public.saas_invoices;
CREATE POLICY "inv_select_billing_readers" ON public.saas_invoices
  FOR SELECT TO authenticated
  USING (public.billing_actor_can_read(company_id));
DROP POLICY IF EXISTS "saas_invoice_events_select" ON public.saas_invoice_events;
CREATE POLICY "saas_invoice_events_select" ON public.saas_invoice_events
  FOR SELECT TO authenticated
  USING (public.billing_actor_can_read(company_id));
DROP POLICY IF EXISTS "billing_settings_select_authenticated" ON public.saas_billing_settings;
CREATE POLICY "billing_settings_select_billing_readers" ON public.saas_billing_settings
  FOR SELECT TO authenticated
  USING (public.billing_actor_can_read_settings());

-- GRANT explícito (não depender de default privileges do ambiente):
-- quem lê é decidido pela RLS acima, por cargo.
GRANT SELECT ON public.saas_subscriptions TO authenticated;
GRANT SELECT ON public.saas_invoices TO authenticated;
GRANT SELECT ON public.saas_invoice_events TO authenticated;
GRANT SELECT ON public.saas_billing_settings TO authenticated;

-- ---------------------------------------------------------------------
-- 2. Reconciliação com a ordem de locks assinatura -> fatura.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.billing_reconcile_company(_company_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_inv record; v_sub public.saas_subscriptions%ROWTYPE; v_has_sub boolean;
BEGIN
  PERFORM set_config('nexa.billing_rpc', 'true', true);
  -- Lock da assinatura PRIMEIRO (ordem única §5.5).
  SELECT * INTO v_sub FROM public.saas_subscriptions
   WHERE company_id = _company_id FOR UPDATE;
  v_has_sub := FOUND;
  FOR v_inv IN
    SELECT id FROM public.saas_invoices
     WHERE company_id = _company_id AND status IN ('pending', 'overdue')
       AND due_date < now() - interval '7 days'
     ORDER BY id
  LOOP
    PERFORM public.billing_cancel_open_invoice(v_inv.id, 'cancelled_expired',
      'Fatura expirada: vencimento ultrapassado há mais de 7 dias sem pagamento aprovado.');
  END LOOP;
  UPDATE public.saas_invoices SET status = 'overdue'
   WHERE company_id = _company_id AND status = 'pending' AND due_date < now();

  IF v_has_sub AND v_sub.scheduled_plan_code IS NOT NULL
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

-- ---------------------------------------------------------------------
-- 3. RPCs do cliente: escrita só proprietário/superadmin (§5.2).
--    request_plan_invoice mantém preço do catálogo, fatura única e
--    idempotência do mesmo pedido; locks assinatura -> fatura -> cupom.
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
  v_admin := public.billing_assert_company_actor(_company_id, 'write');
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

  -- Reconciliação já trava a assinatura (ordem única); o SELECT
  -- abaixo relê a linha travada pela própria transação.
  PERFORM public.billing_reconcile_company(_company_id);
  SELECT * INTO v_sub FROM public.saas_subscriptions WHERE company_id = _company_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Assinatura da empresa não encontrada; fale com o suporte Nexa.';
  END IF;

  SELECT * INTO v_open FROM public.saas_invoices
   WHERE company_id = _company_id AND status IN ('pending', 'overdue') FOR UPDATE;
  IF FOUND AND v_open.plan_code = v_plan.code AND v_open.billing_cycle = v_cycle
     AND v_open.payment_method = v_method
     AND coalesce(v_open.coupon_code, '') = coalesce(v_code, '') THEN
    RETURN to_jsonb(v_open) || jsonb_build_object('reused', true);
  END IF;

  IF v_open.id IS NOT NULL THEN
    PERFORM public.billing_cancel_open_invoice(v_open.id, 'cancelled_superseded',
      'Substituída por nova fatura (' || v_plan.code || '/' || v_cycle ||
      '): só a fatura pendente mais recente da empresa é válida.', v_new_id);
  END IF;

  IF v_code IS NOT NULL THEN
    v_coupon := public.billing_validate_coupon(_company_id, v_code);
  END IF;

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
                             'superseded_invoice_id', v_open.id,
                             'actor_role', public.billing_actor_role(_company_id)));
  RETURN to_jsonb(v_new) || jsonb_build_object('reused', false);
END;
$$;
REVOKE ALL ON FUNCTION public.request_plan_invoice(uuid, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_plan_invoice(uuid, text, text, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.validate_saas_coupon(_company_id uuid, _code text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_coupon public.saas_coupons%ROWTYPE;
BEGIN
  PERFORM public.billing_assert_company_actor(_company_id, 'write');
  v_coupon := public.billing_validate_coupon(_company_id, _code);
  RETURN jsonb_build_object('code', v_coupon.code,
                            'discount_percent', v_coupon.discount_percent,
                            'description', v_coupon.description);
END;
$$;
REVOKE ALL ON FUNCTION public.validate_saas_coupon(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.validate_saas_coupon(uuid, text) TO authenticated;

-- Comprovante/observação: escrita comercial (proprietário/superadmin).
-- Locks: assinatura -> fatura (empresa lida sem lock só para autorizar).
CREATE OR REPLACE FUNCTION public.set_invoice_customer_note(_invoice_id uuid, _note text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_company uuid; v_inv public.saas_invoices%ROWTYPE;
BEGIN
  SELECT company_id INTO v_company FROM public.saas_invoices WHERE id = _invoice_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Fatura não encontrada.'; END IF;
  PERFORM public.billing_assert_company_actor(v_company, 'write');
  PERFORM 1 FROM public.saas_subscriptions WHERE company_id = v_company FOR UPDATE;
  SELECT * INTO v_inv FROM public.saas_invoices WHERE id = _invoice_id FOR UPDATE;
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

CREATE OR REPLACE FUNCTION public.cancel_my_pending_invoice(_invoice_id uuid, _reason text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_company uuid; v_inv public.saas_invoices%ROWTYPE;
BEGIN
  SELECT company_id INTO v_company FROM public.saas_invoices WHERE id = _invoice_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Fatura não encontrada.'; END IF;
  PERFORM public.billing_assert_company_actor(v_company, 'write');
  PERFORM 1 FROM public.saas_subscriptions WHERE company_id = v_company FOR UPDATE;
  SELECT * INTO v_inv FROM public.saas_invoices WHERE id = _invoice_id FOR UPDATE;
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

CREATE OR REPLACE FUNCTION public.set_subscription_auto_renew(_company_id uuid, _auto_renew boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.billing_assert_company_actor(_company_id, 'write');
  PERFORM set_config('nexa.billing_rpc', 'true', true);
  UPDATE public.saas_subscriptions
     SET auto_renew = coalesce(_auto_renew, true), updated_at = now()
   WHERE company_id = _company_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Assinatura da empresa não encontrada.'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.set_subscription_auto_renew(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_subscription_auto_renew(uuid, boolean) TO authenticated;

-- Reconciliação ao abrir Minha Assinatura: quem pode CONSULTAR
-- (proprietário/gerente/superadmin) pode disparar a manutenção
-- automática vencida; nenhuma decisão comercial nova é tomada aqui.
CREATE OR REPLACE FUNCTION public.reconcile_my_billing(_company_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.billing_assert_company_actor(_company_id, 'read');
  PERFORM public.billing_reconcile_company(_company_id);
END;
$$;
REVOKE ALL ON FUNCTION public.reconcile_my_billing(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reconcile_my_billing(uuid) TO authenticated;

-- ---------------------------------------------------------------------
-- 4. Baixa paga e revisão do superadmin com locks assinatura -> fatura.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.billing_apply_paid_invoice(
  _invoice_id uuid, _justification text, _source text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_company uuid; v_inv public.saas_invoices%ROWTYPE;
  v_sub public.saas_subscriptions%ROWTYPE;
  v_base timestamptz; v_new_expires timestamptz; v_interval interval;
  v_scheduled boolean := false;
BEGIN
  PERFORM set_config('nexa.billing_rpc', 'true', true);
  SELECT company_id INTO v_company FROM public.saas_invoices WHERE id = _invoice_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Fatura não encontrada.'; END IF;
  -- Ordem única §5.5: assinatura primeiro, fatura depois.
  SELECT * INTO v_sub FROM public.saas_subscriptions
   WHERE company_id = v_company FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Assinatura da empresa não encontrada.'; END IF;
  SELECT * INTO v_inv FROM public.saas_invoices WHERE id = _invoice_id FOR UPDATE;
  IF v_inv.status = 'paid' THEN
    RETURN jsonb_build_object('invoice', to_jsonb(v_inv), 'already_paid', true,
                              'plan_code', v_sub.plan_code, 'expires_at', v_sub.expires_at);
  END IF;
  IF v_inv.status NOT IN ('pending', 'overdue') THEN
    RAISE EXCEPTION 'Fatura % não pode ser aprovada (status %).', _invoice_id, v_inv.status;
  END IF;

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

CREATE OR REPLACE FUNCTION public.superadmin_review_invoice(
  _invoice_id uuid, _decision text, _justification text, _observation text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_company uuid; v_inv public.saas_invoices%ROWTYPE;
  v_decision text := lower(trim(coalesce(_decision, '')));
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
  SELECT company_id INTO v_company FROM public.saas_invoices WHERE id = _invoice_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Fatura não encontrada.'; END IF;
  -- Ordem única §5.5: assinatura -> fatura -> cupom.
  PERFORM 1 FROM public.saas_subscriptions WHERE company_id = v_company FOR UPDATE;
  SELECT * INTO v_inv FROM public.saas_invoices WHERE id = _invoice_id FOR UPDATE;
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

-- ---------------------------------------------------------------------
-- 5. Webhook (§5.4): desabilitado comercialmente; correções seguras.
--    Nova assinatura recebe company_id/provider/ocorrido/payload do
--    evento. A antiga (3 args) é removida para não existir caminho
--    sem confronto de empresa nem registro prévio do evento.
-- ---------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.billing_webhook_apply_invoice(uuid, text, text);
CREATE OR REPLACE FUNCTION public.billing_webhook_apply_invoice(
  _invoice_id uuid, _event_type text, _gateway_event_id text,
  _company_id uuid, _provider_code text DEFAULT 'saas_gateway',
  _event_occurred_at timestamptz DEFAULT NULL, _raw_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_enabled boolean; v_event_id uuid; v_existing record;
  v_inv public.saas_invoices%ROWTYPE; v_sub public.saas_subscriptions%ROWTYPE;
  v_result jsonb; v_newer_paid boolean;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Webhook de cobrança só via service_role.' USING ERRCODE = '42501';
  END IF;
  -- Trava comercial: sem flag ligada no banco, nada processa (a Edge
  -- exige ainda env própria + segredo). Ausência de linha = desligado.
  SELECT coalesce(webhook_active, false) INTO v_enabled
    FROM public.saas_billing_settings WHERE id = 1;
  IF NOT coalesce(v_enabled, false) THEN
    RAISE EXCEPTION 'WEBHOOK_DISABLED: cobrança automática desabilitada até homologação específica (Revisão 8 §5.4).'
      USING ERRCODE = '42501';
  END IF;
  IF _event_type NOT IN ('subscription.paid', 'subscription.past_due', 'subscription.canceled') THEN
    RAISE EXCEPTION 'Tipo de evento de assinatura não suportado: %', _event_type;
  END IF;
  IF nullif(trim(coalesce(_gateway_event_id, '')), '') IS NULL THEN
    RAISE EXCEPTION 'gateway_event_id obrigatório para idempotência do webhook.';
  END IF;

  -- 1) Registra o evento ANTES do processamento financeiro. Só a
  --    violação da unique (scope, provider, event) é duplicado; qualquer
  --    outro erro de inserção propaga e aborta (nunca vira "replay").
  INSERT INTO public.payment_webhook_events
    (scope, company_id, provider_code, provider_event_id, event_type,
     signature_valid, processing_status, raw_payload)
  VALUES ('saas_billing', _company_id,
          coalesce(nullif(trim(_provider_code), ''), 'saas_gateway'),
          _gateway_event_id, _event_type, true, 'received',
          coalesce(_raw_payload, '{}'::jsonb))
  ON CONFLICT (scope, provider_code, provider_event_id) DO NOTHING
  RETURNING id INTO v_event_id;
  IF v_event_id IS NULL THEN
    SELECT processing_status, company_id INTO v_existing
      FROM public.payment_webhook_events
     WHERE scope = 'saas_billing'
       AND provider_code = coalesce(nullif(trim(_provider_code), ''), 'saas_gateway')
       AND provider_event_id = _gateway_event_id;
    RETURN jsonb_build_object('ok', true, 'idempotent_replay', true,
                              'processing_status', v_existing.processing_status);
  END IF;

  -- 2) Confronta a empresa do evento com a dona da fatura.
  SELECT * INTO v_inv FROM public.saas_invoices WHERE id = _invoice_id;
  IF NOT FOUND THEN
    UPDATE public.payment_webhook_events
       SET processing_status = 'rejected', rejection_reason = 'invoice_not_found',
           processed_at = now()
     WHERE id = v_event_id;
    RETURN jsonb_build_object('ok', false, 'code', 'INVOICE_NOT_FOUND');
  END IF;
  IF _company_id IS NULL OR v_inv.company_id <> _company_id THEN
    UPDATE public.payment_webhook_events
       SET processing_status = 'rejected', rejection_reason = 'company_mismatch',
           processed_at = now()
     WHERE id = v_event_id;
    RETURN jsonb_build_object('ok', false, 'code', 'COMPANY_MISMATCH');
  END IF;

  -- Locks na ordem única: assinatura -> fatura.
  SELECT * INTO v_sub FROM public.saas_subscriptions
   WHERE company_id = v_inv.company_id FOR UPDATE;
  SELECT * INTO v_inv FROM public.saas_invoices WHERE id = _invoice_id FOR UPDATE;

  IF _event_type = 'subscription.paid' THEN
    IF v_inv.status = 'paid' THEN
      v_result := jsonb_build_object('ok', true, 'already_paid', true,
                                     'invoice_id', v_inv.id);
    ELSIF v_inv.status IN ('pending', 'overdue') THEN
      v_result := public.billing_apply_paid_invoice(_invoice_id,
        'Pagamento confirmado via webhook do gateway (' || _gateway_event_id || ').',
        'gateway_webhook') || jsonb_build_object('ok', true);
      UPDATE public.saas_invoices
         SET gateway_event_id = _gateway_event_id
       WHERE id = _invoice_id;
    ELSE
      -- §5.3: pagou fatura substituída/cancelada/recusada. Nunca
      -- ativar automaticamente: reconciliação manual do superadmin.
      UPDATE public.payment_webhook_events
         SET processing_status = 'rejected',
             rejection_reason = 'invoice_not_open_manual_reconciliation',
             processed_at = now()
       WHERE id = v_event_id;
      INSERT INTO public.saas_invoice_events
        (invoice_id, company_id, event, justification, metadata)
      VALUES (_invoice_id, v_inv.company_id, 'webhook_paid_on_closed_invoice',
              'Webhook informou pagamento de fatura não aberta; ativação automática recusada, reconciliação manual necessária (Revisão 8 §5.3).',
              jsonb_build_object('gateway_event_id', _gateway_event_id,
                                 'invoice_status', v_inv.status,
                                 'final_amount', v_inv.final_amount));
      RETURN jsonb_build_object('ok', false,
                                'code', 'INVOICE_NOT_OPEN_MANUAL_RECONCILIATION',
                                'invoice_status', v_inv.status);
    END IF;
  ELSE
    -- past_due/canceled: evento antigo/fora de ordem não suspende
    -- licença mais recente (período pago vigente, fatura já paga ou
    -- fatura paga mais nova que a do evento).
    SELECT EXISTS (
      SELECT 1 FROM public.saas_invoices newer
       WHERE newer.company_id = v_inv.company_id
         AND newer.status = 'paid'
         AND newer.id <> v_inv.id
         AND coalesce(newer.paid_at, newer.created_at)
             > coalesce(v_inv.paid_at, v_inv.created_at)
    ) INTO v_newer_paid;
    IF v_inv.status = 'paid' OR v_newer_paid
       OR (v_sub.expires_at IS NOT NULL AND v_sub.expires_at > now()
           AND lower(trim(coalesce(v_sub.status, ''))) IN ('active', 'ativo', 'trialing'))
       OR (_event_occurred_at IS NOT NULL AND v_inv.paid_at IS NOT NULL
           AND _event_occurred_at < v_inv.paid_at) THEN
      UPDATE public.payment_webhook_events
         SET processing_status = 'ignored_out_of_order',
             rejection_reason = 'licenca_mais_recente_preservada',
             processed_at = now()
       WHERE id = v_event_id;
      RETURN jsonb_build_object('ok', true, 'ignored_out_of_order', true,
                                'event_type', _event_type);
    END IF;
    PERFORM set_config('nexa.billing_rpc', 'true', true);
    IF _event_type = 'subscription.past_due' THEN
      UPDATE public.saas_subscriptions SET
        status = 'past_due',
        grace_until = coalesce(grace_until, now() + interval '5 days'),
        updated_at = now()
      WHERE company_id = v_inv.company_id AND status = 'active';
    ELSE
      UPDATE public.saas_subscriptions SET status = 'suspended', updated_at = now()
       WHERE company_id = v_inv.company_id;
    END IF;
    v_result := jsonb_build_object('ok', true, 'event_type', _event_type);
  END IF;

  UPDATE public.payment_webhook_events
     SET processing_status = 'processed', processed_at = now()
   WHERE id = v_event_id;
  RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION public.billing_webhook_apply_invoice(uuid, text, text, uuid, text, timestamptz, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.billing_webhook_apply_invoice(uuid, text, text, uuid, text, timestamptz, jsonb)
  TO service_role;

COMMENT ON FUNCTION public.billing_assert_company_actor(uuid, text) IS
  'Revisão 8 §5.2: read = proprietário/gerente/superadmin; write = proprietário/superadmin. Caixa/estoquista/financeiro sem acesso comercial.';
COMMENT ON FUNCTION public.billing_webhook_apply_invoice(uuid, text, text, uuid, text, timestamptz, jsonb) IS
  'Revisão 8 §5.4: webhook desabilitado sem webhook_active; evento registrado antes, company confrontada, fora de ordem ignorado, fatura fechada nunca ativa automaticamente.';
