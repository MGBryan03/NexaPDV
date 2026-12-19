#!/usr/bin/env node
/**
 * FASE 39 (39.9 concorrência + 39.11/39.12 desempenho) — PostgreSQL REAL
 * isolado, com conexões paralelas de verdade.
 *
 * Por que fora do Vitest: o harness do repo (PGlite/WASM) é single-backend
 * — uma única sessão, queries serializadas — e não prova concorrência
 * entre conexões. Este script sobe um PostgreSQL real descartável
 * (embedded-postgres), aplica TODAS as migrations versionadas e dispara
 * as operações concorrentes em clientes `pg` separados, repetindo cada
 * cenário N vezes (padrão 10) e exigindo o resultado determinístico.
 * Também mede p95 com 1k/10k/50k produtos fictícios.
 *
 * NUNCA aponta para produção: o banco é criado local, em diretório
 * temporário, e destruído ao final. Não há parâmetro de host/URL.
 *
 * Dependências fixadas em devDependencies/lockfile (auditoria v1.20.0 §5):
 *   npm ci (embedded-postgres + pg já versionados)
 * Uso (Postgres não roda como root; rode como usuário comum):
 *   node scripts/phase39-real-pg-concurrency.mjs
 * Variáveis: PHASE39_N (repetições, padrão 10), PHASE39_PORT (55439),
 * PHASE39_DIR (diretório de dados), PHASE39_SKIP_PERF=1.
 *
 * Saída: linhas legíveis + JSON final `PHASE39_RESULT {...}`.
 * Exit code != 0 se qualquer cenário divergir do esperado.
 */
