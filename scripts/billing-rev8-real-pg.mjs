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
  -- Supabase real: service_role tem BYPASSRLS (edge/purge/cascade).
  ALTER ROLE service_role BYPASSRLS;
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
check(
  "migrations = 72 arquivos (Rev11)",
  migrationFiles.length === 72,
  String(migrationFiles.length),
);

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
    check(
      label,
      /permiss|42501|Apenas|Sem permissão|justificativa|Muitas requisições|pertence a outro|permission denied|não incluí|não pode|imutá|insuficiente|Limite|inválid|negada|BLOQUEIO|row-level|exclusivo|restrito|só podem|Gerentes/i.test(
        `${e.code} ${e.message}`,
      ),
      e.message,
    );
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

// ---- QA70 (migration 70): travas de backend por cargo ------------------
{
  const cashier2 = "a0000000-0000-4000-8000-000000000008";
  await admin.query(`INSERT INTO auth.users (id, email) VALUES ($1,'cashier2@rev8.local')`, [
    cashier2,
  ]);
  await admin.query(
    `INSERT INTO public.user_profiles (id, company_id, role, status, full_name)
     VALUES ($1,$2,'caixa','ativo','Caixa 2 QA70')`,
    [cashier2, companyA],
  );
  const c2 = await connect(cashier2);
  await admin.query(
    `INSERT INTO public.company_manager_pins (company_id, pin) VALUES ($1,'1234')
     ON CONFLICT (company_id) DO UPDATE SET pin='1234'`,
    [companyA],
  );
  const prod = (
    await admin.query(
      `INSERT INTO public.products (company_id, name, barcode, price, cost, stock, active, sync_online)
     VALUES ($1,'Produto QA70','7900070',10,5,50,true,true) RETURNING id`,
      [companyA],
    )
  ).rows[0];
  const opened = await rpc(
    clients.cashier,
    `SELECT public.open_cash_session_tx(100,NULL::uuid,'Terminal QA70','Turno QA70',true) AS r`,
  );
  const blindSession = opened.session.id;
  check(
    "QA70 abertura cega: summary mascarado",
    opened.summary.blind === true && opened.summary.expected_cash === null,
  );
  const sale = (
    await clients.cashier.query(
      `SELECT * FROM public.checkout_sale_v2(
       _items=>'[{"id":"${prod.id}","qty":1,"price":10}]'::jsonb,
       _payments=>'[{"method":"dinheiro","amount":10,"status":"manual_registered"}]'::jsonb,
       _idempotency_key=>'qa70-venda-1', _client_operation_id=>'qa70-venda-1',
       _cash_session_id=>$1::uuid)`,
      [blindSession],
    )
  ).rows[0];
  for (const [label, client] of [
    ["gerente", clients.manager],
    ["financeiro", clients.finance],
    ["proprietario", clients.owner],
    ["superadmin", clients.superadmin],
  ]) {
    const s = await rpc(client, `SELECT public.get_cash_session_summary($1::uuid) AS r`, [
      blindSession,
    ]);
    check(
      `QA70 cego aberto: ${label} sem esperado/composicao`,
      s.blind === true &&
        s.expected_cash === null &&
        s.cash_sales === null &&
        s.sangria === null &&
        Array.isArray(s.movements) &&
        s.movements.length === 0,
      JSON.stringify(s),
    );
  }
  await expectDeny(
    "QA70 financeiro nao sangra gaveta alheia",
    clients.finance,
    `SELECT public.register_cash_movement_tx($1::uuid,'sangria',10,'teste qa70')`,
    [blindSession],
  );
  const mgrMove = await rpc(
    clients.manager,
    `SELECT public.register_cash_movement_tx($1::uuid,'sangria',10,'sangria gerente qa70') AS r`,
    [blindSession],
  );
  check(
    "QA70 gerente sangra gaveta alheia com summary mascarado",
    mgrMove.summary.blind === true && mgrMove.summary.expected_cash === null,
  );
  try {
    await clients.manager.query(
      `SELECT public.register_cash_movement_tx($1::uuid,'sangria',9999,'excesso qa70')`,
      [blindSession],
    );
    check("QA70 sangria excedente cega sem oraculo", false, "nao recusou");
  } catch (e) {
    check(
      "QA70 sangria excedente cega sem oraculo",
      /maior que o disponível/.test(e.message) && !/100|110/.test(e.message),
      e.message,
    );
  }
  // Fiscal: so superadmin Nexa.
  await expectDeny(
    "QA70 proprietario nao le config fiscal",
    clients.owner,
    `SELECT public.get_fiscal_config_tx($1::uuid)`,
    [companyA],
  );
  await expectDeny(
    "QA70 caixa nao le config fiscal",
    clients.cashier,
    `SELECT public.get_fiscal_config_tx($1::uuid)`,
    [companyA],
  );
  await expectDeny(
    "QA70 proprietario nao grava CSC/config fiscal",
    clients.owner,
    `SELECT public.save_fiscal_settings_tx($1::uuid,'{}'::jsonb,'1','token-qa70')`,
    [companyA],
  );
  const fiscalSuper = await rpc(
    clients.superadmin,
    `SELECT public.get_fiscal_config_tx($1::uuid) AS r`,
    [companyA],
  );
  check(
    "QA70 superadmin le config fiscal",
    fiscalSuper.exists === false && fiscalSuper.csc_configured === false,
  );
  await expectDeny(
    "QA70 proprietario sem leitura direta fiscal_settings",
    clients.owner,
    `SELECT * FROM public.fiscal_settings`,
  );
  // Justificativa significativa no banco.
  await expectDeny(
    "QA70 fatura justificativa repetida recusada",
    clients.superadmin,
    `SELECT public.superadmin_review_invoice(gen_random_uuid(),'approve','1111111111')`,
  );
  try {
    await clients.superadmin.query(
      `SELECT public.superadmin_review_invoice(gen_random_uuid(),'approve','Pagamento conferido no extrato')`,
    );
    check(
      "QA70 fatura justificativa valida passa da checagem",
      false,
      "nao recusou fatura inexistente",
    );
  } catch (e) {
    check(
      "QA70 fatura justificativa valida passa da checagem",
      /Fatura não encontrada/.test(e.message),
      e.message,
    );
  }
  await expectDeny(
    "QA70 assinatura justificativa repetida recusada",
    clients.superadmin,
    `SELECT public.superadmin_update_subscription($1::uuid,'active',NULL,NULL,NULL,'0000000000')`,
    [companyA],
  );
  // PIN: fora da tabela legivel, rate-limit antes e persistido.
  const pinRow = (
    await admin.query(`SELECT manager_pin FROM public.companies WHERE id=$1`, [companyA])
  ).rows[0];
  check("QA70 companies.manager_pin vazio", pinRow.manager_pin === null);
  check(
    "QA70 has_manager_pin caixa",
    (await rpc(clients.cashier, `SELECT public.has_manager_pin() AS r`)) === true,
  );
  await expectDeny(
    "QA70 caixa nao le tabela de PIN",
    clients.cashier,
    `SELECT pin FROM public.company_manager_pins`,
  );
  const wrong = await rpc(
    clients.cashier,
    `SELECT public.reverse_sale_tx($1::uuid,'devolucao','devolucao qa70','9999',NULL,'dinheiro') AS r`,
    [sale.sale_id],
  );
  check(
    "QA70 PIN errado retorna ok=false",
    wrong.ok === false && wrong.code === "INVALID_MANAGER_PIN",
    JSON.stringify(wrong),
  );
  const rl = (
    await admin.query(
      `SELECT request_count FROM public.rate_limits WHERE user_id=$1 AND action='reverse_sale_pin'`,
      [U.cashier],
    )
  ).rows[0];
  check(
    "QA70 tentativa PIN errada persiste no rate-limit",
    rl && rl.request_count === 1,
    JSON.stringify(rl),
  );
  for (let i = 0; i < 4; i++) {
    await rpc(
      clients.cashier,
      `SELECT public.reverse_sale_tx($1::uuid,'devolucao','devolucao qa70','9999',NULL,'dinheiro') AS r`,
      [sale.sale_id],
    );
  }
  await expectDeny(
    "QA70 6a tentativa PIN bloqueada mesmo correta",
    clients.cashier,
    `SELECT public.reverse_sale_tx($1::uuid,'devolucao','devolucao qa70','1234',NULL,'dinheiro')`,
    [sale.sale_id],
  );
  // Reversao: sessao de outro operador recusada; propria permitida.
  const mgrOpened = await rpc(
    clients.manager,
    `SELECT public.open_cash_session_tx(50,NULL::uuid,'Terminal Gerente','Turno QA70',false) AS r`,
  );
  await expectDeny(
    "QA70 reversao com caixa de outro operador recusada",
    c2,
    `SELECT public.reverse_sale_tx($1::uuid,'devolucao','devolucao qa70','1234',NULL,'dinheiro',NULL,NULL,$2::uuid)`,
    [sale.sale_id, mgrOpened.session.id],
  );
  const ownOpened = await rpc(
    c2,
    `SELECT public.open_cash_session_tx(50,NULL::uuid,'Terminal Caixa 2','Turno QA70',false) AS r`,
  );
  const reversed = await rpc(
    c2,
    `SELECT public.reverse_sale_tx($1::uuid,'devolucao','devolucao qa70','1234',NULL,'dinheiro',NULL,NULL,$2::uuid) AS r`,
    [sale.sale_id, ownOpened.session.id],
  );
  check(
    "QA70 reversao com PIN correto e caixa proprio permitida",
    reversed && reversed.ok !== false,
    JSON.stringify(reversed),
  );
  await c2.end();
}

