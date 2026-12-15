import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, "../supabase/migrations");
const SNAPSHOT_FILE = ".tmp-migration-snapshot-before.json";
const mode = process.argv[2]; // "before" | "after" | "simulate"

async function safeCount(client, sql) {
  try {
    const res = await client.query(sql);
    return Number(res.rows[0]?.val ?? 0);
  } catch {
    return null;
  }
}

async function collectIndicators(client) {
  return {
    produtos: await safeCount(client, "SELECT count(*) AS val FROM public.products"),
    clientes: await safeCount(client, "SELECT count(*) AS val FROM public.customers"),
    usuarios: await safeCount(client, "SELECT count(*) AS val FROM public.user_profiles"),
    vendas: await safeCount(client, "SELECT count(*) AS val FROM public.sales"),
    itens_vendidos: await safeCount(client, "SELECT count(*) AS val FROM public.sale_items"),
    faturamento_historico: await safeCount(
      client,
      "SELECT COALESCE(sum(total), 0) AS val FROM public.sales WHERE status <> 'cancelada'",
    ),
    estoque: await safeCount(client, "SELECT COALESCE(sum(stock), 0) AS val FROM public.products"),
    caixas_encerrados: await safeCount(
      client,
      "SELECT count(*) AS val FROM public.cash_sessions WHERE closed_at IS NOT NULL",
    ),
    comprovantes: await safeCount(
      client,
      "SELECT count(*) AS val FROM public.sales WHERE receipt_number IS NOT NULL OR id IS NOT NULL",
    ),
    registros_financeiros: await safeCount(
      client,
      "SELECT count(*) AS val FROM public.financial_entries",
    ),
  };
}

function buildReport(before, after) {
  return Object.keys(after).map((key) => ({
    Indicador: key,
    Antes: before[key],
    Depois: after[key],
    Diferenca: after[key] !== null && before[key] !== null ? after[key] - before[key] : "N/A",
    Status: before[key] === after[key] ? "OK (Preservado)" : "REVISAR / DOCUMENTAR",
  }));
}

