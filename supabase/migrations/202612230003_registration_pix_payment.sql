-- Migration 76 — Pagamento Pix antes da aprovação do cadastro.
-- Cliente pending vê implantação + 1ª mensalidade (catálogo saas_plans),
-- paga via Pix manual configurado em saas_billing_settings, envia
-- comprovante (bucket privado) e aguarda conferência do superadmin.
-- Reusa saas_invoices (uma fatura aberta/empresa, idempotente).

ALTER TABLE public.saas_invoices
  ADD COLUMN IF NOT EXISTS proof_storage_path text,
  ADD COLUMN IF NOT EXISTS proof_file_name text,
  ADD COLUMN IF NOT EXISTS proof_submitted_at timestamptz;

-- Bucket privado de comprovantes (só existe no Supabase real; PGlite pula).
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'storage') THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES ('payment-proofs', 'payment-proofs', false, 10485760,
            ARRAY['application/pdf','image/png','image/jpeg','image/webp'])
    ON CONFLICT (id) DO UPDATE SET public = false,
      file_size_limit = 10485760,
      allowed_mime_types = ARRAY['application/pdf','image/png','image/jpeg','image/webp'];
  END IF;
END $$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'storage') THEN
    DROP POLICY IF EXISTS payment_proofs_insert_own ON storage.objects;
    CREATE POLICY payment_proofs_insert_own ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (bucket_id = 'payment-proofs'
        AND (storage.foldername(name))[1] = public.current_company_id()::text);
    DROP POLICY IF EXISTS payment_proofs_select_own_or_admin ON storage.objects;
    CREATE POLICY payment_proofs_select_own_or_admin ON storage.objects
      FOR SELECT TO authenticated
      USING (bucket_id = 'payment-proofs'
        AND ((storage.foldername(name))[1] = public.current_company_id()::text
             OR public.is_nexa_admin()));
    DROP POLICY IF EXISTS payment_proofs_update_own ON storage.objects;
    CREATE POLICY payment_proofs_update_own ON storage.objects
      FOR UPDATE TO authenticated
      USING (bucket_id = 'payment-proofs'
        AND (storage.foldername(name))[1] = public.current_company_id()::text)
      WITH CHECK (bucket_id = 'payment-proofs'
        AND (storage.foldername(name))[1] = public.current_company_id()::text);
  END IF;
END $$;

-- Fatura de ativação não dispara e-mail "aguardando aprovação" antes do
-- comprovante; o aviso sai no envio do comprovante (RPC abaixo).
CREATE OR REPLACE FUNCTION public.trg_fn_notify_pending_invoice()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_name text; v_demo boolean; v_reg text;
BEGIN
  IF NEW.status IN ('pending','overdue') THEN
    SELECT name, is_demo, registration_status INTO v_name, v_demo, v_reg
      FROM public.companies WHERE id = NEW.company_id;
    IF coalesce(v_demo, false) THEN RETURN NEW; END IF;
    IF v_reg = 'pending' AND NEW.proof_submitted_at IS NULL THEN RETURN NEW; END IF;
    PERFORM public.enqueue_admin_email(
      'pix_pending_approval', 'miguel2002.oliveira@outlook.com',
      'NexaPDV: pagamento aguardando aprovação — ' || coalesce(v_name,'empresa'),
      'Há um pagamento Pix aguardando sua aprovação no Superadmin.' || chr(10) ||
      'Empresa: ' || coalesce(v_name,'') || chr(10) ||
      'Valor: R$ ' || to_char(NEW.final_amount, 'FM999999990.00') || chr(10) ||
      'Abra https://nexapdv.tech/superadmin (aba Cadastros).',
      'pix_pending:' || NEW.id::text,
      jsonb_build_object('company_id', NEW.company_id, 'invoice_id', NEW.id));
  END IF;
  RETURN NEW;
END $$;

