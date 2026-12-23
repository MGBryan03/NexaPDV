-- Migration 74 — Aprovação de cadastro, empresa demo Enterprise,
-- notificações admin por e-mail (outbox) e view-as somente leitura.
-- Não altera vendas/caixa de empresas existentes. Empresa nova nasce
-- pendente de revisão; existentes são marcadas aprovadas no backfill.

ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS signup_source text,
  ADD COLUMN IF NOT EXISTS desired_plan_code text,
  ADD COLUMN IF NOT EXISTS registration_status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS reviewed_by uuid,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS rejection_reason text;

UPDATE public.companies SET registration_status = 'approved'
 WHERE registration_status = 'pending';

DO $$ BEGIN
  ALTER TABLE public.companies ADD CONSTRAINT chk_companies_registration_status
    CHECK (registration_status IN ('pending','approved','rejected'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_companies_single_demo
  ON public.companies ((true)) WHERE is_demo;

ALTER TABLE public.saas_invoices
  ADD COLUMN IF NOT EXISTS setup_amount numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS monthly_amount numeric NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.admin_email_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL,
  recipient text NOT NULL,
  subject text NOT NULL,
  body text NOT NULL,
  dedupe_key text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','sent','failed')),
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);
ALTER TABLE public.admin_email_notifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS admin_email_notifications_admin_read ON public.admin_email_notifications;
CREATE POLICY admin_email_notifications_admin_read
  ON public.admin_email_notifications FOR SELECT TO authenticated
  USING (public.is_nexa_admin());

CREATE OR REPLACE FUNCTION public.enqueue_admin_email(
  _kind text, _recipient text, _subject text, _body text,
  _dedupe_key text, _payload jsonb DEFAULT '{}'::jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid;
BEGIN
  INSERT INTO public.admin_email_notifications
    (kind, recipient, subject, body, dedupe_key, payload)
  VALUES (_kind, lower(trim(_recipient)), _subject, _body, _dedupe_key,
          coalesce(_payload, '{}'::jsonb))
  ON CONFLICT (dedupe_key) DO NOTHING RETURNING id INTO v_id;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.enqueue_admin_email(text,text,text,text,text,jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_admin_email(text,text,text,text,text,jsonb)
  TO service_role;

-- Novo cadastro: notifica admin (e-mail só avisa; aprovar exige login).
CREATE OR REPLACE FUNCTION public.trg_fn_notify_new_company()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT NEW.is_demo AND NEW.registration_status = 'pending' THEN
    PERFORM public.enqueue_admin_email(
      'new_registration', 'miguel2002.oliveira@outlook.com',
      'NexaPDV: novo comércio aguardando aprovação — ' || NEW.name,
      'Um novo comércio se cadastrou e aguarda sua aprovação.' || chr(10) ||
      'Empresa: ' || NEW.name || chr(10) ||
      'Plano desejado: ' || coalesce(NEW.desired_plan_code, 'essencial') || chr(10) ||
      'Origem: ' || coalesce(NEW.signup_source, 'site') || chr(10) ||
      'Abra a fila em https://nexapdv.tech/superadmin (aba Cadastros) e aprove ou recuse logado como superadmin.',
      'new_registration:' || NEW.id::text,
      jsonb_build_object('company_id', NEW.id));
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_notify_new_company ON public.companies;
CREATE TRIGGER trg_notify_new_company AFTER INSERT ON public.companies
  FOR EACH ROW EXECUTE FUNCTION public.trg_fn_notify_new_company();

-- Pagamento Pix aguardando aprovação.
CREATE OR REPLACE FUNCTION public.trg_fn_notify_pending_invoice()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_name text; v_demo boolean;
BEGIN
  IF NEW.status IN ('pending','overdue') THEN
    SELECT name, is_demo INTO v_name, v_demo FROM public.companies WHERE id = NEW.company_id;
    IF coalesce(v_demo, false) THEN RETURN NEW; END IF;
    PERFORM public.enqueue_admin_email(
      'pix_pending_approval', 'miguel2002.oliveira@outlook.com',
      'NexaPDV: pagamento aguardando aprovação — ' || coalesce(v_name,'empresa'),
      'Há um pagamento Pix aguardando sua aprovação no Superadmin.' || chr(10) ||
      'Empresa: ' || coalesce(v_name,'') || chr(10) ||
      'Valor: R$ ' || to_char(NEW.final_amount, 'FM999999990.00') || chr(10) ||
      'Abra https://nexapdv.tech/superadmin (aba Dados Bancários & PIX).',
      'pix_pending:' || NEW.id::text,
      jsonb_build_object('company_id', NEW.company_id, 'invoice_id', NEW.id));
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_notify_pending_invoice ON public.saas_invoices;
CREATE TRIGGER trg_notify_pending_invoice AFTER INSERT OR UPDATE OF status
  ON public.saas_invoices FOR EACH ROW
  EXECUTE FUNCTION public.trg_fn_notify_pending_invoice();

-- Alertas de vencimento (3 dias) e inadimplência, idempotentes por dia.
CREATE OR REPLACE FUNCTION public.enqueue_billing_alerts()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; v_count integer := 0;
BEGIN
  FOR r IN
    SELECT c.id, c.name, s.status, s.expires_at
      FROM public.companies c
      JOIN public.saas_subscriptions s ON s.company_id = c.id
     WHERE NOT c.is_demo AND c.registration_status = 'approved'
       AND ((s.status = 'active' AND s.expires_at BETWEEN now() AND now() + interval '3 days')
         OR s.status = 'past_due')
  LOOP
    IF public.enqueue_admin_email(
      CASE WHEN r.status = 'past_due' THEN 'billing_overdue' ELSE 'billing_due_3d' END,
      'miguel2002.oliveira@outlook.com',
      CASE WHEN r.status = 'past_due'
           THEN 'NexaPDV: cliente inadimplente — ' || r.name
           ELSE 'NexaPDV: vencimento em até 3 dias — ' || r.name END,
      'Empresa: ' || r.name || chr(10) ||
      'Status: ' || r.status || chr(10) ||
      'Vencimento: ' || coalesce(to_char(r.expires_at, 'DD/MM/YYYY'), '—') || chr(10) ||
      'Detalhes em https://nexapdv.tech/superadmin',
      (CASE WHEN r.status = 'past_due' THEN 'overdue:' ELSE 'due3d:' END)
        || r.id::text || ':' || to_char(now(), 'YYYY-MM-DD'),
      jsonb_build_object('company_id', r.id)) IS NOT NULL THEN
      v_count := v_count + 1;
    END IF;
  END LOOP;
  RETURN v_count;
END $$;
REVOKE ALL ON FUNCTION public.enqueue_billing_alerts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_billing_alerts() TO service_role;

-- Fila de cadastros para o superadmin.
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
      (SELECT jsonb_agg(row_to_json(i) ORDER BY i.created_at DESC) FROM (
         SELECT id, kind, plan_code, amount, final_amount, setup_amount,
                monthly_amount, status, due_date, paid_at, customer_note, created_at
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

CREATE OR REPLACE FUNCTION public.superadmin_review_registration(
  _company_id uuid, _decision text, _justification text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_company public.companies%ROWTYPE; v_plan text; v_owner_email text;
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

  IF lower(trim(_decision)) = 'approve' THEN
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
    trim(_justification), jsonb_build_object('plan_code', v_plan));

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
GRANT EXECUTE ON FUNCTION public.superadmin_review_registration(uuid,text,text) TO authenticated;

-- Empresa demo Enterprise do superadmin (singleton, fora de métricas).
CREATE OR REPLACE FUNCTION public.superadmin_ensure_demo_company()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid;
BEGIN
  IF NOT public.is_nexa_admin() THEN RAISE EXCEPTION 'Apenas superadmin Nexa.'; END IF;
  SELECT id INTO v_id FROM public.companies WHERE is_demo LIMIT 1;
  IF v_id IS NULL THEN
    INSERT INTO public.companies
      (name, business_segment, is_demo, registration_status, signup_source, desired_plan_code)
    VALUES ('NexaPDV Demonstração', 'general_retail', true, 'approved', 'demo_interna', 'enterprise')
    RETURNING id INTO v_id;
  END IF;
  INSERT INTO public.saas_subscriptions
    (company_id, plan_code, status, expires_at, notes, updated_at)
  SELECT v_id, 'enterprise', 'active', now() + interval '10 years',
         'DEMO INTERNA — SEM COBRANÇA', now()
   WHERE NOT EXISTS (SELECT 1 FROM public.saas_subscriptions WHERE company_id = v_id);
  UPDATE public.saas_subscriptions SET plan_code = 'enterprise', status = 'active',
    expires_at = now() + interval '10 years', updated_at = now()
   WHERE company_id = v_id;
  -- Vincula o superadmin à demo para operar caixa/fiado/PDV de verdade.
  UPDATE public.user_profiles SET company_id = v_id, role = 'admin', status = 'ativo'
   WHERE id = auth.uid();
  PERFORM public.superadmin_reset_demo_data();
  INSERT INTO public.superadmin_audit_logs
    (admin_user_id, admin_email, target_company_id, action, justification, metadata)
  VALUES (auth.uid(), coalesce(auth.jwt() ->> 'email','nexa_admin'), v_id,
    'DEMO_ENTER', 'Entrada na empresa demonstração Enterprise', '{}'::jsonb);
  RETURN jsonb_build_object('ok', true, 'company_id', v_id, 'plan_code', 'enterprise');
END $$;
GRANT EXECUTE ON FUNCTION public.superadmin_ensure_demo_company() TO authenticated;

CREATE OR REPLACE FUNCTION public.superadmin_reset_demo_data()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid; v_customer uuid;
BEGIN
  IF NOT public.is_nexa_admin() THEN RAISE EXCEPTION 'Apenas superadmin Nexa.'; END IF;
  SELECT id INTO v_id FROM public.companies WHERE is_demo LIMIT 1;
  IF v_id IS NULL THEN RAISE EXCEPTION 'Empresa demo inexistente.'; END IF;
  INSERT INTO public.products (company_id, name, category, price, cost, stock, is_demo)
  SELECT v_id, x.name, x.category, x.price, x.cost, x.stock, true FROM (VALUES
    ('Café Especial 500g (Demo)','Mercearia',24.90,14.50,48),
    ('Água Mineral 500ml (Demo)','Bebidas',3.50,1.20,120),
    ('Produto acabando (Demo)','Mercearia',9.90,5.00,2),
    ('Chocolate 70% (Demo)','Doces',16.50,8.20,30)
  ) AS x(name,category,price,cost,stock)
  WHERE NOT EXISTS (SELECT 1 FROM public.products p
                     WHERE p.company_id = v_id AND p.name = x.name);
  UPDATE public.products SET stock = CASE WHEN name LIKE 'Produto acabando%' THEN 2 ELSE stock END,
    active = true WHERE company_id = v_id AND is_demo;
  INSERT INTO public.customers (company_id, full_name, phone, credit_limit)
  SELECT v_id, 'Cliente Fiado Demonstração', '(11) 90000-0001', 500
   WHERE NOT EXISTS (SELECT 1 FROM public.customers
                      WHERE company_id = v_id AND full_name = 'Cliente Fiado Demonstração');
  SELECT id INTO v_customer FROM public.customers
   WHERE company_id = v_id AND full_name = 'Cliente Fiado Demonstração' LIMIT 1;
  RETURN jsonb_build_object('ok', true, 'company_id', v_id, 'customer_id', v_customer);
END $$;
GRANT EXECUTE ON FUNCTION public.superadmin_reset_demo_data() TO authenticated;

-- View-as somente leitura: snapshot auditado, sem impersonação.
CREATE OR REPLACE FUNCTION public.superadmin_view_company_snapshot(
  _company_id uuid, _justification text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_result jsonb;
BEGIN
  IF NOT public.is_nexa_admin() THEN RAISE EXCEPTION 'Apenas superadmin Nexa.'; END IF;
  IF length(trim(coalesce(_justification,''))) < 10 THEN
    RAISE EXCEPTION 'Justificativa obrigatória (mínimo 10 caracteres).'; END IF;
  SELECT jsonb_build_object(
    'company', (SELECT row_to_json(c) FROM (
       SELECT id, name, business_segment, is_demo, registration_status, created_at
         FROM public.companies WHERE id = _company_id) c),
    'subscription', (SELECT row_to_json(s) FROM (
       SELECT plan_code, status, expires_at FROM public.saas_subscriptions
        WHERE company_id = _company_id LIMIT 1) s),
    'counts', jsonb_build_object(
      'products', (SELECT count(*) FROM public.products WHERE company_id = _company_id),
      'customers', (SELECT count(*) FROM public.customers WHERE company_id = _company_id),
      'sales', (SELECT count(*) FROM public.sales WHERE company_id = _company_id),
      'open_cash_sessions', (SELECT count(*) FROM public.cash_sessions
                              WHERE company_id = _company_id AND closed_at IS NULL)),
    'fiado_total', (SELECT coalesce(sum(fiado_balance),0) FROM public.customers
                     WHERE company_id = _company_id),
    'recent_sales', (SELECT coalesce(jsonb_agg(row_to_json(x)), '[]'::jsonb) FROM (
       SELECT id, total, status, created_at FROM public.sales
        WHERE company_id = _company_id ORDER BY created_at DESC LIMIT 10) x),
    'readonly', true)
  INTO v_result;
  INSERT INTO public.superadmin_audit_logs
    (admin_user_id, admin_email, target_company_id, action, justification, metadata)
  VALUES (auth.uid(), coalesce(auth.jwt() ->> 'email','nexa_admin'), _company_id,
    'VIEW_AS_READONLY', trim(_justification), '{}'::jsonb);
  RETURN v_result;
END $$;
GRANT EXECUTE ON FUNCTION public.superadmin_view_company_snapshot(uuid,text) TO authenticated;

-- Overview: demo marcada e sem auto-ativar cadastro pendente.
CREATE OR REPLACE FUNCTION public.superadmin_get_overview()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_role text := public.get_platform_role();
  v_companies jsonb;
  v_plans jsonb;
  v_announcements jsonb;
  v_logs jsonb;
  v_audits jsonb;
  v_sessions jsonb;
BEGIN
  IF v_role IS NULL THEN RAISE EXCEPTION 'Acesso negado.'; END IF;

  INSERT INTO public.saas_subscriptions (company_id, plan_code, status)
  SELECT c.id, 'essencial', 'pending_activation' FROM public.companies c
  WHERE NOT c.is_demo AND c.registration_status = 'approved' AND NOT EXISTS (SELECT 1 FROM public.saas_subscriptions s WHERE s.company_id = c.id);

  SELECT coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_companies
  FROM (
    SELECT
      c.id, c.name, c.created_at, c.is_demo, c.registration_status, c.signup_source, s.plan_code,
      coalesce(p.name, 'Essencial') AS plan_name,
      coalesce(p.monthly_price, 0) AS monthly_price,
      s.status, s.expires_at, s.trial_ends_at, s.grace_until,
      p.grace_period_days, s.notes,
      CASE WHEN active_sess.id IS NOT NULL THEN s.owner_name ELSE public.mask_pii_value(s.owner_name, 'name') END AS owner_name,
      CASE WHEN active_sess.id IS NOT NULL THEN s.owner_document ELSE public.mask_pii_value(s.owner_document, 'doc') END AS owner_document,
      CASE WHEN active_sess.id IS NOT NULL THEN s.owner_phone ELSE public.mask_pii_value(s.owner_phone, 'phone') END AS owner_phone,
      CASE WHEN active_sess.id IS NOT NULL THEN s.owner_email ELSE public.mask_pii_value(s.owner_email, 'email') END AS owner_email,
      CASE WHEN active_sess.id IS NOT NULL THEN s.contract_address ELSE public.mask_pii_value(s.contract_address, 'address') END AS contract_address,
      (active_sess.id IS NOT NULL) AS pii_unlocked,
      active_sess.expires_at AS support_session_expires_at,
      s.app_version, s.last_seen_at,
      (SELECT count(*) FROM public.user_profiles up WHERE up.company_id = c.id) AS members_count,
      (SELECT count(*) FROM public.sales sl WHERE sl.company_id = c.id) AS sales_count
    FROM public.companies c
    LEFT JOIN LATERAL (
      SELECT * FROM public.saas_subscriptions sx
       WHERE sx.company_id = c.id
       ORDER BY CASE lower(trim(sx.status))
                  WHEN 'active' THEN 0 WHEN 'ativo' THEN 0
                  WHEN 'trialing' THEN 0 WHEN 'past_due' THEN 0
                  WHEN 'pending_activation' THEN 1
                  WHEN 'suspended' THEN 2 WHEN 'suspenso' THEN 2
                  WHEN 'bloqueado' THEN 2 WHEN 'canceled' THEN 2
                  WHEN 'cancelled' THEN 2 WHEN 'cancelado' THEN 2
                  WHEN 'inativo' THEN 2
                  ELSE 3
                END,
                sx.updated_at DESC NULLS LAST, sx.id
       LIMIT 1
    ) s ON true
    LEFT JOIN public.saas_plans p ON p.code = s.plan_code
    LEFT JOIN LATERAL (
      SELECT id, expires_at FROM public.support_access_sessions sas
      WHERE sas.staff_user_id = auth.uid() AND sas.company_id = c.id
        AND sas.revoked_at IS NULL AND sas.expires_at > now() AND 'view_pii' = ANY(sas.permissions)
      ORDER BY sas.expires_at DESC LIMIT 1
    ) active_sess ON true
    ORDER BY c.created_at DESC
  ) t;

  SELECT coalesce(jsonb_agg(row_to_json(p) ORDER BY p.monthly_price ASC), '[]'::jsonb) INTO v_plans FROM public.saas_plans p;
  SELECT coalesce(jsonb_agg(row_to_json(a) ORDER BY a.created_at DESC), '[]'::jsonb) INTO v_announcements FROM public.saas_announcements a;
  SELECT coalesce(jsonb_agg(row_to_json(l) ORDER BY l.created_at DESC), '[]'::jsonb) INTO v_logs FROM (SELECT * FROM public.saas_system_logs ORDER BY created_at DESC LIMIT 50) l;
  SELECT coalesce(jsonb_agg(row_to_json(au) ORDER BY au.created_at DESC), '[]'::jsonb) INTO v_audits FROM (SELECT * FROM public.superadmin_audit_logs ORDER BY created_at DESC LIMIT 80) au;
  SELECT coalesce(jsonb_agg(row_to_json(ss) ORDER BY ss.created_at DESC), '[]'::jsonb) INTO v_sessions FROM (
    SELECT sas.*, c.name AS company_name FROM public.support_access_sessions sas
    LEFT JOIN public.companies c ON c.id = sas.company_id
    WHERE sas.staff_user_id = auth.uid() OR v_role = 'nexa_admin'
    ORDER BY sas.created_at DESC LIMIT 30
  ) ss;

  RETURN jsonb_build_object(
    'platform_role', v_role, 'aal', coalesce(auth.jwt() ->> 'aal', 'aal1'),
    'companies', v_companies, 'plans', v_plans, 'announcements', v_announcements,
    'logs', v_logs, 'audits', v_audits, 'support_sessions', v_sessions
  );
END;
$$;

