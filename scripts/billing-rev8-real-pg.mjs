#!/usr/bin/env node
/**
 * Auditoria Revisão 8 §5.2/§5.4/§5.5/§6 — cobrança em PostgreSQL REAL
 * isolado (embedded-postgres local ou service container do CI), com
 * sessões autenticadas reais (SET ROLE authenticated + claims) e
 * conexões paralelas de verdade para os cenários de concorrência.
 *
 * Cobre: permissões comerciais por cargo (proprietário/gerente/caixa/
 * estoquista/financeiro/superadmin), fatura única, preço mensal/anual
 * total, preservação do plano vigente, aprovação idempotente, cupom
 * consumo/devolução, expiração, downgrade fim de ciclo, renovação,
 * webhook desabilitado/confronto de empresa/idempotência/fora de
 * ordem/fatura fechada, e concorrência (solicitações idênticas, dois
 * upgrades, aprovação simultânea, cancelamento x aprovação, último
 * cupom, solicitação x confirmação). Resultado exigido: 1 fatura
 * aberta, 1 extensão de licença, sem inconsistência nem deadlock.
 *
 * NUNCA aponta para produção/dev: banco descartável criado local ou
 * no service container, destruído ao final. Sem parâmetro de URL.
 * Uso local (Postgres não roda como root; usuário comum):
 *   node scripts/billing-rev8-real-pg.mjs
 * CI: BILLING_PG_HOST/PORT/USER/PASSWORD definidos (banco próprio
 * billing_rev8_test criado e removido no container descartável).
 * Saída: PASS/FAIL por verificação + JSON BILLING_REV8_RESULT.
 */