-- Tela "Finalize para ativar": dados + fatura idempotente do pending.
CREATE OR REPLACE FUNCTION public.get_my_registration_payment()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_company public.companies%ROWTYPE; v_plan public.saas_plans%ROWTYPE;
  v_inv public.saas_invoices%ROWTYPE; v_bill public.saas_billing_settings%ROWTYPE;
  v_total numeric;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sessão necessária.' USING ERRCODE='42501'; END IF;
  SELECT c.* INTO v_company FROM public.companies c
    JOIN public.user_profiles up ON up.company_id = c.id
   WHERE up.id = auth.uid() LIMIT 1;
  IF NOT FOUND OR v_company.is_demo THEN
    RAISE EXCEPTION 'Cadastro não encontrado.' USING ERRCODE='42501'; END IF;
  SELECT * INTO v_plan FROM public.saas_plans
   WHERE code = coalesce(v_company.desired_plan_code, 'essencial') LIMIT 1;
  SELECT * INTO v_bill FROM public.saas_billing_settings WHERE id = 1;

  IF v_company.registration_status = 'pending' THEN
    SELECT * INTO v_inv FROM public.saas_invoices
     WHERE company_id = v_company.id AND status IN ('pending','overdue')
     ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
    IF NOT FOUND THEN
      v_total := coalesce(v_plan.setup_fee,0) + coalesce(v_plan.monthly_price,0);
      INSERT INTO public.saas_invoices
        (company_id, plan_code, kind, billing_cycle, amount, discount_amount,
         final_amount, setup_amount, monthly_amount, status, payment_method, due_date)
      VALUES (v_company.id, coalesce(v_plan.code,'essencial'), 'activation', 'monthly',
              v_total, 0, v_total, coalesce(v_plan.setup_fee,0),
              coalesce(v_plan.monthly_price,0), 'pending', 'pix', now() + interval '3 days')
      RETURNING * INTO v_inv;
      INSERT INTO public.saas_invoice_events (invoice_id, company_id, actor_user_id, event, metadata)
      VALUES (v_inv.id, v_company.id, auth.uid(), 'registration_invoice_created',
              jsonb_build_object('setup_amount', v_inv.setup_amount,
                                 'monthly_amount', v_inv.monthly_amount));
      -- E-mail retomável ao cliente: saiu da tela, volta pelo link e
      -- faz login para cair direto em "Finalize para ativar".
      PERFORM public.enqueue_admin_email(
        'registration_payment_link',
        coalesce((SELECT email FROM public.user_profiles WHERE id = auth.uid()), ''),
        'NexaPDV: finalize o pagamento para ativar ' || v_company.name,
        'Seu cadastro foi recebido. Para ativar, pague a implantação + primeira mensalidade via Pix e envie o comprovante.' || chr(10) ||
        'Total: R$ ' || to_char(v_inv.final_amount, 'FM999999990.00') || chr(10) ||
        'Continue aqui (faça login com este e-mail): https://nexapdv.tech/auth?mode=payment',
        'registration_payment_link:' || v_company.id::text,
        jsonb_build_object('company_id', v_company.id, 'invoice_id', v_inv.id));
    END IF;
  ELSE
    SELECT * INTO v_inv FROM public.saas_invoices
     WHERE company_id = v_company.id ORDER BY created_at DESC LIMIT 1;
  END IF;

  RETURN jsonb_build_object(
    'company_id', v_company.id, 'company_name', v_company.name,
    'registration_status', v_company.registration_status,
    'rejection_reason', v_company.rejection_reason,
    'plan_code', coalesce(v_plan.code, v_company.desired_plan_code, 'essencial'),
    'plan_name', coalesce(v_plan.name, 'Essencial'),
    'setup_fee', coalesce(v_plan.setup_fee,0),
    'monthly_price', coalesce(v_plan.monthly_price,0),
    'total', coalesce(v_inv.final_amount, coalesce(v_plan.setup_fee,0)+coalesce(v_plan.monthly_price,0)),
    'invoice_id', v_inv.id, 'invoice_status', v_inv.status,
    'due_date', v_inv.due_date, 'customer_note', v_inv.customer_note,
    'proof_file_name', v_inv.proof_file_name,
    'proof_submitted_at', v_inv.proof_submitted_at,
    'payment_state', CASE
      WHEN v_company.registration_status = 'approved' THEN 'approved'
      WHEN v_company.registration_status = 'rejected' THEN 'rejected'
      WHEN v_inv.status = 'paid' THEN 'paid'
      WHEN v_inv.proof_submitted_at IS NOT NULL THEN 'awaiting_review'
      ELSE 'awaiting_payment' END,
    'pix_key', coalesce(v_bill.pix_key,''), 'pix_key_type', coalesce(v_bill.pix_key_type,''),
    'receiver_name', coalesce(v_bill.receiver_name,'NEXAPDV'),
    'receiver_city', coalesce(v_bill.receiver_city,'SAO PAULO'),
    'bank_name', coalesce(v_bill.bank_name,''),
    'support_whatsapp', coalesce(v_bill.support_whatsapp,''));
END $$;
REVOKE ALL ON FUNCTION public.get_my_registration_payment() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_registration_payment() TO authenticated;