if (mode === "simulate") {
  const { default: EmbeddedPostgres } = await import("embedded-postgres");
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "nexapdv-40-5-"));
  const port = 55440;
  const ep = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: "postgres",
    password: "password",
    port,
    persistent: false,
  });
  let client;

  try {
    await ep.initialise();
    await ep.start();
    const admin = new pg.Client({
      connectionString: `postgres://postgres:password@127.0.0.1:${port}/postgres`,
    });
    await admin.connect();
    await admin.query(
      `CREATE DATABASE homolog_utf8 WITH ENCODING 'UTF8' LC_COLLATE='C' LC_CTYPE='C' TEMPLATE template0`,
    );
    await admin.end();
    client = new pg.Client({
      connectionString: `postgres://postgres:password@127.0.0.1:${port}/homolog_utf8`,
    });
    client.on("error", () => {});
    await client.connect();

    await client.query(`
      DO $$ BEGIN
        CREATE ROLE anon NOLOGIN;
        CREATE ROLE authenticated NOLOGIN;
        CREATE ROLE service_role NOLOGIN;
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$;
      CREATE SCHEMA IF NOT EXISTS auth;
      CREATE SCHEMA IF NOT EXISTS extensions;
      CREATE EXTENSION IF NOT EXISTS pgcrypto;
      CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY, email text, created_at timestamptz DEFAULT now());
      CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULL::uuid $$;
      CREATE OR REPLACE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT 'service_role'::text $$;
      CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT '{}'::jsonb $$;
    `);

    const files = fs
      .readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith(".sql"))
      .sort();
    const cutIndex = files.findIndex((f) => f.startsWith("20261213"));
    const baseMigrations = cutIndex > 0 ? files.slice(0, cutIndex) : files.slice(0, -10);
    const upgradeMigrations = cutIndex > 0 ? files.slice(cutIndex) : files.slice(-10);

    for (const f of baseMigrations) {
      await client.query(fs.readFileSync(path.join(MIGRATIONS_DIR, f), "utf8"));
    }

    const cid = "11111111-1111-1111-1111-111111111111";
    const uid = "22222222-2222-2222-2222-222222222222";
    const pid = "33333333-3333-3333-3333-333333333333";
    const sid = "44444444-4444-4444-4444-444444444444";

    await client.query(
      `INSERT INTO auth.users (id, email) VALUES ('${uid}', 'admin@homolog.local') ON CONFLICT DO NOTHING`,
    );
    await client.query(
      `INSERT INTO public.companies (id, name) VALUES ('${cid}', 'Empresa Homologacao Migracao') ON CONFLICT DO NOTHING`,
    );
    await client.query(
      `INSERT INTO public.user_profiles (id, company_id, role, status, full_name) VALUES ('${uid}', '${cid}', 'admin', 'ativo', 'Admin Teste') ON CONFLICT DO NOTHING`,
    );
    await client.query(
      `INSERT INTO public.products (id, company_id, name, price, cost, stock, active) VALUES ('${pid}', '${cid}', 'Produto Legado A', 50, 25, 40, true) ON CONFLICT DO NOTHING`,
    );
    await client.query(
      `INSERT INTO public.customers (id, company_id, full_name) VALUES ('55555555-5555-5555-5555-555555555555', '${cid}', 'Cliente Legado') ON CONFLICT DO NOTHING`,
    );
    await client.query(
      `INSERT INTO public.sales (id, company_id, user_id, total, payment_method, status) VALUES ('${sid}', '${cid}', '${uid}', 100, 'dinheiro', 'concluida') ON CONFLICT DO NOTHING`,
    );
    await client.query(
      `INSERT INTO public.sale_items (sale_id, product_id, product_name, quantity, unit_price, price, total) VALUES ('${sid}', '${pid}', 'Produto Legado A', 2, 50, 50, 100) ON CONFLICT DO NOTHING`,
    );
    await client.query(
      `INSERT INTO public.cash_sessions (company_id, user_id, opening_amount, closed_at, status) VALUES ('${cid}', '${uid}', 100, now(), 'fechado') ON CONFLICT DO NOTHING`,
    );
    await client.query(
      `INSERT INTO public.financial_entries (company_id, description, amount, paid) VALUES ('${cid}', 'Lancamento Historico', 100, true) ON CONFLICT DO NOTHING`,
    );

    const before = await collectIndicators(client);

    for (const f of upgradeMigrations) {
      await client.query(fs.readFileSync(path.join(MIGRATIONS_DIR, f), "utf8"));
    }

    const after = await collectIndicators(client);
    await client.end();

    console.log("\n=== RELATORIO DE HOMOLOGACAO DE MIGRACAO (FASE 40.5 — SIMULACAO ISOLADA) ===");
    console.table(buildReport(before, after));
  } finally {
    if (client) await client.end().catch(() => {});
    await ep.stop().catch(() => {});
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
} else {
  const dbUrl = process.env.ISOLATED_DB_URL;
  if (!dbUrl || !["before", "after"].includes(mode)) {
    console.error(
      "Uso: node scripts/phase40-migration-verify.mjs simulate  OU  ISOLATED_DB_URL=postgres://... node scripts/phase40-migration-verify.mjs <before|after>",
    );
    process.exit(1);
  }
  const client = new pg.Client({ connectionString: dbUrl });
  await client.connect();
  const current = await collectIndicators(client);
  await client.end();

  if (mode === "before") {
    fs.writeFileSync(SNAPSHOT_FILE, JSON.stringify(current, null, 2), "utf8");
    console.log("Snapshot ANTES salvo em", SNAPSHOT_FILE);
    console.table(current);
  } else {
    const before = JSON.parse(fs.readFileSync(SNAPSHOT_FILE, "utf8"));
    console.table(buildReport(before, current));
  }
}
