// @vitest-environment node
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const MIGRATIONS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../supabase/migrations",
);
type Row = Record<string, unknown>;
let db: PGlite;
const query = async (sql: string): Promise<Row[]> => (await db.query(sql)).rows as Row[];
const STAFF = "99999999-9999-4999-8999-333333333331";
const OWNER = "88888888-8888-4888-8888-333333333332";
const COMPANY = "11111111-1111-4111-8111-333333333333";
const NALDO_LIKE = "22222222-2222-4222-8222-333333333334";

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto, pg_trgm } });
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE ROLE supabase_admin; CREATE ROLE authenticator;
    CREATE SCHEMA auth; CREATE SCHEMA extensions; CREATE SCHEMA realtime;
    CREATE TABLE auth.users (id uuid PRIMARY KEY, email text,
      raw_user_meta_data jsonb DEFAULT '{}', created_at timestamptz DEFAULT now(), banned_until timestamptz, deleted_at timestamptz, updated_at timestamptz);
    CREATE TABLE auth.sessions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid);
    CREATE TABLE auth.refresh_tokens (id bigint PRIMARY KEY, user_id text, session_id uuid, revoked boolean, updated_at timestamptz);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT NULLIF(current_setting('test.uid', true), '')::uuid $$;
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
      SELECT COALESCE(NULLIF(current_setting('test.role', true), ''), 'authenticated') $$;
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT '{}'::jsonb $$;
    CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
  `);
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  expect(files).toContain("202612230001_superadmin_registration_demo_notifications.sql");
  for (const file of files) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"));
  }
  await db.exec(`
    SELECT set_config('test.uid', '', false);
    SELECT set_config('test.role', 'service_role', false);
    INSERT INTO auth.users (id, email) VALUES
      ('${STAFF}', 'miguel2002.oliveira@outlook.com'),
      ('${OWNER}', 'dono@loja.local');
    INSERT INTO public.platform_staff (user_id, platform_role, active)
    VALUES ('${STAFF}', 'nexa_admin', true);
    INSERT INTO public.user_profiles (id, email, status, is_superadmin)
    VALUES ('${STAFF}', 'miguel2002.oliveira@outlook.com', 'ativo', true) ON CONFLICT (id) DO UPDATE SET status='ativo', is_superadmin=true, company_id=NULL, role='admin', role_id=NULL;
    INSERT INTO public.companies (id, name, timezone, signup_source, desired_plan_code)
    VALUES ('${COMPANY}', 'Loja Nova Teste', 'America/Sao_Paulo', 'instagram', 'pro');
    INSERT INTO public.companies (id, name, timezone, registration_status)
    VALUES ('${NALDO_LIKE}', 'Cliente Existente', 'America/Sao_Paulo', 'approved');
    INSERT INTO public.saas_subscriptions
      (company_id, plan_code, status, owner_name, owner_phone, owner_email)
    VALUES ('${COMPANY}', 'pro', 'pending_activation', 'Dono Teste', '11999990000', 'dono@loja.local');
    INSERT INTO public.user_profiles (id, company_id, email, status, role)
    VALUES ('${OWNER}', '${COMPANY}', 'dono@loja.local', 'pendente', 'admin') ON CONFLICT (id) DO UPDATE SET company_id='${COMPANY}', status='pendente', role='admin', role_id=NULL;
    SELECT set_config('test.uid', '${STAFF}', false);
    SELECT set_config('test.role', 'authenticated', false);
  `);
}, 180_000);

afterAll(async () => {
  await db.close();
});

describe("migration 74 — cadastro, demo, notificações, view-as", () => {
  it("empresa nova entra na fila e gera notificação admin idempotente", async () => {
    const rows = await query(`SELECT public.superadmin_list_registration_queue() AS r`);
    const queue = rows[0].r as Array<Record<string, unknown>>;
    const mine = queue.find((q) => q.name === "Loja Nova Teste");
    expect(mine).toBeTruthy();
    expect(mine?.signup_source).toBe("instagram");
    expect(mine?.setup_paid).toBe(false);
    const notes = await query(
      `SELECT count(*)::int AS n FROM public.admin_email_notifications
        WHERE kind = 'new_registration' AND recipient = 'miguel2002.oliveira@outlook.com'`,
    );
    expect(notes[0].n).toBeGreaterThanOrEqual(1);
  });

  it("pending gera fatura implantação+mensalidade, envia comprovante e só aprova conferido", async () => {
    await db.exec(`SELECT set_config('test.uid', '${OWNER}', false)`);
    const pay = await query(`SELECT public.get_my_registration_payment() AS r`);
    const payment = pay[0].r as Record<string, unknown>;
    expect(payment.payment_state).toBe("awaiting_payment");
    expect(Number(payment.total)).toBe(Number(payment.setup_fee) + Number(payment.monthly_price));
    expect(payment.invoice_id).toBeTruthy();
    // idempotente: segunda chamada reusa a mesma fatura
    const pay2 = await query(`SELECT public.get_my_registration_payment() AS r`);
    expect((pay2[0].r as Record<string, unknown>).invoice_id).toBe(payment.invoice_id);
    const linkMail = await query(
      `SELECT count(*)::int AS n FROM public.admin_email_notifications
        WHERE kind = 'registration_payment_link' AND body LIKE '%auth?mode=payment%'`,
    );
    expect(linkMail[0].n).toBe(1);

    await db.exec(`SELECT set_config('test.uid', '${STAFF}', false)`);
    await expect(
      query(
        `SELECT public.superadmin_review_registration('${COMPANY}', 'approve', 'tentativa sem conferir pagamento')`,
      ),
    ).rejects.toThrow();

    await db.exec(`SELECT set_config('test.uid', '${OWNER}', false)`);
    // Regressão RLS storage: dono pending (status pendente, sem
    // current_company_id) acessa só o próprio company/invoice.
    const access = await query(
      `SELECT public.can_access_registration_proof('${COMPANY}/${payment.invoice_id}/comprovante.pdf') AS own,
              public.can_access_registration_proof('${NALDO_LIKE}/${payment.invoice_id}/comprovante.pdf') AS other_company,
              public.can_access_registration_proof('${COMPANY}/99999999-9999-4999-8999-333333333339/comprovante.pdf') AS other_invoice`,
    );
    expect(access[0]).toMatchObject({ own: true, other_company: false, other_invoice: false });
    await query(
      `SELECT public.submit_registration_payment_proof('${payment.invoice_id}', '${COMPANY}/${payment.invoice_id}/comprovante.pdf', 'comprovante.pdf', 'Pix pago')`,
    );
    const queueRows = await db.exec(`SELECT set_config('test.uid', '${STAFF}', false)`);
    void queueRows;
    const q = await query(`SELECT public.superadmin_list_registration_queue() AS r`);
    const mine = (q[0].r as Array<Record<string, unknown>>).find(
      (x) => x.name === "Loja Nova Teste",
    );
    expect(mine?.payment_state).toBe("awaiting_review");
  });

  it("aprovar ativa assinatura e dono, audita e avisa cliente na fila", async () => {
    await query(
      `SELECT public.superadmin_review_registration('${COMPANY}', 'approve', 'comprovante conferido no extrato')`,
    );
    const rows = await query(`
      SELECT c.registration_status, s.status AS sub_status, s.plan_code, up.status AS owner_status
        FROM public.companies c
        JOIN public.saas_subscriptions s ON s.company_id = c.id
        JOIN public.user_profiles up ON up.id = '${OWNER}'
       WHERE c.id = '${COMPANY}'`);
    expect(rows[0]).toMatchObject({
      registration_status: "approved",
      sub_status: "active",
      plan_code: "pro",
      owner_status: "ativo",
    });
    const audit = await query(
      `SELECT count(*)::int AS n FROM public.superadmin_audit_logs
        WHERE action = 'REGISTRATION_APPROVE' AND target_company_id = '${COMPANY}'`,
    );
    expect(audit[0].n).toBe(1);
  });

  it("demo Enterprise singleton vincula superadmin e semeia produtos/cliente", async () => {
    const rows = await query(`SELECT public.superadmin_ensure_demo_company() AS r`);
    const demo = rows[0].r as { company_id: string };
    await query(`SELECT public.superadmin_ensure_demo_company()`);
    const check = await query(`
      SELECT (SELECT count(*)::int FROM public.companies WHERE is_demo) AS demos,
             (SELECT plan_code FROM public.saas_subscriptions WHERE company_id = '${demo.company_id}') AS plan,
             (SELECT company_id FROM public.user_profiles WHERE id = '${STAFF}') AS staff_company,
             (SELECT count(*)::int FROM public.products WHERE company_id = '${demo.company_id}') AS products,
             (SELECT count(*)::int FROM public.customers WHERE company_id = '${demo.company_id}') AS customers`);
    expect(check[0].demos).toBe(1);
    expect(check[0].plan).toBe("enterprise");
    expect(check[0].staff_company).toBe(demo.company_id);
    expect(Number(check[0].products)).toBeGreaterThanOrEqual(4);
    expect(Number(check[0].customers)).toBeGreaterThanOrEqual(1);
  });

  it("view-as é somente leitura e auditado; cliente existente intacto", async () => {
    const rows = await query(
      `SELECT public.superadmin_view_company_snapshot('${NALDO_LIKE}', 'suporte solicitado pelo cliente') AS r`,
    );
    const snap = rows[0].r as { readonly: boolean };
    expect(snap.readonly).toBe(true);
    const audit = await query(
      `SELECT count(*)::int AS n FROM public.superadmin_audit_logs WHERE action = 'VIEW_AS_READONLY'`,
    );
    expect(audit[0].n).toBe(1);
  });

  it("não-superadmin não acessa fila nem demo", async () => {
    await db.exec(`SELECT set_config('test.uid', '${OWNER}', false)`);
    await expect(query(`SELECT public.superadmin_list_registration_queue()`)).rejects.toThrow();
    await expect(query(`SELECT public.superadmin_ensure_demo_company()`)).rejects.toThrow();
    await db.exec(`SELECT set_config('test.uid', '${STAFF}', false)`);
  });
});