-- Envio do comprovante (arquivo já no bucket privado payment-proofs).
CREATE OR REPLACE FUNCTION public.submit_registration_payment_proof(
  _invoice_id uuid, _proof_path text, _file_name text, _note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_inv public.saas_invoices%ROWTYPE; v_company public.companies%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sessão necessária.' USING ERRCODE='42501'; END IF;
  SELECT i.* INTO v_inv FROM public.saas_invoices i
    JOIN public.user_profiles up ON up.company_id = i.company_id
   WHERE i.id = _invoice_id AND up.id = auth.uid() FOR UPDATE OF i;
  IF NOT FOUND THEN RAISE EXCEPTION 'Fatura não encontrada.' USING ERRCODE='42501'; END IF;
  SELECT * INTO v_company FROM public.companies WHERE id = v_inv.company_id;
  IF v_company.registration_status <> 'pending' THEN
    RAISE EXCEPTION 'Cadastro já revisado.'; END IF;
  IF v_inv.status NOT IN ('pending','overdue') THEN
    RAISE EXCEPTION 'Fatura não está aberta para pagamento.'; END IF;
  IF _proof_path IS NULL OR _proof_path NOT LIKE v_inv.company_id::text || '/' || v_inv.id::text || '/%' THEN
    RAISE EXCEPTION 'Comprovante inválido.'; END IF;
  UPDATE public.saas_invoices SET
    proof_storage_path = _proof_path,
    proof_file_name = left(coalesce(_file_name,'comprovante'), 200),
    proof_submitted_at = now(),
    customer_note = nullif(left(trim(coalesce(_note,'')),500),'')
   WHERE id = v_inv.id RETURNING * INTO v_inv;
  INSERT INTO public.saas_invoice_events (invoice_id, company_id, actor_user_id, event, metadata)
  VALUES (v_inv.id, v_inv.company_id, auth.uid(), 'registration_proof_submitted',
          jsonb_build_object('proof_file_name', v_inv.proof_file_name));
  PERFORM public.enqueue_admin_email(
    'registration_proof', 'miguel2002.oliveira@outlook.com',
    'NexaPDV: comprovante aguardando conferência — ' || v_company.name,
    'O comércio ' || v_company.name || ' enviou o comprovante do Pix de ativação.' || chr(10) ||
    'Valor: R$ ' || to_char(v_inv.final_amount, 'FM999999990.00') || chr(10) ||
    'Confira e aprove em https://nexapdv.tech/superadmin (aba Cadastros).',
    'registration_proof:' || v_inv.id::text || ':' || _proof_path,
    jsonb_build_object('company_id', v_inv.company_id, 'invoice_id', v_inv.id));
  RETURN jsonb_build_object('ok', true, 'payment_state', 'awaiting_review',
                            'proof_submitted_at', v_inv.proof_submitted_at);
END $$;
REVOKE ALL ON FUNCTION public.submit_registration_payment_proof(uuid,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_registration_payment_proof(uuid,text,text,text) TO authenticated;

-- Fila com estado do pagamento + comprovante.
CREATE OR REPLACE FUNCTION public.superadmin_list_registration_queue()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_rows jsonb;
BEGIN
  IF NOT public.is_nexa_admin() THEN RAISE EXCEPTION 'Acesso negado.'; END IF;
  SELECT coalesce(jsonb_agg(row_to_json(t) ORDER BY t.created_at ASC), '[]'::jsonb)
    INTO v_rows FROM (
    SELECT c.id AS company_id, c.name, c.created_at, c.business_segment,
      c.signup_source, c.desired_plan_code, c.registration_status,
      s.plan_code, s.status AS subscription_status, s.expires_at,
      s.owner_name, s.owner_phone, s.owner_email,
      coalesce(p.setup_fee, 0) AS setup_fee,
      coalesce(p.monthly_price, 0) AS monthly_price,
      EXISTS (SELECT 1 FROM public.saas_invoices i WHERE i.company_id = c.id
               AND i.status = 'paid' AND i.setup_amount > 0) AS setup_paid,
      EXISTS (SELECT 1 FROM public.saas_invoices i WHERE i.company_id = c.id
               AND i.status = 'paid' AND (i.monthly_amount > 0 OR i.kind IN ('activation','renewal','upgrade'))) AS monthly_paid,
      (SELECT CASE
         WHEN bool_or(i.status = 'paid') THEN 'paid'
         WHEN bool_or(i.proof_submitted_at IS NOT NULL) THEN 'awaiting_review'
         WHEN count(*) > 0 THEN 'awaiting_payment' ELSE 'no_invoice' END
         FROM public.saas_invoices i WHERE i.company_id = c.id
          AND i.status IN ('pending','overdue','paid')) AS payment_state,
      (SELECT jsonb_agg(row_to_json(i) ORDER BY i.created_at DESC) FROM (
         SELECT id, kind, plan_code, amount, final_amount, setup_amount,
                monthly_amount, status, due_date, paid_at, customer_note, created_at,
                proof_storage_path, proof_file_name, proof_submitted_at
           FROM public.saas_invoices WHERE company_id = c.id
          ORDER BY created_at DESC LIMIT 5) i) AS invoices,
      (SELECT up.email FROM public.user_profiles up
        WHERE up.company_id = c.id ORDER BY up.created_at ASC LIMIT 1) AS owner_login_email,
      (SELECT up.status FROM public.user_profiles up
        WHERE up.company_id = c.id ORDER BY up.created_at ASC LIMIT 1) AS owner_status
    FROM public.companies c
    LEFT JOIN public.saas_subscriptions s ON s.company_id = c.id
    LEFT JOIN public.saas_plans p
      ON p.code = coalesce(c.desired_plan_code, s.plan_code, 'essencial')
    WHERE NOT c.is_demo AND c.registration_status = 'pending'
  ) t;
  RETURN v_rows;
END $$;
GRANT EXECUTE ON FUNCTION public.superadmin_list_registration_queue() TO authenticated;

-- Aprovar exige pagamento conferido: fatura paga, comprovante enviado
-- ou confirmação explícita do superadmin (_payment_checked) + justificativa.
DROP FUNCTION IF EXISTS public.superadmin_review_registration(uuid,text,text);
CREATE OR REPLACE FUNCTION public.superadmin_review_registration(
  _company_id uuid, _decision text, _justification text,
  _payment_checked boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_company public.companies%ROWTYPE; v_plan text; v_owner_email text;
  v_inv public.saas_invoices%ROWTYPE; v_has_payment boolean;
BEGIN
  IF NOT public.is_nexa_admin() THEN RAISE EXCEPTION 'Apenas superadmin Nexa.'; END IF;
  IF lower(trim(coalesce(_decision,''))) NOT IN ('approve','reject') THEN
    RAISE EXCEPTION 'Decisão inválida.'; END IF;
  IF length(trim(coalesce(_justification,''))) < 10 THEN
    RAISE EXCEPTION 'Justificativa obrigatória (mínimo 10 caracteres).'; END IF;
  SELECT * INTO v_company FROM public.companies WHERE id = _company_id FOR UPDATE;
  IF NOT FOUND OR v_company.is_demo THEN RAISE EXCEPTION 'Empresa não encontrada.'; END IF;
  IF v_company.registration_status <> 'pending' THEN
    RAISE EXCEPTION 'Cadastro já revisado.'; END IF;
  v_plan := coalesce(v_company.desired_plan_code, 'essencial');
  SELECT email INTO v_owner_email FROM public.user_profiles
   WHERE company_id = _company_id ORDER BY created_at ASC LIMIT 1;
  SELECT * INTO v_inv FROM public.saas_invoices
   WHERE company_id = _company_id AND status IN ('pending','overdue','paid')
   ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  v_has_payment := FOUND AND (v_inv.status = 'paid' OR v_inv.proof_submitted_at IS NOT NULL);

  IF lower(trim(_decision)) = 'approve' THEN
    IF NOT v_has_payment AND NOT coalesce(_payment_checked,false) THEN
      RAISE EXCEPTION 'Pagamento não conferido: aguarde o comprovante ou confirme a conferência no extrato.';
    END IF;
    IF v_inv.id IS NOT NULL AND v_inv.status <> 'paid' THEN
      UPDATE public.saas_invoices SET status = 'paid', paid_at = now(),
        reviewed_by = auth.uid(), reviewed_at = now(),
        review_justification = trim(_justification)
       WHERE id = v_inv.id;
      INSERT INTO public.saas_invoice_events (invoice_id, company_id, actor_user_id, event, justification)
      VALUES (v_inv.id, _company_id, auth.uid(), 'registration_payment_approved', trim(_justification));
    END IF;
    UPDATE public.companies SET registration_status = 'approved',
      reviewed_by = auth.uid(), reviewed_at = now(), rejection_reason = NULL
     WHERE id = _company_id;
    INSERT INTO public.saas_subscriptions
      (company_id, plan_code, status, expires_at, updated_at)
    VALUES (_company_id, v_plan, 'active', now() + interval '30 days', now())
    ON CONFLICT DO NOTHING;
    UPDATE public.saas_subscriptions SET plan_code = v_plan, status = 'active',
      expires_at = CASE WHEN expires_at IS NULL OR expires_at < now()
                        THEN now() + interval '30 days' ELSE expires_at END,
      updated_at = now() WHERE company_id = _company_id;
    UPDATE public.user_profiles SET status = 'ativo' WHERE company_id = _company_id;
    UPDATE public.user_company_memberships SET status = 'ativo', updated_at = now()
     WHERE company_id = _company_id;
  ELSE
    UPDATE public.companies SET registration_status = 'rejected',
      reviewed_by = auth.uid(), reviewed_at = now(),
      rejection_reason = trim(_justification) WHERE id = _company_id;
    UPDATE public.saas_subscriptions SET status = 'suspended', updated_at = now()
     WHERE company_id = _company_id;
  END IF;

  INSERT INTO public.superadmin_audit_logs
    (admin_user_id, admin_email, target_company_id, action, justification, metadata)
  VALUES (auth.uid(), coalesce(auth.jwt() ->> 'email','nexa_admin'), _company_id,
    CASE WHEN lower(trim(_decision)) = 'approve'
         THEN 'REGISTRATION_APPROVE' ELSE 'REGISTRATION_REJECT' END,
    trim(_justification),
    jsonb_build_object('plan_code', v_plan, 'payment_checked', coalesce(_payment_checked,false),
                       'invoice_id', v_inv.id));

  IF v_owner_email IS NOT NULL AND v_owner_email LIKE '%@%' THEN
    PERFORM public.enqueue_admin_email(
      'registration_' || lower(trim(_decision)), v_owner_email,
      CASE WHEN lower(trim(_decision)) = 'approve'
           THEN 'NexaPDV: seu comércio foi aprovado'
           ELSE 'NexaPDV: sobre o seu cadastro' END,
      CASE WHEN lower(trim(_decision)) = 'approve'
           THEN 'Seu comércio ' || v_company.name || ' foi aprovado. Acesse https://nexapdv.tech/auth e entre com seu e-mail.'
           ELSE 'Seu cadastro de ' || v_company.name || ' não foi aprovado neste momento. Fale com o suporte NexaPDV para entender os próximos passos.' END,
      'registration_decision:' || _company_id::text,
      jsonb_build_object('company_id', _company_id));
  END IF;
  RETURN jsonb_build_object('ok', true, 'decision', lower(trim(_decision)),
                            'company_id', _company_id, 'plan_code', v_plan);
END $$;
GRANT EXECUTE ON FUNCTION public.superadmin_review_registration(uuid,text,text,boolean) TO authenticated;

-- Backfill: cadastros pending já existentes (ex.: Teste 01) ganham a
-- fatura de ativação e o e-mail com link retomável, sem pagar nada.
DO $$
DECLARE r record; v_inv_id uuid;
BEGIN
  FOR r IN
    SELECT c.id, c.name, coalesce(p.code,'essencial') AS plan_code,
           coalesce(p.setup_fee,0) AS setup_fee,
           coalesce(p.monthly_price,0) AS monthly_price,
           (SELECT up.email FROM public.user_profiles up
             WHERE up.company_id = c.id ORDER BY up.created_at ASC LIMIT 1) AS owner_email
      FROM public.companies c
      LEFT JOIN public.saas_plans p ON p.code = coalesce(c.desired_plan_code,'essencial')
     WHERE NOT c.is_demo AND c.registration_status = 'pending'
       AND NOT EXISTS (SELECT 1 FROM public.saas_invoices i
                        WHERE i.company_id = c.id AND i.status IN ('pending','overdue'))
  LOOP
    INSERT INTO public.saas_invoices
      (company_id, plan_code, kind, billing_cycle, amount, discount_amount,
       final_amount, setup_amount, monthly_amount, status, payment_method, due_date)
    VALUES (r.id, r.plan_code, 'activation', 'monthly',
            r.setup_fee + r.monthly_price, 0, r.setup_fee + r.monthly_price,
            r.setup_fee, r.monthly_price, 'pending', 'pix', now() + interval '3 days')
    RETURNING id INTO v_inv_id;
    IF r.owner_email IS NOT NULL AND r.owner_email LIKE '%@%' THEN
      PERFORM public.enqueue_admin_email(
        'registration_payment_link', r.owner_email,
        'NexaPDV: finalize o pagamento para ativar ' || r.name,
        'Seu cadastro foi recebido. Para ativar, pague a implantação + primeira mensalidade via Pix e envie o comprovante.' || chr(10) ||
        'Total: R$ ' || to_char(r.setup_fee + r.monthly_price, 'FM999999990.00') || chr(10) ||
        'Continue aqui (faça login com este e-mail): https://nexapdv.tech/auth?mode=payment',
        'registration_payment_link:' || r.id::text,
        jsonb_build_object('company_id', r.id, 'invoice_id', v_inv_id));
    END IF;
  END LOOP;
END $$;