import { readFileSync, readdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import EmbeddedPostgres from "embedded-postgres";
import pg from "pg";

const N = Number(process.env.PHASE39_N || 10);
const PORT = Number(process.env.PHASE39_PORT || 55439);
const DATA_DIR = process.env.PHASE39_DIR || path.join(os.tmpdir(), "nexapdv-phase39-pg");
const SKIP_PERF = process.env.PHASE39_SKIP_PERF === "1";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const COMPANY = "11111111-1111-4111-8111-111111111111";
const USER = "22222222-2222-4222-8222-222222222222";
const USER2 = "22222222-2222-4222-8222-222222222223";
const PERF_COMPANY = "99999999-9999-4999-8999-999999999991";
const PERF_USER = "99999999-9999-4999-8999-999999999992";

const results = { scenarios: {}, perf: {}, failures: [] };
function check(scenario, condition, detail) {
  const entry = (results.scenarios[scenario] ??= { runs: 0, ok: 0 });
  entry.runs += 1;
  if (condition) entry.ok += 1;
  else results.failures.push(`${scenario}: ${detail}`);
}

// CI (runs #104/#105): o embedded-postgres morre em ~2s no runner
// (antes o tee mascarava; o pipefail expôs; autoRehydrateSymlinks
// não bastou). No CI usa-se o Postgres do service container do
// GitHub Actions (PHASE39_PG_HOST definido); local, embedded.
// Banco sempre descartável/de teste — nunca produção.
const EXTERNAL_HOST = process.env.PHASE39_PG_HOST || "";
let server = null;
if (!EXTERNAL_HOST) {
  rmSync(DATA_DIR, { recursive: true, force: true });
  server = new EmbeddedPostgres({
    autoRehydrateSymlinks: true,
    databaseDir: DATA_DIR,
    user: "postgres",
    initdbFlags: ["-E", "UTF8", "--no-locale"],
    password: "phase39-local-only",
    port: PORT,
    persistent: false,
  });
  // Sem isto, uma falha no meio deixa o Postgres filho órfão segurando a porta.
  process.on("unhandledRejection", async (error) => {
    console.error(error);
    await server.stop().catch(() => {});
    process.exit(1);
  });
  await server.initialise();
  await server.start();
  await server.createDatabase("nexa39");
}

const baseConfig = {
  host: EXTERNAL_HOST || "127.0.0.1",
  port: Number(process.env.PHASE39_PG_PORT || PORT),
  user: process.env.PHASE39_PG_USER || "postgres",
  password: process.env.PHASE39_PG_PASSWORD || "phase39-local-only",
  database: process.env.PHASE39_PG_DATABASE || "nexa39",
};
async function connect(actor) {
  const client = new pg.Client(baseConfig);
  await client.connect();
  if (actor === "user" || actor === "user2") {
    await client.query(
      `SELECT set_config('test.uid', $1, false),
              set_config('test.role', 'authenticated', false),
              set_config('request.jwt.claim.role', 'authenticated', false)`,
      [actor === "user" ? USER : USER2],
    );
  } else if (actor === "perf-user") {
    await client.query(
      `SELECT set_config('test.uid', $1, false),
              set_config('test.role', 'authenticated', false),
              set_config('request.jwt.claim.role', 'authenticated', false)`,
      [PERF_USER],
    );
  } else if (actor === "service") {
    await client.query(
      `SELECT set_config('test.uid', '', false),
              set_config('test.role', 'service_role', false),
              set_config('request.jwt.claim.role', 'service_role', false)`,
    );
  }
  return client;
}

const admin = await connect("admin");
const version = (await admin.query("SELECT version() AS v")).rows[0].v;
console.log(version);

// Stubs mínimos do ambiente Supabase (mesmos do harness PGlite).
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
  CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT '{}'::jsonb $$;
  CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
  -- pg_trgm no public: a migration da Fase 33 cria o índice GIN
  -- gin_trgm_ops sem qualificar schema (no Supabase, extensions está
  -- no search_path do papel que aplica migrations).
  CREATE EXTENSION IF NOT EXISTS pg_trgm;
`);
const migrationFiles = readdirSync(path.join(ROOT, "supabase/migrations"))
  .filter((f) => f.endsWith(".sql"))
  .sort();
const migStart = Date.now();
for (const file of migrationFiles) {
  await admin.query(readFileSync(path.join(ROOT, "supabase/migrations", file), "utf8"));
}
console.log(`migrations aplicadas: ${migrationFiles.length} em ${Date.now() - migStart}ms`);

await admin.query(
  `INSERT INTO auth.users (id, email) VALUES ($1, 'a@nexa.local'), ($2, 'perf@nexa.local'), ($3, 'b@nexa.local')`,
  [USER, PERF_USER, USER2],
);
await admin.query(
  `INSERT INTO public.companies (id, name, timezone, enabled_modules) VALUES
     ($1, 'Empresa Concorrência 39', 'America/Sao_Paulo', '["pdv","caixa","estoque","relatorios","financeiro","compras","crm","operacoes","nexa_connect","nexacommerce","nexa_payments"]'::jsonb),
     ($2, 'Empresa Desempenho 39', 'America/Sao_Paulo', '["pdv","caixa","estoque","relatorios","financeiro","compras","crm","operacoes","nexa_connect","nexacommerce","nexa_payments"]'::jsonb)`,
  [COMPANY, PERF_COMPANY],
);
await admin.query(`DELETE FROM public.saas_subscriptions WHERE company_id IN ($1, $2)`, [
  COMPANY,
  PERF_COMPANY,
]);
// Status canônico único (migration 202612160003): assinatura ativa é
// 'active'; 'ativo' viola saas_subscriptions_status_canonical.
// (user_profiles.status continua 'ativo' — vocabulário próprio.)
await admin.query(
  `INSERT INTO public.saas_subscriptions (company_id, plan_code, status) VALUES
     ($1, 'enterprise', 'active'),
     ($2, 'enterprise', 'active')`,
  [COMPANY, PERF_COMPANY],
);
await admin.query(
  `INSERT INTO public.user_profiles (id, company_id, role, status, full_name) VALUES
     ($1, $3, 'admin', 'ativo', 'Operador 39'),
     ($2, $4, 'admin', 'ativo', 'Operador Perf 39'),
     ($5, $3, 'admin', 'ativo', 'Operador 39 B')`,
  [USER, PERF_USER, COMPANY, PERF_COMPANY, USER2],
);

const user = await connect("user");
const service = await connect("service");
async function openSession(client, terminal) {
  const { rows } = await client.query(
    `SELECT public.open_cash_session_tx(0, NULL::uuid, $1, 'Turno 39', false) AS r`,
    [terminal],
  );
  return rows[0].r.session.id;
}
const session1 = await openSession(user, "Terminal 1");
const userB = await connect("user2");
const session2 = await openSession(userB, "Terminal 2");

let productSeq = 0;
async function newProduct(stock, price = 10) {
  productSeq += 1;
  const { rows } = await admin.query(
    `INSERT INTO public.products (company_id, name, barcode, price, cost, stock, active, sync_online)
     VALUES ($1, $2, $3, $4, 5, $5, true, true) RETURNING id`,
    [
      COMPANY,
      `Produto concorrência ${productSeq}`,
      `79000${String(productSeq).padStart(8, "0")}`,
      price,
      stock,
    ],
  );
  return rows[0].id;
}
async function stockOf(productId) {
  const { rows } = await admin.query(`SELECT stock FROM public.products WHERE id = $1`, [
    productId,
  ]);
  return Number(rows[0].stock);
}
function checkoutSql() {
  return `SELECT * FROM public.checkout_sale_v2(
    _items => $1::jsonb, _payments => $2::jsonb,
    _idempotency_key => $3, _client_operation_id => $3,
    _cash_session_id => $4::uuid)`;
}
async function checkoutOn(client, productId, qty, key, sessionId) {
  const { rows } = await client.query(checkoutSql(), [
    JSON.stringify([{ id: productId, qty, price: 10 }]),
    JSON.stringify([{ method: "dinheiro", amount: qty * 10, status: "manual_registered" }]),
    key,
    sessionId,
  ]);
  return rows[0];
}
async function parallel(fnA, fnB) {
  const [a, b] = await Promise.allSettled([fnA(), fnB()]);
  return [a, b];
}
const okCount = (pair) => pair.filter((r) => r.status === "fulfilled").length;

// Clientes dedicados por "caixa"/ator, reutilizados entre repetições.
const cashierA = await connect("user");
const cashierB = await connect("user2");
const svcA = await connect("service");
const svcB = await connect("service");

// --- 1. Última unidade, dois caixas -------------------------------------
for (let i = 0; i < N; i += 1) {
  const product = await newProduct(1);
  const pair = await parallel(
    () => checkoutOn(cashierA, product, 1, `last-a-${i}`, session1),
    () => checkoutOn(cashierB, product, 1, `last-b-${i}`, session2),
  );
  const stock = await stockOf(product);
  check(
    "ultima_unidade_2_caixas",
    okCount(pair) === 1 && stock === 0,
    `rep ${i}: ok=${okCount(pair)} stock=${stock} erros=${pair.map((r) => r.reason?.message?.slice(0, 80))}`,
  );
}

// --- 2. PDV x e-commerce na última unidade ------------------------------
for (let i = 0; i < N; i += 1) {
  const product = await newProduct(1);
  const pair = await parallel(
    () => checkoutOn(cashierA, product, 1, `pdv-vs-ec-${i}`, session1),
    async () => {
      const { rows } = await svcA.query(
        `SELECT public.create_omnichannel_order_tx(
           p_company_id => $1::uuid, p_provider => 'wl-39', p_channel => 'ecommerce',
           p_external_order_id => $2, p_customer => '{"name":"Cliente"}'::jsonb,
           p_items => $3::jsonb, p_discount => 0, p_shipping => 0,
           p_payment_method => 'pix', p_payment_status => 'paid',
           p_reserve_minutes => 30, p_notes => NULL, p_metadata => '{}'::jsonb,
           p_idempotency_key => $2, p_request_hash => $4,
           p_payment_evidence => '{"provider":"psp","reference":"r","amount":10}'::jsonb) AS r`,
        [
          COMPANY,
          `ec-${i}`,
          JSON.stringify([{ product_id: product, quantity: 1, unit_price: 10 }]),
          `h-ec-${i}`,
        ],
      );
      return rows[0].r;
    },
  );
  const stock = await stockOf(product);
  check(
    "pdv_x_ecommerce",
    okCount(pair) === 1 && stock === 0,
    `rep ${i}: ok=${okCount(pair)} stock=${stock} erros=${pair.map((r) => r.reason?.message?.slice(0, 80))}`,
  );
}

// --- 3. Dois cancelamentos da mesma venda --------------------------------
// Rev13 §4.1: desde a migration 70, reverse_sale_tx recusa sessao de
// caixa de outro operador. O cenario antigo mandava os dois operadores
// com a sessao do primeiro e reprovava 5/10 no CI (run #155) sem
// duplicar estoque. Cenario correto, sem enfraquecer a protecao:
//  a) outro operador com a sessao alheia: BLOQUEADO, sem efeito;
//  b) mesmo operador, duas conexoes, mesma chave: duas respostas
//     validas (replay), um unico cancelamento;
//  c) operadores autorizados (cada um no proprio caixa), chaves
//     diferentes: exatamente uma reversao efetiva.
// Nos tres casos: estoque volta uma unica vez e ha exatamente 1
// registro em sale_refunds e 1 movimentacao de estorno no caixa.
for (let i = 0; i < N; i += 1) {
  const product = await newProduct(10);
  const sale = await checkoutOn(cashierA, product, 2, `cancel-base-${i}`, session1);
  const item = (
    await admin.query(`SELECT id FROM public.sale_items WHERE sale_id = $1`, [sale.sale_id])
  ).rows[0];
  const reverse = (client, key, sessionId) =>
    client.query(
      `SELECT public.reverse_sale_tx(
         _sale_id => $1::uuid, _kind => 'cancelamento', _reason => 'concorrencia 39',
         _items => $2::jsonb, _refund_method => 'dinheiro',
         _cash_session_id => $3::uuid, _idempotency_key => $4::uuid) AS r`,
      [
        sale.sale_id,
        JSON.stringify([{ sale_item_id: item.id, quantity: 2, condition: "revendavel" }]),
        sessionId,
        key,
      ],
    );
  // a) Caixa de outro operador: bloqueado antes de qualquer efeito.
  const blockedKey = `44444444-4444-4444-8444-${String(2000 + i).padStart(12, "0")}`;
  const [blocked] = await Promise.allSettled([reverse(cashierB, blockedKey, session1)]);
  const stockAfterBlock = await stockOf(product);
  check(
    "cancelamento_caixa_outro_operador",
    blocked.status === "rejected" &&
      /outro operador/i.test(blocked.reason?.message ?? "") &&
      stockAfterBlock === 8,
    `rep ${i}: status=${blocked.status} stock=${stockAfterBlock} erro=${blocked.reason?.message?.slice(0, 80)}`,
  );
  const sameKey = i % 2 === 0;
  const keyA = `44444444-4444-4444-8444-${String(i).padStart(12, "0")}`;
  const keyB = sameKey ? keyA : `44444444-4444-4444-8444-${String(1000 + i).padStart(12, "0")}`;
  // b) mesma chave: mesmo operador em duas conexoes (cashierA e user
  // sao clientes pg distintos com o mesmo uid), sessao propria.
  // c) chaves diferentes: A no caixa dele, B no caixa dele (session2).
  const pair = sameKey
    ? await parallel(
        () => reverse(cashierA, keyA, session1),
        () => reverse(user, keyB, session1),
      )
    : await parallel(
        () => reverse(cashierA, keyA, session1),
        () => reverse(cashierB, keyB, session2),
      );
  const stock = await stockOf(product);
  const counts = (
    await admin.query(
      `SELECT
         (SELECT count(*)::int FROM public.sale_refunds WHERE sale_id = $1) AS refunds,
         (SELECT count(*)::int FROM public.cash_movements cm
            JOIN public.sale_refunds sr ON sr.id = cm.refund_id
           WHERE sr.sale_id = $1) AS movements`,
      [sale.sale_id],
    )
  ).rows[0];
  const expectedOk = sameKey ? 2 : 1;
  check(
    "dois_cancelamentos",
    okCount(pair) === expectedOk && stock === 10 && counts.refunds === 1 && counts.movements === 1,
    `rep ${i} sameKey=${sameKey}: ok=${okCount(pair)} stock=${stock} refunds=${counts.refunds} movements=${counts.movements} erros=${pair.map((r) => r.reason?.message?.slice(0, 80))}`,
  );
}

// --- 4. Dois webhooks do mesmo pagamento ---------------------------------
for (let i = 0; i < N; i += 1) {
  const product = await newProduct(5);
  const order = (
    await svcA.query(
      `SELECT public.create_omnichannel_order_tx(
         p_company_id => $1::uuid, p_provider => 'wl-39', p_channel => 'ecommerce',
         p_external_order_id => $2, p_customer => '{"name":"Cliente"}'::jsonb,
         p_items => $3::jsonb, p_discount => 0, p_shipping => 0,
         p_payment_method => 'pix', p_payment_status => 'pending',
         p_reserve_minutes => 30, p_notes => NULL, p_metadata => '{}'::jsonb,
         p_idempotency_key => $2, p_request_hash => $4, p_payment_evidence => NULL) AS r`,
      [
        COMPANY,
        `wh-ord-${i}`,
        JSON.stringify([{ product_id: product, quantity: 1, unit_price: 10 }]),
        `h-wh-${i}`,
      ],
    )
  ).rows[0].r;
  const confirm = (client, key) =>
    client.query(
      `SELECT public.confirm_omnichannel_payment_tx($1::uuid, $2::uuid,
         '{"provider":"psp","reference":"pix-39","amount":10}'::jsonb,
         'webhook', $3, $4) AS r`,
      [COMPANY, order.order_id, key, `hash-${key}`],
    );
  const pair = await parallel(
    () => confirm(svcA, `wh-a-${i}`),
    () => confirm(svcB, `wh-b-${i}`),
  );
  const stock = await stockOf(product);
  const paid = Number(
    (
      await admin.query(`SELECT paid_amount FROM public.omnichannel_orders WHERE id = $1`, [
        order.order_id,
      ])
    ).rows[0].paid_amount,
  );
  check(
    "dois_webhooks_mesmo_pagamento",
    stock === 4 && paid === 10,
    `rep ${i}: ok=${okCount(pair)} stock=${stock} paid=${paid} erros=${pair.map((r) => r.reason?.message?.slice(0, 80))}`,
  );
}

// --- 5. Dois workers, mesma fila outbox ----------------------------------
await user.query(
  `SELECT public.create_webhook_endpoint('hook-39', 'https://example.com/hook39', ARRAY['sale.created'])`,
);
for (let i = 0; i < N; i += 1) {
  const product = await newProduct(10);
  await checkoutOn(cashierA, product, 1, `outbox-sale-${i}`, session1);
  const claim = (client, worker) =>
    client.query(`SELECT delivery_id FROM public.claim_outbox_deliveries($1, 25, 120, $2::uuid)`, [
      worker,
      COMPANY,
    ]);
  const [a, b] = await parallel(
    () => claim(svcA, "worker-1"),
    () => claim(svcB, "worker-2"),
  );
  const idsA = a.status === "fulfilled" ? a.value.rows.map((r) => r.delivery_id) : [];
  const idsB = b.status === "fulfilled" ? b.value.rows.map((r) => r.delivery_id) : [];
  const overlap = idsA.filter((id) => idsB.includes(id));
  check(
    "dois_workers_outbox",
    overlap.length === 0 && idsA.length + idsB.length >= 1,
    `rep ${i}: a=${idsA.length} b=${idsB.length} overlap=${overlap.length}`,
  );
  // Completa as entregas reivindicadas para a próxima repetição partir limpa.
  for (const [worker, ids] of [
    ["worker-1", idsA],
    ["worker-2", idsB],
  ]) {
    for (const id of ids) {
      await svcA.query(`SELECT public.complete_outbox_delivery($1::uuid, $2, true, 200)`, [
        id,
        worker,
      ]);
    }
  }
}

// --- 6. Dois recebimentos da mesma compra --------------------------------
for (let i = 0; i < N; i += 1) {
  const product = await newProduct(0);
  const po = (
    await cashierA.query(
      `SELECT public.create_purchase_order_tx('Fornecedor 39', $1::jsonb, NULL, NULL, NULL, CURRENT_DATE + 30, 'compra 39') AS r`,
      [JSON.stringify([{ product_id: product, quantity: 10, unit_cost: 5 }])],
    )
  ).rows[0].r;
  await cashierA.query(`SELECT public.approve_purchase_order_tx($1)`, [po.order_id]);
  const item = (
    await admin.query(`SELECT id FROM public.purchase_order_items WHERE purchase_order_id = $1`, [
      po.order_id,
    ])
  ).rows[0];
  const sameKey = i % 2 === 0;
  const receive = (client, key) =>
    client.query(`SELECT public.receive_purchase_order_tx($1, $2, $3::jsonb) AS r`, [
      po.order_id,
      key,
      JSON.stringify([{ purchase_order_item_id: item.id, quantity: 10 }]),
    ]);
  const pair = await parallel(
    () => receive(cashierA, `recv-a-${i}`),
    () => receive(cashierB, sameKey ? `recv-a-${i}` : `recv-b-${i}`),
  );
  const stock = await stockOf(product);
  const expectedOk = sameKey ? 2 : 1;
  check(
    "dois_recebimentos_mesma_compra",
    okCount(pair) === expectedOk && stock === 10,
    `rep ${i} sameKey=${sameKey}: ok=${okCount(pair)} stock=${stock} erros=${pair.map((r) => r.reason?.message?.slice(0, 80))}`,
  );
}

// --- 7. Sync offline repetido (mesma operação, 4 disparos simultâneos) ---
for (let i = 0; i < N; i += 1) {
  const product = await newProduct(10);
  const key = `offline-sync-${i}`;
  const settled = await Promise.allSettled([
    checkoutOn(cashierA, product, 3, key, session1),
    checkoutOn(cashierB, product, 3, key, session1),
    checkoutOn(user, product, 3, key, session1),
    checkoutOn(cashierA, product, 3, key, session1),
  ]);
  const saleIds = new Set(
    settled.filter((r) => r.status === "fulfilled").map((r) => r.value.sale_id),
  );
  const stock = await stockOf(product);
  check(
    "sync_offline_repetido",
    saleIds.size === 1 && stock === 7,
    `rep ${i}: ok=${okCount(settled)}/4 sales=${saleIds.size} stock=${stock} erros=${settled.map((r) => r.reason?.message?.slice(0, 80))}`,
  );
}

for (const [name, s] of Object.entries(results.scenarios)) {
  console.log(`concorrência ${name}: ${s.ok}/${s.runs}`);
}

// --- Desempenho 1k/10k/50k ----------------------------------------------
if (!SKIP_PERF) {
  const perfUser = await connect("perf-user");
  const perfSession = await openSession(perfUser, "Terminal Perf");
  const p95 = (arr) => {
    const sorted = [...arr].sort((x, y) => x - y);
    return sorted[Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1)];
  };
  const p50 = (arr) => [...arr].sort((x, y) => x - y)[Math.floor(arr.length / 2)];
  async function measure(label, samples, fn) {
    const times = [];
    for (let i = 0; i < samples; i += 1) {
      const t = performance.now();
      await fn(i);
      times.push(performance.now() - t);
    }
    const entry = {
      samples,
      p50_ms: Number(p50(times).toFixed(1)),
      p95_ms: Number(p95(times).toFixed(1)),
      max_ms: Number(Math.max(...times).toFixed(1)),
    };
    console.log(
      `perf ${label}: n=${samples} p50=${entry.p50_ms}ms p95=${entry.p95_ms}ms max=${entry.max_ms}ms`,
    );
    return entry;
  }
  let seeded = 0;
  for (const target of [1000, 10000, 50000]) {
    const seedStart = Date.now();
    await admin.query(
      `INSERT INTO public.products (company_id, name, barcode, sku, price, cost, stock, active, sync_online)
       SELECT $1, 'Produto ' || g || ' categoria ' || (g % 50),
              '789' || lpad(g::text, 10, '0'), 'SKU-' || g,
              10 + (g % 90), 5, 100, true, true
       FROM generate_series($2::int, $3::int) g`,
      [PERF_COMPANY, seeded + 1, target],
    );
    seeded = target;
    await admin.query(`ANALYZE public.products`);
    console.log(`\n== ${target} produtos (seed ${Date.now() - seedStart}ms) ==`);
    const bucket = (results.perf[target] = {});
    bucket.barcode = await measure(`${target} barcode`, 30, (i) =>
      perfUser.query(
        `SELECT id, name, price, stock FROM public.products
         WHERE company_id = $1 AND active = true AND barcode = $2`,
        [PERF_COMPANY, `789${String(1 + ((i * 997) % target)).padStart(10, "0")}`],
      ),
    );
    bucket.nome = await measure(`${target} nome ilike`, 30, (i) =>
      perfUser.query(
        `SELECT id, name, price, stock FROM public.products
         WHERE company_id = $1 AND active = true AND name ILIKE $2 LIMIT 20`,
        [PERF_COMPANY, `%produto ${1 + ((i * 613) % target)} %`],
      ),
    );
    const product = (
      await admin.query(
        `SELECT id, price FROM public.products WHERE company_id = $1 AND barcode = $2`,
        [PERF_COMPANY, `789${String(target).padStart(10, "0")}`],
      )
    ).rows[0];
    bucket.checkout = await measure(`${target} checkout rpc`, 15, async (i) => {
      await perfUser.query(checkoutSql(), [
        JSON.stringify([{ id: product.id, qty: 1, price: Number(product.price) }]),
        JSON.stringify([
          { method: "dinheiro", amount: Number(product.price), status: "manual_registered" },
        ]),
        `perf-${target}-${i}`,
        perfSession,
      ]);
    });
    bucket.relatorio_mensal = await measure(`${target} relatorio mensal`, 10, () =>
      perfUser.query(
        `SELECT public.get_commercial_indicators(date_trunc('month', CURRENT_DATE)::date, CURRENT_DATE) AS r`,
      ),
    );
    if (target === 50000) {
      for (const [label, sql, params] of [
        [
          "barcode",
          `EXPLAIN SELECT id FROM public.products WHERE company_id = $1 AND active = true AND barcode = '7890000050000'`,
          [PERF_COMPANY],
        ],
        [
          "nome",
          `EXPLAIN SELECT id FROM public.products WHERE company_id = $1 AND active = true AND name ILIKE '%produto 49999 %' LIMIT 20`,
          [PERF_COMPANY],
        ],
      ]) {
        const plan = (await perfUser.query(sql, params)).rows
          .map((r) => Object.values(r)[0])
          .join("\n");
        results.perf[`explain_${label}_50k`] = plan;
        console.log(`explain ${label} 50k:\n${plan}`);
      }
    }
  }
  await perfUser.end();
}

for (const client of [cashierA, cashierB, svcA, svcB, user, userB, service, admin]) {
  await client.end().catch(() => {});
}
if (server) {
  await server.stop();
  rmSync(DATA_DIR, { recursive: true, force: true });
}

console.log(`PHASE39_RESULT ${JSON.stringify(results)}`);
if (results.failures.length > 0) {
  console.error(`FALHAS (${results.failures.length}):\n${results.failures.join("\n")}`);
  process.exit(1);
}
console.log("OK: todos os cenários determinísticos nas repetições.");