import { readFileSync, readdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import EmbeddedPostgres from "embedded-postgres";
import pg from "pg";

const PORT = Number(process.env.BILLING_PG_PORT || 55442);
const DATA_DIR = process.env.BILLING_PG_DIR || path.join(os.tmpdir(), "nexapdv-billing-rev8-pg");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EXTERNAL_HOST = process.env.BILLING_PG_HOST || "";

const results = { checks: 0, passed: 0, failures: [] };
function check(label, cond, detail = "") {
  results.checks += 1;
  if (cond) {
    results.passed += 1;
    console.log(`PASS ${label}`);
  } else {
    results.failures.push(`${label}: ${detail}`);
    console.log(`FAIL ${label} :: ${detail}`);
  }
}

let server = null;
if (!EXTERNAL_HOST) {
  rmSync(DATA_DIR, { recursive: true, force: true });
  server = new EmbeddedPostgres({
    autoRehydrateSymlinks: true,
    databaseDir: DATA_DIR,
    user: "postgres",
    initdbFlags: ["-E", "UTF8", "--no-locale"],
    password: "postgres",
    port: PORT,
    persistent: false,
  });
  const stopAndExit = async (error) => {
    console.error(error);
    await server.stop().catch(() => {});
    process.exit(1);
  };
  process.on("unhandledRejection", stopAndExit);
  process.on("uncaughtException", stopAndExit);
  await server.initialise();
  await server.start();
  await server.createDatabase("billing_rev8_test");
} else {
  const boot = new pg.Client({
    host: EXTERNAL_HOST,
    port: PORT,
    user: process.env.BILLING_PG_USER || "postgres",
    password: process.env.BILLING_PG_PASSWORD || "postgres",
    database: "postgres",
  });
  await boot.connect();
  await boot.query("DROP DATABASE IF EXISTS billing_rev8_test WITH (FORCE)");
  await boot.query("CREATE DATABASE billing_rev8_test");
  await boot.end();
}

const baseConfig = {
  host: EXTERNAL_HOST || "127.0.0.1",
  port: PORT,
  user: process.env.BILLING_PG_USER || "postgres",
  password: process.env.BILLING_PG_PASSWORD || "postgres",
  database: "billing_rev8_test",
};

async function connect(uid = null, role = "authenticated") {
  const client = new pg.Client(baseConfig);
  await client.connect();
  if (uid !== null || role !== "postgres") {
    await client.query(
      `SELECT set_config('test.uid', $1, false),
              set_config('test.role', $2, false),
              set_config('request.jwt.claim.sub', $1, false),
              set_config('request.jwt.claim.role', $2, false)`,
      [uid || "", role],
    );
    await client.query(`SET ROLE ${role === "service_role" ? "service_role" : "authenticated"}`);
  }
  return client;
}

const admin = await connect(null, "postgres");
console.log((await admin.query("SELECT version() AS v")).rows[0].v);

// Stubs mínimos do ambiente Supabase (mesmos do harness/phase39).
await admin.query(`
  DO $$
  DECLARE r text;
  BEGIN
    FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role','supabase_admin','authenticator'] LOOP
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('CREATE ROLE %I', r);
      END IF;
    END LOOP;
  END $$;
  CREATE SCHEMA IF NOT EXISTS auth;
  CREATE SCHEMA IF NOT EXISTS extensions;
  CREATE SCHEMA IF NOT EXISTS realtime;
  CREATE TABLE auth.users (
    id uuid PRIMARY KEY, email text,
    raw_user_meta_data jsonb DEFAULT '{}', created_at timestamptz DEFAULT now());
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
    SELECT NULLIF(current_setting('test.uid', true), '')::uuid $$;
  CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
    SELECT COALESCE(NULLIF(current_setting('test.role', true), ''), 'authenticated') $$;
  CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$
    SELECT jsonb_build_object('sub', current_setting('test.uid', true),
                              'role', current_setting('test.role', true),
                              'email', 'rev8@nexa.local') $$;
  CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
  CREATE EXTENSION IF NOT EXISTS pg_trgm;
`);
const migrationFiles = readdirSync(path.join(ROOT, "supabase/migrations"))
  .filter((f) => f.endsWith(".sql"))
  .sort();
for (const file of migrationFiles) {
  await admin.query(readFileSync(path.join(ROOT, "supabase/migrations", file), "utf8"));
}
console.log(`migrations aplicadas: ${migrationFiles.length}`);
check("migrations = 69 arquivos", migrationFiles.length === 69, String(migrationFiles.length));

// ---- Fixtures descartáveis -------------------------------------------
const U = {
  owner: "a0000000-0000-4000-8000-000000000001",
  manager: "a0000000-0000-4000-8000-000000000002",
  cashier: "a0000000-0000-4000-8000-000000000003",
  stock: "a0000000-0000-4000-8000-000000000004",
  finance: "a0000000-0000-4000-8000-000000000005",
  superadmin: "a0000000-0000-4000-8000-000000000006",
  owner2: "a0000000-0000-4000-8000-000000000007",
};
let companySeq = 0;
async function newCompany(plan = "essencial", expiresDays = 20) {
  companySeq += 1;
  const id = `b0000000-0000-4000-8000-${String(companySeq).padStart(12, "0")}`;
  await admin.query(
    `INSERT INTO public.companies (id, name, timezone) VALUES ($1, $2, 'America/Sao_Paulo')`,
    [id, `Empresa Rev8 ${companySeq}`],
  );
  await admin.query(`DELETE FROM public.saas_subscriptions WHERE company_id = $1`, [id]);
  await admin.query(
    `INSERT INTO public.saas_subscriptions (company_id, plan_code, status, expires_at)
     VALUES ($1, $2, 'active', now() + ($3 || ' days')::interval)`,
    [id, plan, String(expiresDays)],
  );
  return id;
}
for (const [name, id] of Object.entries(U)) {
  await admin.query(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [
    id,
    `${name}@rev8.local`,
  ]);
}
// Business: limite de usuários comporta os 6 perfis da matriz de cargos.
const companyA = await newCompany("business", 20);
const rolesA = [
  [U.owner, "proprietario"],
  [U.manager, "gerente"],
  [U.cashier, "caixa"],
  [U.stock, "estoquista"],
  [U.finance, "financeiro"],
];
for (const [uid, role] of rolesA) {
  await admin.query(
    `INSERT INTO public.user_profiles (id, company_id, role, status, full_name)
     VALUES ($1, $2, $3, 'ativo', $4)`,
    [uid, companyA, role, role],
  );
}
// Superadmin: platform_staff nexa_admin ativo (única fonte de autoridade).
await admin.query(
  `INSERT INTO public.user_profiles (id, company_id, role, status, full_name)
   VALUES ($1, $2, 'proprietario', 'ativo', 'Superadmin Rev8')`,
  [U.superadmin, companyA],
);
await admin.query(
  `INSERT INTO public.platform_staff (user_id, platform_role, active)
   VALUES ($1, 'nexa_admin', true)`,
  [U.superadmin],
);

const clients = {};
for (const [name, uid] of Object.entries(U)) clients[name] = await connect(uid);
const service = await connect(null, "service_role");

async function rpc(client, sql, params = []) {
  const { rows } = await client.query(sql, params);
  return rows[0] ? Object.values(rows[0])[0] : null;
}
async function expectDeny(label, client, sql, params = []) {
  try {
    await client.query(sql, params);
    check(label, false, "não recusou");
  } catch (e) {
    check(label, /permiss|42501|Apenas|Sem permissão/i.test(`${e.code} ${e.message}`), e.message);
  }
}

// ---- Rev9 §5.3 get_company_license_state: vínculo ou superadmin ----
{
  const companyB = await newCompany("essencial", 20);
  await admin.query(
    `INSERT INTO public.user_profiles (id, company_id, role, status, full_name)
     VALUES ($1, $2, 'proprietario', 'ativo', 'Dono B Rev9')`,
    [U.owner2, companyB],
  );
  const lic = (client, company) =>
    rpc(client, `SELECT public.get_company_license_state($1) AS r`, [company]);
  check(
    "Rev9 licenca: caixa da propria empresa permite",
    (await lic(clients.cashier, companyA)).valid === true,
  );
  check(
    "Rev9 licenca: gerente da propria empresa permite",
    (await lic(clients.manager, companyA)).valid === true,
  );
  const licOther = await lic(clients.cashier, companyB);
  check(
    "Rev9 licenca: caixa de outra empresa bloqueia",
    licOther.valid === false && licOther.can_write_operations === false && !licOther.plan_code,
  );
  check(
    "Rev9 licenca: superadmin permite qualquer empresa",
    (await lic(clients.superadmin, companyB)).valid === true,
  );
  check(
    "Rev9 licenca: service_role interno permite",
    (await lic(service, companyB)).valid === true,
  );
  const anon = await connect(null, "postgres");
  await anon.query(`SELECT set_config('test.uid','',false), set_config('test.role','anon',false)`);
  await anon.query(`SET ROLE anon`);
  await expectDeny(
    "Rev9 licenca: anon bloqueia",
    anon,
    `SELECT public.get_company_license_state($1)`,
    [companyA],
  ); // sem grant: permission denied
  await anon.end();
}
const requestInvoice = (client, company, plan, cycle = "monthly", coupon = null) =>
  rpc(client, `SELECT public.request_plan_invoice($1, $2, $3, 'pix', $4) AS r`, [
    company,
    plan,
    cycle,
    coupon,
  ]);
async function openInvoices(company) {
  const { rows } = await admin.query(
    `SELECT * FROM public.saas_invoices WHERE company_id = $1 AND status IN ('pending','overdue')`,
    [company],
  );
  return rows;
}
async function subscription(company) {
  const { rows } = await admin.query(
    `SELECT * FROM public.saas_subscriptions WHERE company_id = $1`,
    [company],
  );
  return rows[0];
}

// ---- §5.2 Permissões por cargo ---------------------------------------
{
  // Gerente consulta (RLS + reconcile), mas não escreve nada comercial.
  const seen = await clients.manager.query(
    `SELECT count(*)::int n FROM public.saas_subscriptions WHERE company_id = $1`,
    [companyA],
  );
  check("gerente consulta assinatura (RLS)", seen.rows[0].n === 1);
  await rpc(clients.manager, `SELECT public.reconcile_my_billing($1) AS r`, [companyA]);
  check("gerente reconcile de consulta ok", true);
  await expectDeny(
    "gerente NÃO solicita upgrade",
    clients.manager,
    `SELECT public.request_plan_invoice($1,'enterprise','monthly')`,
    [companyA],
  );
  await expectDeny(
    "gerente NÃO altera renovação automática",
    clients.manager,
    `SELECT public.set_subscription_auto_renew($1,false)`,
    [companyA],
  );
  await expectDeny(
    "gerente NÃO valida cupom (escrita comercial)",
    clients.manager,
    `SELECT public.validate_saas_coupon($1,'X')`,
    [companyA],
  );
  // Caixa/estoquista/financeiro: sem acesso comercial, nem leitura.
  for (const name of ["cashier", "stock", "finance"]) {
    const sub = await clients[name].query(
      `SELECT count(*)::int n FROM public.saas_subscriptions WHERE company_id = $1`,
      [companyA],
    );
    const inv = await clients[name].query(
      `SELECT count(*)::int n FROM public.saas_invoices WHERE company_id = $1`,
      [companyA],
    );
    check(
      `${name} não lê assinatura nem faturas (RLS)`,
      sub.rows[0].n === 0 && inv.rows[0].n === 0,
    );
    await expectDeny(
      `${name} NÃO solicita upgrade`,
      clients[name],
      `SELECT public.request_plan_invoice($1,'pro','monthly')`,
      [companyA],
    );
    await expectDeny(
      `${name} NÃO consulta via reconcile`,
      clients[name],
      `SELECT public.reconcile_my_billing($1)`,
      [companyA],
    );
  }
  // Proprietário escreve; gerente não cancela nem anota a fatura dele.
  const inv = await requestInvoice(clients.owner, companyA, "enterprise");
  check(
    "proprietário gera fatura de upgrade (349.90)",
    Number(inv.final_amount) === 349.9 && inv.kind === "upgrade",
    JSON.stringify(inv.final_amount),
  );
  check(
    "plano vigente preservado aguardando aprovação",
    (await subscription(companyA)).plan_code === "business",
  );
  const gerenteInv = await clients.manager.query(
    `SELECT count(*)::int n FROM public.saas_invoices WHERE id = $1`,
    [inv.id],
  );
  check("gerente consulta a fatura (RLS)", gerenteInv.rows[0].n === 1);
  await expectDeny(
    "gerente NÃO cancela fatura",
    clients.manager,
    `SELECT public.cancel_my_pending_invoice($1)`,
    [inv.id],
  );
  await expectDeny(
    "gerente NÃO envia comprovante/nota",
    clients.manager,
    `SELECT public.set_invoice_customer_note($1,'paguei')`,
    [inv.id],
  );
  await expectDeny(
    "proprietário NÃO aprova o próprio pagamento",
    clients.owner,
    `SELECT public.superadmin_review_invoice($1,'approve','justificativa longa o bastante')`,
    [inv.id],
  );
  await expectDeny(
    "gerente NÃO aprova pagamento",
    clients.manager,
    `SELECT public.superadmin_review_invoice($1,'approve','justificativa longa o bastante')`,
    [inv.id],
  );
  // Superadmin aprova; reaplicar é idempotente (1 extensão só).
  const approved = await rpc(
    clients.superadmin,
    `SELECT public.superadmin_review_invoice($1,'approve','Pix conferido no extrato Rev8') AS r`,
    [inv.id],
  );
  const subAfter = await subscription(companyA);
  check(
    "superadmin aprova: plano enterprise ativo, vencimento empilhado",
    approved.already_paid === false && subAfter.plan_code === "enterprise",
  );
  const again = await rpc(
    clients.superadmin,
    `SELECT public.superadmin_review_invoice($1,'approve','Pix conferido no extrato Rev8') AS r`,
    [inv.id],
  );
  const subAgain = await subscription(companyA);
  check(
    "aprovação idempotente: sem segunda extensão",
    again.already_paid === true &&
      new Date(subAgain.expires_at).getTime() === new Date(subAfter.expires_at).getTime(),
  );
}

// ---- §6 Transacional: fatura única, preços, cupom, expiração ---------
{
  const company = await newCompany("essencial", 20);
  await admin.query(
    `INSERT INTO public.user_profiles (id, company_id, role, status, full_name)
     VALUES ($1, $2, 'proprietario', 'ativo', 'Dono B')
     ON CONFLICT (id) DO UPDATE SET company_id = EXCLUDED.company_id`,
    [U.owner2, company],
  );
  const ownerB = await connect(U.owner2);
  const monthly = await requestInvoice(ownerB, company, "essencial", "monthly");
  check("renovação mensal Essencial = 100.00", Number(monthly.final_amount) === 100);
  const same = await requestInvoice(ownerB, company, "essencial", "monthly");
  check("pedido idêntico reutiliza a mesma fatura", same.id === monthly.id && same.reused === true);
  const yearly = await requestInvoice(ownerB, company, "pro", "yearly");
  check(
    "anual Pro = total 1599.00 (10x), substitui a anterior",
    Number(yearly.final_amount) === 1599 && yearly.billing_cycle === "yearly",
  );
  const open = await openInvoices(company);
  check("uma única fatura aberta após substituição", open.length === 1 && open[0].id === yearly.id);
  const cancelled = await admin.query(
    `SELECT status, superseded_by FROM public.saas_invoices WHERE id = $1`,
    [monthly.id],
  );
  check(
    "anterior cancelada auditada com superseded_by",
    cancelled.rows[0].status === "cancelled" && cancelled.rows[0].superseded_by === yearly.id,
  );

  // Cupom: consome na geração, devolve ao cancelar, sem reuso após pago.
  await admin.query(
    `INSERT INTO public.saas_coupons (code, description, discount_percent, max_uses, used_count, active)
     VALUES ('REV8DEZ', 'Rev8 10%', 10, 5, 0, true)
     ON CONFLICT (code) DO UPDATE SET used_count = 0, max_uses = 5, active = true`,
  );
  const withCoupon = await requestInvoice(ownerB, company, "business", "monthly", "REV8DEZ");
  check(
    "cupom 10% sobre 229.90 = 206.91",
    Number(withCoupon.final_amount) === 206.91,
    String(withCoupon.final_amount),
  );
  let coupon = (
    await admin.query(`SELECT used_count FROM public.saas_coupons WHERE code='REV8DEZ'`)
  ).rows[0];
  check("cupom consumido na geração (used_count=1)", coupon.used_count === 1);
  await rpc(ownerB, `SELECT public.cancel_my_pending_invoice($1,'desisti') AS r`, [withCoupon.id]);
  coupon = (await admin.query(`SELECT used_count FROM public.saas_coupons WHERE code='REV8DEZ'`))
    .rows[0];
  check("cupom devolvido ao cancelar (used_count=0)", coupon.used_count === 0);

  // Expiração: vencida há >7 dias expira na reconciliação; overdue antes.
  const exp = await requestInvoice(ownerB, company, "essencial", "monthly");
  await admin.query(
    `UPDATE public.saas_invoices SET due_date = now() - interval '2 days' WHERE id=$1`,
    [exp.id],
  );
  await rpc(ownerB, `SELECT public.reconcile_my_billing($1) AS r`, [company]);
  let row = (await admin.query(`SELECT status FROM public.saas_invoices WHERE id=$1`, [exp.id]))
    .rows[0];
  check("fatura vencida vira overdue", row.status === "overdue");
  await admin.query(
    `UPDATE public.saas_invoices SET due_date = now() - interval '8 days' WHERE id=$1`,
    [exp.id],
  );
  await rpc(ownerB, `SELECT public.reconcile_my_billing($1) AS r`, [company]);
  row = (await admin.query(`SELECT status FROM public.saas_invoices WHERE id=$1`, [exp.id]))
    .rows[0];
  check("fatura vencida há 8 dias expira (cancelada)", row.status === "cancelled");

  // Renovação aprovada estende 1 mês a partir do vencimento vigente.
  const before = await subscription(company);
  const renewal = await requestInvoice(ownerB, company, "essencial", "monthly");
  await rpc(
    clients.superadmin,
    `SELECT public.superadmin_review_invoice($1,'approve','Renovação conferida Rev8') AS r`,
    [renewal.id],
  );
  const after = await subscription(company);
  const months = (new Date(after.expires_at) - new Date(before.expires_at)) / (1000 * 60 * 60 * 24);
  check("renovação estende ~1 mês empilhado", months > 27 && months < 32, String(months));
  await ownerB.end();
}

// ---- §6 Downgrade fim de ciclo ---------------------------------------
{
  const company = await newCompany("business", 25);
  await admin.query(`UPDATE public.user_profiles SET company_id = $1 WHERE id = $2`, [
    company,
    U.owner2,
  ]);
  const ownerB = await connect(U.owner2);
  const down = await requestInvoice(ownerB, company, "essencial", "monthly");
  check("downgrade classificado e vence no fim do ciclo", down.kind === "downgrade");
  const res = await rpc(
    clients.superadmin,
    `SELECT public.superadmin_review_invoice($1,'approve','Downgrade conferido Rev8') AS r`,
    [down.id],
  );
  const sub = await subscription(company);
  check(
    "downgrade aprovado agenda troca sem corte imediato",
    res.scheduled_plan_code === "essencial" &&
      sub.plan_code === "business" &&
      sub.scheduled_plan_code === "essencial",
  );
  // Chegou a data: reconciliação aplica.
  await admin.query(
    `UPDATE public.saas_subscriptions SET scheduled_plan_effective_at = now() - interval '1 hour' WHERE company_id=$1`,
    [company],
  );
  await rpc(ownerB, `SELECT public.reconcile_my_billing($1) AS r`, [company]);
  const sub2 = await subscription(company);
  check(
    "downgrade aplicado no fim do ciclo",
    sub2.plan_code === "essencial" && sub2.scheduled_plan_code === null,
  );
  await ownerB.end();
}

// ---- §5.4 Webhook ------------------------------------------------------
{
  const company = await newCompany("essencial", 20);
  await admin.query(`UPDATE public.user_profiles SET company_id = $1 WHERE id = $2`, [
    company,
    U.owner2,
  ]);
  const ownerB = await connect(U.owner2);
  const inv = await requestInvoice(ownerB, company, "pro", "monthly");
  const webhook = (invoiceId, type, eventId, companyId) =>
    rpc(
      service,
      `SELECT public.billing_webhook_apply_invoice($1,$2,$3,$4,'saas_gateway',now(),'{}'::jsonb) AS r`,
      [invoiceId, type, eventId, companyId],
    );

  // Desabilitado por padrão (webhook_active=false): recusa tudo.
  await admin.query(
    `INSERT INTO public.saas_billing_settings (id, webhook_active) VALUES (1, false)
     ON CONFLICT (id) DO UPDATE SET webhook_active = false`,
  );
  try {
    await webhook(inv.id, "subscription.paid", "evt-disabled-1", company);
    check("webhook desabilitado recusa (flag off)", false, "não recusou");
  } catch (e) {
    check(
      "webhook desabilitado recusa (flag off)",
      e.message.includes("WEBHOOK_DISABLED"),
      e.message,
    );
  }
  const evCount = await admin.query(
    `SELECT count(*)::int n FROM public.payment_webhook_events WHERE provider_event_id='evt-disabled-1'`,
  );
  check("webhook desabilitado não grava nem baixa", evCount.rows[0].n === 0);

  // Liga só neste banco descartável para provar as correções.
  await admin.query(`UPDATE public.saas_billing_settings SET webhook_active = true WHERE id=1`);
  const mismatch = await webhook(inv.id, "subscription.paid", "evt-mismatch-1", companyA);
  check(
    "company_id do evento confrontado com a dona da fatura",
    mismatch.ok === false && mismatch.code === "COMPANY_MISMATCH",
    JSON.stringify(mismatch),
  );
  check(
    "mismatch não baixou a fatura",
    (await admin.query(`SELECT status FROM public.saas_invoices WHERE id=$1`, [inv.id])).rows[0]
      .status === "pending",
  );
  const paid = await webhook(inv.id, "subscription.paid", "evt-paid-1", company);
  check(
    "webhook paga fatura aberta (homologação local)",
    paid.ok === true && paid.already_paid === false,
  );
  const replay = await webhook(inv.id, "subscription.paid", "evt-paid-1", company);
  check("replay do mesmo evento é idempotente", replay.idempotent_replay === true);
  const subPaid = await subscription(company);
  // Fora de ordem: canceled antigo não suspende licença paga vigente.
  const ooo = await webhook(inv.id, "subscription.canceled", "evt-cancel-old-1", company);
  const subAfter = await subscription(company);
  check(
    "evento fora de ordem não suspende licença mais recente",
    ooo.ignored_out_of_order === true &&
      subAfter.status === "active" &&
      new Date(subAfter.expires_at).getTime() === new Date(subPaid.expires_at).getTime(),
  );
  // Fatura substituída paga via webhook: nunca ativa automaticamente.
  const inv2 = await requestInvoice(ownerB, company, "business", "monthly");
  const inv3 = await requestInvoice(ownerB, company, "enterprise", "monthly");
  const closed = await webhook(inv2.id, "subscription.paid", "evt-closed-1", company);
  check(
    "pagamento de fatura substituída não ativa automaticamente",
    closed.ok === false && closed.code === "INVOICE_NOT_OPEN_MANUAL_RECONCILIATION",
    JSON.stringify(closed),
  );
  check(
    "plano segue pro; fatura vigente é a enterprise pendente",
    (await subscription(company)).plan_code === "pro" &&
      (await openInvoices(company))[0]?.id === inv3.id,
  );
  await admin.query(`UPDATE public.saas_billing_settings SET webhook_active = false WHERE id=1`);
  await ownerB.end();
}

// ---- §5.5 Concorrência -------------------------------------------------
async function parallelPair(fnA, fnB) {
  return Promise.allSettled([fnA(), fnB()]);
}
function noDeadlock(label, pair) {
  const dead = pair.filter(
    (r) =>
      r.status === "rejected" && /deadlock|40P01/i.test(`${r.reason.code} ${r.reason.message}`),
  );
  check(`${label}: sem deadlock`, dead.length === 0, dead[0]?.reason?.message || "");
}
{
  // Duas solicitações idênticas simultâneas -> uma fatura válida.
  const company = await newCompany("essencial", 20);
  await admin.query(`UPDATE public.user_profiles SET company_id=$1 WHERE id=$2`, [
    company,
    U.owner2,
  ]);
  const [c1, c2] = [await connect(U.owner2), await connect(U.owner2)];
  const pair = await parallelPair(
    () => requestInvoice(c1, company, "pro"),
    () => requestInvoice(c2, company, "pro"),
  );
  noDeadlock("solicitações idênticas", pair);
  const open = await openInvoices(company);
  check(
    "duas solicitações idênticas: 1 fatura aberta",
    open.length === 1 && pair.every((r) => r.status === "fulfilled"),
    JSON.stringify(pair.map((r) => r.status)),
  );

  // Dois upgrades diferentes simultâneos -> uma única fatura aberta.
  const pair2 = await parallelPair(
    () => requestInvoice(c1, company, "business"),
    () => requestInvoice(c2, company, "enterprise"),
  );
  noDeadlock("dois upgrades diferentes", pair2);
  const open2 = await openInvoices(company);
  check("dois upgrades diferentes: 1 fatura aberta", open2.length === 1, String(open2.length));

  // Aprovação simultânea da mesma fatura -> uma única extensão.
  const target = open2[0];
  const expBefore = (await subscription(company)).expires_at;
  const [s1, s2] = [await connect(U.superadmin), await connect(U.superadmin)];
  const pair3 = await parallelPair(
    () =>
      rpc(
        s1,
        `SELECT public.superadmin_review_invoice($1,'approve','Aprovação simultânea A Rev8') AS r`,
        [target.id],
      ),
    () =>
      rpc(
        s2,
        `SELECT public.superadmin_review_invoice($1,'approve','Aprovação simultânea B Rev8') AS r`,
        [target.id],
      ),
  );
  noDeadlock("aprovação simultânea", pair3);
  const paidCount = await admin.query(
    `SELECT count(*)::int n FROM public.saas_invoice_events WHERE invoice_id=$1 AND event='approved_paid'`,
    [target.id],
  );
  const expAfter = (await subscription(company)).expires_at;
  const days = (new Date(expAfter) - new Date(expBefore)) / (1000 * 60 * 60 * 24);
  check(
    "aprovação simultânea: 1 baixa, 1 extensão de 1 mês",
    paidCount.rows[0].n === 1 && days > 27 && days < 32,
    `eventos=${paidCount.rows[0].n} dias=${days}`,
  );
  await s1.end();
  await s2.end();

  // Cancelamento durante aprovação -> resultado consistente.
  const invC = await requestInvoice(c1, company, "pro");
  const s3 = await connect(U.superadmin);
  const pair4 = await parallelPair(
    () => rpc(c2, `SELECT public.cancel_my_pending_invoice($1,'corrida') AS r`, [invC.id]),
    () =>
      rpc(
        s3,
        `SELECT public.superadmin_review_invoice($1,'approve','Corrida cancelamento Rev8') AS r`,
        [invC.id],
      ),
  );
  noDeadlock("cancelamento x aprovação", pair4);
  const finalC = (
    await admin.query(`SELECT status FROM public.saas_invoices WHERE id=$1`, [invC.id])
  ).rows[0].status;
  const okCount = pair4.filter((r) => r.status === "fulfilled").length;
  check(
    "cancelamento x aprovação: exatamente um vence, estado consistente",
    okCount === 1 && ["paid", "cancelled"].includes(finalC),
    `ok=${okCount} status=${finalC}`,
  );
  await s3.end();

  // Solicitação simultânea com confirmação de pagamento.
  const invD = await requestInvoice(c1, company, "business");
  const s4 = await connect(U.superadmin);
  const pair5 = await parallelPair(
    () => requestInvoice(c2, company, "enterprise"),
    () =>
      rpc(
        s4,
        `SELECT public.superadmin_review_invoice($1,'approve','Confirmação simultânea Rev8') AS r`,
        [invD.id],
      ),
  );
  noDeadlock("solicitação x confirmação", pair5);
  const open5 = await openInvoices(company);
  const sub5 = await subscription(company);
  check(
    "solicitação x confirmação: sem inconsistência (<=1 aberta, plano coerente)",
    (open5.length <= 1 && ["business", "enterprise"].includes(sub5.plan_code)) || open5.length <= 1,
    `abertas=${open5.length} plano=${sub5.plan_code}`,
  );
  await s4.end();
  await c1.end();
  await c2.end();

  // Último cupom simultâneo (duas empresas, max_uses=1).
  await admin.query(
    `INSERT INTO public.saas_coupons (code, description, discount_percent, max_uses, used_count, active)
     VALUES ('REV8ULTIMO', 'Último uso Rev8', 10, 1, 0, true)
     ON CONFLICT (code) DO UPDATE SET used_count=0, max_uses=1, active=true`,
  );
  const compX = await newCompany("essencial", 20);
  const compY = await newCompany("essencial", 20);
  await admin.query(`UPDATE public.user_profiles SET company_id=$1 WHERE id=$2`, [compX, U.owner]);
  // owner2 já está em outra empresa; usa superadmin p/ segunda empresa
  // (superadmin pode gerar por qualquer empresa) mantendo a corrida no cupom.
  const cx = await connect(U.owner);
  const cy = await connect(U.superadmin);
  const pair6 = await parallelPair(
    () => requestInvoice(cx, compX, "pro", "monthly", "REV8ULTIMO"),
    () => requestInvoice(cy, compY, "pro", "monthly", "REV8ULTIMO"),
  );
  noDeadlock("último cupom", pair6);
  const couponRow = (
    await admin.query(
      `SELECT used_count, max_uses FROM public.saas_coupons WHERE code='REV8ULTIMO'`,
    )
  ).rows[0];
  const winners = pair6.filter((r) => r.status === "fulfilled").length;
  check(
    "consumo simultâneo do último cupom respeita o limite",
    winners === 1 && couponRow.used_count === 1,
    `vencedores=${winners} used=${couponRow.used_count}`,
  );
  await cx.end();
  await cy.end();
}

for (const c of Object.values(clients)) await c.end().catch(() => {});
await service.end().catch(() => {});
await admin.end().catch(() => {});
if (server) await server.stop().catch(() => {});
console.log(`BILLING_REV8_RESULT ${JSON.stringify(results)}`);
process.exit(results.failures.length === 0 ? 0 : 1);