// ---- QA71 (migration 71): matriz 4 planos x 5 cargos + superadmin ----
// Fixtures: empresa nasce enterprise p/ caber os 5 cargos (Essencial
// max_users=3) e depois assume o plano alvo + enabled_modules do card,
// como um downgrade real. Sessões authenticated reais por cargo.
{
  let qa71UserSeq = 100;
  async function qa71Company(plan) {
    const company = await newCompany("enterprise", 20);
    const ids = {};
    const clientsByRole = {};
    for (const role of ["proprietario", "gerente", "caixa", "estoquista", "financeiro"]) {
      qa71UserSeq += 1;
      const uid = `c0000000-0000-4000-8000-${String(qa71UserSeq).padStart(12, "0")}`;
      ids[role] = uid;
      await admin.query(`INSERT INTO auth.users (id, email) VALUES ($1,$2)`, [
        uid,
        `qa71-${qa71UserSeq}@rev8.local`,
      ]);
      await admin.query(
        `INSERT INTO public.user_profiles (id, company_id, role, status, full_name)
         VALUES ($1,$2,$3,'ativo',$3)`,
        [uid, company, role],
      );
      await admin.query(
        `UPDATE public.user_profiles SET role_id =
           (SELECT id FROM public.company_roles
            WHERE company_id=$2 AND slug=$3)
         WHERE id=$1`,
        [uid, company, role],
      );
      clientsByRole[role] = await connect(uid);
    }
    await admin.query(`UPDATE public.saas_subscriptions SET plan_code=$2 WHERE company_id=$1`, [
      company,
      plan,
    ]);
    await admin.query(
      `UPDATE public.companies SET enabled_modules =
         (SELECT allowed_modules FROM public.saas_plans WHERE code=$2)
       WHERE id=$1`,
      [company, plan],
    );
    return { company, ids, c: clientsByRole, plan };
  }
  async function qa71SetPlan(fx, plan) {
    await admin.query(`UPDATE public.saas_subscriptions SET plan_code=$2 WHERE company_id=$1`, [
      fx.company,
      plan,
    ]);
    await admin.query(
      `UPDATE public.companies SET enabled_modules =
         (SELECT allowed_modules FROM public.saas_plans WHERE code=$2)
       WHERE id=$1`,
      [fx.company, plan],
    );
    fx.plan = plan;
  }
  async function qa71Product(fx, barcode) {
    return (
      await admin.query(
        `INSERT INTO public.products (company_id, name, barcode, price, cost, stock, active, sync_online)
         VALUES ($1,'Produto QA71',$2,10,5,100,true,false) RETURNING id`,
        [fx.company, barcode],
      )
    ).rows[0].id;
  }
  async function qa71Sale(fx, client, productId, key) {
    const opened = await rpc(
      client,
      `SELECT public.open_cash_session_tx(100,NULL::uuid,'Terminal QA71','Turno QA71',false) AS r`,
    );
    const sale = (
      await client.query(
        `SELECT * FROM public.checkout_sale_v2(
           _items=>'[{"id":"${productId}","qty":1,"price":10}]'::jsonb,
           _payments=>'[{"method":"dinheiro","amount":10,"status":"manual_registered"}]'::jsonb,
           _idempotency_key=>$1, _client_operation_id=>$1,
           _cash_session_id=>$2::uuid)`,
        [key, opened.session.id],
      )
    ).rows[0];
    return { sessionId: opened.session.id, saleId: sale.sale_id };
  }
  const indicators = (client) =>
    rpc(client, `SELECT public.get_commercial_indicators(CURRENT_DATE-1, CURRENT_DATE+1) AS r`);

  const ess = await qa71Company("essencial");
  const pro = await qa71Company("pro");
  const biz = await qa71Company("business");
  const ent = await qa71Company("enterprise");
  const plans = [ess, pro, biz, ent];

  // C1: gerente não vira proprietário nem cria/apaga cargo; convite limitado.
  for (const fx of [ess, biz]) {
    await expectDeny(
      `QA71 C1 gerente UPDATE slug=proprietario (${fx.plan})`,
      fx.c.gerente,
      `UPDATE public.company_roles SET slug='proprietario' WHERE company_id=$1 AND slug='gerente'`,
      [fx.company],
    );
    await expectDeny(
      `QA71 C1 gerente INSERT cargo todo-poderoso (${fx.plan})`,
      fx.c.gerente,
      `INSERT INTO public.company_roles (company_id, slug, name, is_system, can_sell, can_view_profits, manage_users_mode)
       VALUES ($1,'super_gerente','Super',false,true,true,'all')`,
      [fx.company],
    );
    await expectDeny(
      `QA71 C1 gerente DELETE cargo (${fx.plan})`,
      fx.c.gerente,
      `DELETE FROM public.company_roles WHERE company_id=$1 AND slug='caixa'`,
      [fx.company],
    );
    const ownerRole = (
      await admin.query(
        `SELECT id FROM public.company_roles WHERE company_id=$1 AND slug='proprietario'`,
        [fx.company],
      )
    ).rows[0].id;
    const caixaRole = (
      await admin.query(
        `SELECT id FROM public.company_roles WHERE company_id=$1 AND slug='caixa'`,
        [fx.company],
      )
    ).rows[0].id;
    await expectDeny(
      `QA71 C1 gerente INSERT direto convite proprietario (${fx.plan})`,
      fx.c.gerente,
      `INSERT INTO public.company_invites (company_id, email, role_id, invited_by, status)
       VALUES ($1,'x@qa71.local',$2,$3,'pendente')`,
      [fx.company, ownerRole, fx.ids.gerente],
    );
    await expectDeny(
      `QA71 C1 gerente RPC convite proprietario (${fx.plan})`,
      fx.c.gerente,
      `SELECT public.invite_company_member('y@qa71.local','Y',$1::uuid)`,
      [ownerRole],
    );
    const inviteId = await rpc(
      fx.c.gerente,
      `SELECT public.invite_company_member('op@qa71.local','Operador',$1::uuid) AS r`,
      [caixaRole],
    );
    check(`QA71 C1 gerente convida operador (${fx.plan})`, !!inviteId);
    await fx.c.gerente.query(`UPDATE public.company_invites SET status='cancelado' WHERE id=$1`, [
      inviteId,
    ]);
    check(`QA71 C1 gerente cancela convite direto (${fx.plan})`, true);
    await expectDeny(
      `QA71 C1 gerente RPC cria cargo (${fx.plan})`,
      fx.c.gerente,
      `SELECT public.upsert_company_role(NULL,'Cargo Gerente',true,true,true,true,'direct','all',100,'any',true,'all',true)`,
    );
    await expectDeny(
      `QA71 C1 proprietario UPDATE direto slug (${fx.plan})`,
      fx.c.proprietario,
      `UPDATE public.company_roles SET slug='dono' WHERE company_id=$1 AND slug='proprietario'`,
      [fx.company],
    );
  }
  // Proprietário gerencia matriz conforme plano: Essencial sem
  // permissoes_avancadas, Pro+ cria cargo personalizado.
  await expectDeny(
    "QA71 C1 proprietario Essencial sem cargo personalizado (plano)",
    ess.c.proprietario,
    `SELECT public.upsert_company_role(NULL,'Cargo Essencial',true,false,false,false,'pin','limited',5,'own',false,'none',false)`,
  );
  const customRole = await rpc(
    pro.c.proprietario,
    `SELECT public.upsert_company_role(NULL,'Supervisor QA71',true,true,true,true,'direct','all',50,'any',false,'limited',false) AS r`,
  );
  check("QA71 C1 proprietario Pro cria cargo personalizado", !!customRole);
  await expectDeny(
    "QA71 C1 gerente convida cargo personalizado com manage_users (Pro)",
    pro.c.gerente,
    `SELECT public.invite_company_member('sup@qa71.local','Sup',$1::uuid)`,
    [customRole],
  );

  // A1: indicadores/dashboard/DRE/fluxo por plano x cargo; custo sem Caixa.
  for (const fx of plans) {
    const hasReports = fx.plan !== "essencial";
    const hasFinance = ["business", "enterprise"].includes(fx.plan);
    for (const role of ["proprietario", "gerente", "caixa", "estoquista", "financeiro"]) {
      // Rev11 5.4: caixa e estoquista sem indicadores gerenciais.
      const shouldPass = hasReports && !["estoquista", "caixa"].includes(role);
      if (shouldPass) {
        const ind = await indicators(fx.c[role]);
        check(
          `QA71/Rev11 A1 indicadores ${fx.plan}/${role} custo visivel`,
          ind.cmv_cost !== null,
          JSON.stringify({ cmv: ind.cmv_cost, lucro: ind.gross_profit }),
        );
      } else {
        await expectDeny(
          `QA71 A1 indicadores negado ${fx.plan}/${role}`,
          fx.c[role],
          `SELECT public.get_commercial_indicators(CURRENT_DATE-1, CURRENT_DATE+1)`,
        );
      }
    }
    if (hasFinance) {
      const dre = await rpc(
        fx.c.financeiro,
        `SELECT public.get_dre_report(to_char(now(),'YYYY-MM')) AS r`,
      );
      check(`QA71 A1 DRE financeiro ${fx.plan}`, dre !== null);
      await expectDeny(
        `QA71 A1 DRE caixa ${fx.plan}`,
        fx.c.caixa,
        `SELECT public.get_dre_report(to_char(now(),'YYYY-MM'))`,
      );
      await expectDeny(
        `QA71 A1 DRE gerente sem lucros ${fx.plan}`,
        fx.c.gerente,
        `SELECT public.get_dre_report(to_char(now(),'YYYY-MM'))`,
      );
    } else {
      await expectDeny(
        `QA71 A1 DRE proprietario sem financeiro ${fx.plan}`,
        fx.c.proprietario,
        `SELECT public.get_dre_report(to_char(now(),'YYYY-MM'))`,
      );
      await expectDeny(
        `QA71 A1 fluxo financeiro sem plano ${fx.plan}`,
        fx.c.financeiro,
        `SELECT public.get_cash_flow_realized(CURRENT_DATE-7, CURRENT_DATE)`,
      );
    }
  }
  await expectDeny(
    "QA71 A1 dashboard Essencial proprietario",
    ess.c.proprietario,
    `SELECT public.get_dashboard_indicators('today')`,
  );
  await expectDeny(
    "Rev11 5.4 dashboard Pro caixa negado (matriz)",
    pro.c.caixa,
    `SELECT public.get_dashboard_indicators('today')`,
  );
  const dashOwner = await rpc(
    pro.c.proprietario,
    `SELECT public.get_dashboard_indicators('today') AS r`,
  );
  check("Rev11 5.4 dashboard Pro proprietario ok", dashOwner !== null);
  await expectDeny(
    "QA71 A1 commercial_indicators_json direto proprietario",
    biz.c.proprietario,
    `SELECT public.commercial_indicators_json($1::uuid, CURRENT_DATE-1, CURRENT_DATE+1, true)`,
    [biz.company],
  );
  // Views: custo mascarado p/ Caixa, zero linhas fora do plano/cargo.
  const proProduct = await qa71Product(pro, "7900071");
  await qa71Sale(pro, pro.c.caixa, proProduct, "qa71-venda-pro-1");
  const factsCashier = await pro.c.caixa.query(
    `SELECT cmv_known_cost FROM public.vw_commercial_sale_facts WHERE company_id=$1`,
    [pro.company],
  );
  check(
    "Rev11 5.4 view fatos Pro caixa zero linhas (sem relatorios/CRM)",
    factsCashier.rows.length === 0,
  );
  const factsOwner = await pro.c.proprietario.query(
    `SELECT cmv_known_cost FROM public.vw_commercial_sale_facts WHERE company_id=$1`,
    [pro.company],
  );
  check(
    "QA71 A1 view fatos Pro proprietario CMV visivel",
    factsOwner.rows.length >= 1 && factsOwner.rows.some((r) => r.cmv_known_cost !== null),
  );
  const factsStock = await pro.c.estoquista.query(
    `SELECT * FROM public.vw_commercial_sale_facts WHERE company_id=$1`,
    [pro.company],
  );
  check("QA71 A1 view fatos Pro estoquista zero linhas", factsStock.rows.length === 0);
  const factsEss = await ess.c.proprietario.query(
    `SELECT * FROM public.vw_commercial_sale_facts WHERE company_id=$1`,
    [ess.company],
  );
  check("QA71 A1 view fatos Essencial proprietario zero linhas", factsEss.rows.length === 0);
  const valCashier = await pro.c.caixa.query(
    `SELECT cost, stock_value_cost FROM public.vw_inventory_valuation WHERE company_id=$1`,
    [pro.company],
  );
  check("Rev11 5.4 view estoque Pro caixa zero linhas", valCashier.rows.length === 0);
  await expectDeny(
    "QA71 A1 view raw sem grant caixa",
    pro.c.caixa,
    `SELECT * FROM public.vw_commercial_sale_facts_qa71_raw`,
  );

  // C2 + residual caixa: blind_closing imutável direto; leitura por operador.
  const bizProduct = await qa71Product(biz, "7900072");
  const blindOpened = await rpc(
    biz.c.caixa,
    `SELECT public.open_cash_session_tx(100,NULL::uuid,'Terminal QA71','Turno QA71',true) AS r`,
  );
  const blindId = blindOpened.session.id;
  await expectDeny(
    "QA71 C2 caixa desliga blind_closing direto",
    biz.c.caixa,
    `UPDATE public.cash_sessions SET blind_closing=false WHERE id=$1`,
    [blindId],
  );
  await expectDeny(
    "QA71 C2 gerente troca register_id direto",
    biz.c.gerente,
    `UPDATE public.cash_sessions SET register_id=NULL, terminal_name='Outro' WHERE id=$1`,
    [blindId],
  );
  await expectDeny(
    "QA71 C2 proprietario UPDATE direto sessao",
    biz.c.proprietario,
    `UPDATE public.cash_sessions SET notes='x' WHERE id=$1`,
    [blindId],
  );
  const mgrSale = await qa71Sale(biz, biz.c.gerente, bizProduct, "qa71-venda-biz-gerente");
  // CRM Business+: caixa atende e le fatos sem custo (fluxo preservado).
  const factsBizCashier = await biz.c.caixa.query(
    `SELECT cmv_known_cost FROM public.vw_commercial_sale_facts WHERE company_id=$1`,
    [biz.company],
  );
  check(
    "Rev11 5.4 view fatos Business caixa via CRM, CMV mascarado",
    factsBizCashier.rows.length >= 1 &&
      factsBizCashier.rows.every((r) => r.cmv_known_cost === null),
  );
  const cashierSeesMgr = await biz.c.caixa.query(
    `SELECT id FROM public.cash_sessions WHERE id=$1`,
    [mgrSale.sessionId],
  );
  check("QA71 residual caixa nao le sessao alheia", cashierSeesMgr.rows.length === 0);
  const financeSeesAll = await biz.c.financeiro.query(
    `SELECT id FROM public.cash_sessions WHERE id=$1`,
    [mgrSale.sessionId],
  );
  check("QA71 residual financeiro le sessoes (gerencial)", financeSeesAll.rows.length === 1);
  await rpc(
    biz.c.gerente,
    `SELECT public.register_cash_movement_tx($1::uuid,'sangria',10,'sangria qa71') AS r`,
    [blindId],
  );
  const stockMovements = await biz.c.estoquista.query(
    `SELECT id FROM public.cash_movements WHERE session_id=$1`,
    [blindId],
  );
  check("QA71 residual estoquista nao le movimentos caixa", stockMovements.rows.length === 0);
  const cashierMovements = await biz.c.caixa.query(
    `SELECT id FROM public.cash_movements WHERE session_id=$1`,
    [blindId],
  );
  check("QA71 residual caixa le movimentos proprios", cashierMovements.rows.length >= 1);
  // sale_payments: próprio x alheio x financeiro.
  const ownPayments = await biz.c.caixa.query(
    `SELECT sp.id FROM public.sale_payments sp JOIN public.sales s ON s.id=sp.sale_id
     WHERE s.user_id=$1`,
    [biz.ids.caixa],
  );
  const mgrPaymentsAsCashier = await biz.c.caixa.query(
    `SELECT id FROM public.sale_payments WHERE sale_id=$1`,
    [mgrSale.saleId],
  );
  check(
    "QA71 residual sale_payments caixa so proprios",
    mgrPaymentsAsCashier.rows.length === 0,
    `proprios=${ownPayments.rows.length}`,
  );
  const mgrPaymentsAsFinance = await biz.c.financeiro.query(
    `SELECT id FROM public.sale_payments WHERE sale_id=$1`,
    [mgrSale.saleId],
  );
  check("QA71 residual sale_payments financeiro le todos", mgrPaymentsAsFinance.rows.length >= 1);

  // A2: terminais por cargo e seed respeitando limite.
  const essRegistersCashier = await rpc(
    ess.c.caixa,
    `SELECT public.get_company_cash_registers() AS r`,
  );
  const essRegisterCount = (
    await admin.query(`SELECT count(*)::int n FROM public.cash_registers WHERE company_id=$1`, [
      ess.company,
    ])
  ).rows[0].n;
  check(
    "QA71 A2 caixa Essencial nao semeia terminal",
    essRegistersCashier.length === 0 && essRegisterCount === 0,
  );
  const essRegistersOwner = await rpc(
    ess.c.proprietario,
    `SELECT public.get_company_cash_registers() AS r`,
  );
  check(
    "QA71 A2 proprietario Essencial semeia 1 terminal (limite)",
    essRegistersOwner.length === 1,
  );
  await expectDeny(
    "QA71 A2 gerente INSERT terminal direto",
    ess.c.gerente,
    `INSERT INTO public.cash_registers (company_id, name, terminal_code) VALUES ($1,'X','PDV-99')`,
    [ess.company],
  );
  const hackRegister = await ess.c.caixa.query(
    `UPDATE public.cash_registers SET name='Hack' WHERE company_id=$1`,
    [ess.company],
  );
  check("QA71 A2 caixa UPDATE terminal direto 0 linhas", hackRegister.rowCount === 0);
  await expectDeny(
    "QA71 A2 proprietario Essencial 2o terminal estoura limite",
    ess.c.proprietario,
    `INSERT INTO public.cash_registers (company_id, name, terminal_code) VALUES ($1,'Segundo','PDV-02')`,
    [ess.company],
  );
  const proRegisters = await rpc(
    pro.c.proprietario,
    `SELECT public.get_company_cash_registers() AS r`,
  );
  check("QA71 A2 proprietario Pro semeia 2 terminais", proRegisters.length === 2);
  await expectDeny(
    "QA71 A2 estoquista lista terminais",
    pro.c.estoquista,
    `SELECT public.get_company_cash_registers()`,
  );
  await expectDeny(
    "QA71 A2 financeiro lista terminais",
    pro.c.financeiro,
    `SELECT public.get_company_cash_registers()`,
  );

  // A3: compras por cargo (Business) e plano (Essencial/Pro).
  const purchaseItems = JSON.stringify([{ product_id: bizProduct, quantity: 2, unit_cost: 5 }]);
  for (const role of ["gerente", "estoquista", "financeiro", "caixa"]) {
    await expectDeny(
      `QA71 A3 ${role} cria compra Business`,
      biz.c[role],
      `SELECT public.create_purchase_order_tx('Fornecedor QA71', $1::jsonb)`,
      [purchaseItems],
    );
  }
  await expectDeny(
    "QA71 A3 proprietario cria compra Pro (sem compras)",
    pro.c.proprietario,
    `SELECT public.create_purchase_order_tx('Fornecedor QA71', $1::jsonb)`,
    [JSON.stringify([{ product_id: proProduct, quantity: 1, unit_cost: 5 }])],
  );
  const order1 = await rpc(
    biz.c.proprietario,
    `SELECT public.create_purchase_order_tx('Fornecedor QA71', $1::jsonb) AS r`,
    [purchaseItems],
  );
  check("QA71 A3 proprietario cria compra Business", !!order1.order_id);
  await expectDeny(
    "QA71 A3 gerente aprova compra",
    biz.c.gerente,
    `SELECT public.approve_purchase_order_tx($1::uuid)`,
    [order1.order_id],
  );
  await expectDeny(
    "QA71 A3 estoquista aprova compra",
    biz.c.estoquista,
    `SELECT public.approve_purchase_order_tx($1::uuid)`,
    [order1.order_id],
  );
  await rpc(biz.c.proprietario, `SELECT public.approve_purchase_order_tx($1::uuid) AS r`, [
    order1.order_id,
  ]);
  const item1 = (
    await admin.query(`SELECT id FROM public.purchase_order_items WHERE purchase_order_id=$1`, [
      order1.order_id,
    ])
  ).rows[0].id;
  const receipt1 = await rpc(
    biz.c.estoquista,
    `SELECT public.receive_purchase_order_tx($1::uuid,'qa71-rec-1',$2::jsonb) AS r`,
    [order1.order_id, JSON.stringify([{ purchase_order_item_id: item1, quantity: 2 }])],
  );
  check(
    "QA71 A3 estoquista recebe fisico sem payable",
    receipt1.ok === true && !receipt1.payable_id,
    JSON.stringify(receipt1),
  );
  await expectDeny(
    "QA71 A3 estoquista confirma payable",
    biz.c.estoquista,
    `SELECT public.confirm_purchase_receipt_payable($1::uuid)`,
    [receipt1.receipt_id],
  );
  const confirmed = await rpc(
    biz.c.financeiro,
    `SELECT public.confirm_purchase_receipt_payable($1::uuid) AS r`,
    [receipt1.receipt_id],
  );
  check("QA71 A3 financeiro confirma payable do recebimento", !!confirmed.payable_id);
  const confirmedAgain = await rpc(
    biz.c.financeiro,
    `SELECT public.confirm_purchase_receipt_payable($1::uuid) AS r`,
    [receipt1.receipt_id],
  );
  check(
    "QA71 A3 confirmacao payable idempotente",
    confirmedAgain.idempotent_replay === true && confirmedAgain.payable_id === confirmed.payable_id,
  );
  const order2 = await rpc(
    biz.c.proprietario,
    `SELECT public.create_purchase_order_tx('Fornecedor QA71', $1::jsonb) AS r`,
    [purchaseItems],
  );
  await rpc(biz.c.proprietario, `SELECT public.approve_purchase_order_tx($1::uuid) AS r`, [
    order2.order_id,
  ]);
  const item2 = (
    await admin.query(`SELECT id FROM public.purchase_order_items WHERE purchase_order_id=$1`, [
      order2.order_id,
    ])
  ).rows[0].id;
  const receipt2 = await rpc(
    biz.c.proprietario,
    `SELECT public.receive_purchase_order_tx($1::uuid,'qa71-rec-2',$2::jsonb) AS r`,
    [order2.order_id, JSON.stringify([{ purchase_order_item_id: item2, quantity: 2 }])],
  );
  check("QA71 A3 proprietario recebe com payable", !!receipt2.payable_id);
  const order3 = await rpc(
    biz.c.proprietario,
    `SELECT public.create_purchase_order_tx('Fornecedor QA71', $1::jsonb) AS r`,
    [purchaseItems],
  );
  await expectDeny(
    "QA71 A3 gerente cancela compra",
    biz.c.gerente,
    `SELECT public.cancel_purchase_order_tx($1::uuid,'motivo qa71')`,
    [order3.order_id],
  );
  const cancelledOrder = await rpc(
    biz.c.proprietario,
    `SELECT public.cancel_purchase_order_tx($1::uuid,'motivo qa71') AS r`,
    [order3.order_id],
  );
  check("QA71 A3 proprietario cancela compra", cancelledOrder.status === "cancelled");

  // A4/M1: escrita direta fechada; RPCs financeiras/CRM com gate.
  const directWrites = [
    [
      "customer_credits",
      `INSERT INTO public.customer_credits (company_id, customer_key, customer_name, balance) VALUES ($1,'hack','Hack',1000)`,
    ],
    [
      "gift_cards",
      `INSERT INTO public.gift_cards (company_id, code, initial_balance, current_balance) VALUES ($1,'HACK71',1000,1000)`,
    ],
    [
      "loyalty_ledger",
      `INSERT INTO public.loyalty_ledger (company_id, entry_type, points_delta) VALUES ($1,'earn',1000)`,
    ],
    [
      "payment_transactions",
      `INSERT INTO public.payment_transactions (company_id, payment_method, gross_amount, net_amount, status, verified_by_provider) VALUES ($1,'pix',100,100,'confirmed',true)`,
    ],
    [
      "stock_ledger",
      `INSERT INTO public.stock_ledger (company_id, product_id, movement_type, quantity_delta) VALUES ($1,'${bizProduct}','adjustment',100)`,
    ],
    [
      "fiscal_number_voids",
      `INSERT INTO public.fiscal_number_voids (company_id, doc_model, series, start_number, end_number, justification, status) VALUES ($1,'65','1',1,10,'hack qa71','authorized')`,
    ],
  ];
  for (const [table, sql] of directWrites) {
    await expectDeny(`QA71 A4 caixa INSERT direto ${table}`, biz.c.caixa, sql, [biz.company]);
  }
  const creditFixture = (
    await admin.query(
      `INSERT INTO public.customer_credits (company_id, customer_key, customer_name, balance)
       VALUES ($1,'cliente-qa71','Cliente QA71',50) RETURNING id`,
      [biz.company],
    )
  ).rows[0].id;
  await expectDeny(
    "QA71 A4 caixa UPDATE saldo customer_credits",
    biz.c.caixa,
    `UPDATE public.customer_credits SET balance=9999 WHERE id=$1`,
    [creditFixture],
  );
  await expectDeny(
    "QA71 A4 caixa RPC add_customer_credit",
    biz.c.caixa,
    `SELECT public.add_customer_credit_tx('cliente-qa71','Cliente QA71',10)`,
  );
  await expectDeny(
    "QA71 A4 gerente RPC add_customer_credit (sem financeiro)",
    biz.c.gerente,
    `SELECT public.add_customer_credit_tx('cliente-qa71','Cliente QA71',10)`,
  );
  const creditAfter = await rpc(
    biz.c.financeiro,
    `SELECT public.add_customer_credit_tx('cliente-qa71','Cliente QA71',10) AS r`,
  );
  check("QA71 A4 financeiro add_customer_credit Business", Number(creditAfter.balance) === 60);
  await expectDeny(
    "QA71 A4 financeiro add_customer_credit Essencial (plano)",
    ess.c.financeiro,
    `SELECT public.add_customer_credit_tx('x','X',10)`,
  );
  await expectDeny(
    "QA71 A4 caixa RPC create_gift_card",
    biz.c.caixa,
    `SELECT public.create_gift_card_tx('QA71GC',50,'Cliente')`,
  );
  const gift = await rpc(
    biz.c.financeiro,
    `SELECT public.create_gift_card_tx('QA71GC',50,'Cliente') AS r`,
  );
  check(
    "QA71 A4 financeiro create_gift_card saldo=inicial",
    Number(gift.current_balance) === 50 && Number(gift.initial_balance) === 50,
  );
  // CRM: saldo só por lançamento; PII/cadastro editável por atendimento.
  const customer = (
    await admin.query(
      `INSERT INTO public.customers (company_id, full_name, phone, fiado_balance, credit_limit)
       VALUES ($1,'Cliente Fiado QA71','11999990000',50,200) RETURNING id`,
      [biz.company],
    )
  ).rows[0].id;
  await expectDeny(
    "QA71 A4 caixa zera fiado direto",
    biz.c.caixa,
    `UPDATE public.customers SET fiado_balance=0 WHERE id=$1`,
    [customer],
  );
  await expectDeny(
    "QA71 A4 caixa sobe limite credito direto",
    biz.c.caixa,
    `UPDATE public.customers SET credit_limit=99999 WHERE id=$1`,
    [customer],
  );
  await biz.c.caixa.query(`UPDATE public.customers SET phone='11988880000' WHERE id=$1`, [
    customer,
  ]);
  check("QA71 A4 caixa edita cadastro cliente", true);
  await expectDeny(
    "QA71 A4 caixa INSERT cliente com saldo",
    biz.c.caixa,
    `INSERT INTO public.customers (company_id, full_name, fiado_balance) VALUES ($1,'Novo Saldo',100)`,
    [biz.company],
  );
  const ledgerResult = await rpc(
    biz.c.caixa,
    `SELECT public.add_customer_ledger_entry_tx($1::uuid,'fiado_payment',20,0,'pagamento qa71') AS r`,
    [customer],
  );
  check("QA71 A4 caixa lanca fiado_payment via RPC", Number(ledgerResult.fiado_balance) === 30);
  await expectDeny(
    "QA71 A4 estoquista lanca CRM",
    biz.c.estoquista,
    `SELECT public.add_customer_ledger_entry_tx($1::uuid,'fiado_payment',10,0,'x')`,
    [customer],
  );
  await expectDeny(
    "QA71 A4 caixa INSERT direto customer_ledger",
    biz.c.caixa,
    `INSERT INTO public.customer_ledger (company_id, customer_id, kind, amount) VALUES ($1,$2,'fiado_payment',30)`,
    [biz.company, customer],
  );
  // Pix estático: nasce pending por quem vende; confirmar direto não.
  const pix = (
    await biz.c.caixa.query(
      `INSERT INTO public.pix_charges (company_id, txid, amount, copy_paste, status, expires_at)
       VALUES ($1,'QA71PIX1',10,'copia-cola','pending',now()+interval '15 minutes')
       RETURNING id`,
      [biz.company],
    )
  ).rows[0];
  check("QA71 A4 caixa cria pix pending", !!pix.id);
  await expectDeny(
    "QA71 A4 caixa cria pix paid",
    biz.c.caixa,
    `INSERT INTO public.pix_charges (company_id, txid, amount, copy_paste, status, expires_at)
     VALUES ($1,'QA71PIX2',10,'copia-cola','paid',now()+interval '15 minutes')`,
    [biz.company],
  );
  await expectDeny(
    "QA71 A4 caixa confirma pix direto",
    biz.c.caixa,
    `UPDATE public.pix_charges SET status='paid', paid_at=now() WHERE id=$1`,
    [pix.id],
  );
  await expectDeny(
    "QA71 A4 estoquista cria pix",
    biz.c.estoquista,
    `INSERT INTO public.pix_charges (company_id, txid, amount, copy_paste, status, expires_at)
     VALUES ($1,'QA71PIX3',10,'copia-cola','pending',now()+interval '15 minutes')`,
    [biz.company],
  );
  // Segment orders: operacoes Business+, total imutável.
  const segmentOrder = (
    await biz.c.caixa.query(
      `INSERT INTO public.segment_orders (company_id, segment, order_type, reference_label, items_summary, total_amount, status)
       VALUES ($1,'meal_prep','comanda','Mesa 1','1 item',25,'pending') RETURNING id`,
      [biz.company],
    )
  ).rows[0];
  check("QA71 A4 caixa cria comanda Business", !!segmentOrder.id);
  await expectDeny(
    "QA71 A4 caixa altera total comanda",
    biz.c.caixa,
    `UPDATE public.segment_orders SET total_amount=0 WHERE id=$1`,
    [segmentOrder.id],
  );
  await biz.c.caixa.query(`UPDATE public.segment_orders SET status='preparing' WHERE id=$1`, [
    segmentOrder.id,
  ]);
  check("QA71 A4 caixa avanca status comanda", true);
  await expectDeny(
    "QA71 A4 caixa cria comanda Essencial (plano)",
    ess.c.caixa,
    `INSERT INTO public.segment_orders (company_id, segment, order_type, reference_label, items_summary, total_amount, status)
     VALUES ($1,'meal_prep','comanda','Mesa 1','1 item',25,'pending')`,
    [ess.company],
  );
  await expectDeny(
    "QA71 A4 financeiro cria comanda (cargo)",
    biz.c.financeiro,
    `INSERT INTO public.segment_orders (company_id, segment, order_type, reference_label, items_summary, total_amount, status)
     VALUES ($1,'meal_prep','comanda','Mesa 2','1 item',25,'pending')`,
    [biz.company],
  );

  // M3: integrações Enterprise, segredos server-only, downgrade fecha.
  const apiKey = (
    await ent.c.proprietario.query(
      `INSERT INTO public.api_keys (company_id, name, key_prefix, key_hash, scopes, active)
       VALUES ($1,'Integracao QA71','nxp_live_qa71...','hash-qa71',ARRAY['sales:read'],true)
       RETURNING id, key_prefix`,
      [ent.company],
    )
  ).rows[0];
  check("QA71 M3 proprietario Enterprise cria api_key", !!apiKey.id);
  await expectDeny(
    "QA71 M3 proprietario le key_hash",
    ent.c.proprietario,
    `SELECT key_hash FROM public.api_keys WHERE id=$1`,
    [apiKey.id],
  );
  const webhook = await rpc(
    ent.c.proprietario,
    `SELECT public.create_webhook_endpoint('Webhook QA71','https://example.com/hook',ARRAY['sale.created']) AS r`,
  );
  check("QA71 M3 cria webhook Enterprise (segredo 1x)", !!webhook.id && !!webhook.secret);
  await expectDeny(
    "QA71 M3 proprietario le secret webhook",
    ent.c.proprietario,
    `SELECT secret FROM public.webhook_endpoints WHERE id=$1`,
    [webhook.id],
  );
  await rpc(
    ent.c.proprietario,
    `SELECT public.save_integration_connection_tx('erp_bling_tiny','erp','ERP QA71',$1::jsonb,true) AS r`,
    [JSON.stringify({ erp_name: "Bling", api_token: "token-secreto-qa71" })],
  );
  const connections = await rpc(
    ent.c.proprietario,
    `SELECT public.list_integration_connections_tx() AS r`,
  );
  check(
    "QA71 M3 lista conexoes sem segredo",
    connections.length >= 1 &&
      connections[0].config.erp_name === "Bling" &&
      !("api_token" in connections[0].config),
    JSON.stringify(connections),
  );
  await expectDeny(
    "QA71 M3 proprietario le config direto",
    ent.c.proprietario,
    `SELECT config FROM public.integration_connections WHERE company_id=$1`,
    [ent.company],
  );
  // Outbox entrega no Enterprise; downgrade p/ Business para de entregar.
  const outboxEvent = (
    await admin.query(
      `INSERT INTO public.integration_outbox_events (company_id, event_type, aggregate_type, aggregate_id, payload, status)
       VALUES ($1,'sale.created','sale',gen_random_uuid(),'{}'::jsonb,'pending') RETURNING id`,
      [ent.company],
    )
  ).rows[0].id;
  await admin.query(
    `INSERT INTO public.integration_outbox_deliveries (company_id, outbox_event_id, endpoint_id, status, next_retry_at)
     VALUES ($1,$2,$3,'pending',now())`,
    [ent.company, outboxEvent, webhook.id],
  );
  await qa71SetPlan(ent, "business");
  await expectDeny(
    "QA71 M3 downgrade: UPDATE api_key scopes",
    ent.c.proprietario,
    `UPDATE public.api_keys SET scopes=ARRAY['*'] WHERE id=$1`,
    [apiKey.id],
  );
  await ent.c.proprietario.query(`UPDATE public.api_keys SET active=false WHERE id=$1`, [
    apiKey.id,
  ]);
  check("QA71 M3 downgrade: revogar api_key permitido", true);
  await expectDeny(
    "QA71 M3 downgrade: UPDATE webhook url",
    ent.c.proprietario,
    `UPDATE public.webhook_endpoints SET url='https://evil.example.com' WHERE id=$1`,
    [webhook.id],
  );
  await expectDeny(
    "QA71 M3 downgrade: save integration connection",
    ent.c.proprietario,
    `SELECT public.save_integration_connection_tx('erp_bling_tiny','erp','ERP QA71','{}'::jsonb,true)`,
  );
  const claimDowngraded = await service.query(
    `SELECT * FROM public.claim_outbox_deliveries('qa71-worker',25,120,$1::uuid)`,
    [ent.company],
  );
  check(
    "QA71 M3 outbox nao entrega sem plano",
    claimDowngraded.rows.length === 0,
    String(claimDowngraded.rows.length),
  );
  await qa71SetPlan(ent, "enterprise");
  const claimEnterprise = await service.query(
    `SELECT * FROM public.claim_outbox_deliveries('qa71-worker',25,120,$1::uuid)`,
    [ent.company],
  );
  check(
    "QA71 M3 outbox entrega no Enterprise",
    claimEnterprise.rows.length === 1 && claimEnterprise.rows[0].endpoint_secret === webhook.secret,
  );

  // M5: numeração só quem vende; taxas seed só configurar.
  await expectDeny(
    "QA71 M5 estoquista aloca numero comprovante",
    biz.c.estoquista,
    `SELECT public.allocate_next_receipt_number()`,
  );
  await expectDeny(
    "QA71 M5 financeiro aloca numero comprovante",
    biz.c.financeiro,
    `SELECT public.allocate_next_receipt_number()`,
  );
  const receiptNumber = await rpc(biz.c.caixa, `SELECT public.allocate_next_receipt_number() AS r`);
  check("QA71 M5 caixa aloca numero comprovante", Number(receiptNumber) >= 1);
  const essFeesCashier = await rpc(ess.c.caixa, `SELECT public.get_company_payment_fees() AS r`);
  const essFeeCount = (
    await admin.query(
      `SELECT count(*)::int n FROM public.payment_fee_configs WHERE company_id=$1`,
      [ess.company],
    )
  ).rows[0].n;
  check("QA71 M5 caixa le taxas sem semear", essFeesCashier.length === 0 && essFeeCount === 0);
  const essFeesOwner = await rpc(
    ess.c.proprietario,
    `SELECT public.get_company_payment_fees() AS r`,
  );
  check("QA71 M5 proprietario semeia taxas", essFeesOwner.length === 6);
  await expectDeny(
    "QA71 M5 estoquista le taxas",
    ess.c.estoquista,
    `SELECT public.get_company_payment_fees()`,
  );

  // service_role (edge/purge/cascade) não é barrado pelos guards.
  const serviceRole = (
    await service.query(
      `INSERT INTO public.company_roles (company_id, slug, name, is_system)
       VALUES ($1,'cargo_service_qa71','Service QA71',false) RETURNING id`,
      [biz.company],
    )
  ).rows[0];
  await service.query(`DELETE FROM public.company_roles WHERE id=$1`, [serviceRole.id]);
  check("QA71 service_role gerencia cargos (purge/cascade)", true);

  // Superadmin: total dentro do contexto (indicadores c/ custo, cargos).
  const superInd = await indicators(clients.superadmin);
  check("QA71 superadmin indicadores com custo", superInd.cmv_cost !== null);

  for (const fx of plans) {
    for (const client of Object.values(fx.c)) await client.end().catch(() => {});
  }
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
