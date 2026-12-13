import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

function sh(cmd: string): string {
  return execSync(cmd, { encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
}

function getDbContainer(): string {
  const names = sh("docker ps --format {{.Names}}").split(/\r?\n/);
  const found = names.find((n) => n.startsWith("supabase_db_"));
  if (!found)
    throw new Error("Container supabase_db_* não encontrado. Rode npx supabase start primeiro.");
  return found;
}

function psql(container: string, db: string, sql: string): string {
  return execSync(`docker exec -i ${container} psql -U postgres -d ${db} -t -A -F "|"`, {
    input: sql,
    encoding: "utf8",
    stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}

function collectSnapshot(container: string, db: string) {
  const query = `
    SELECT
      (SELECT count(*) FROM public.companies) AS companies,
      (SELECT count(*) FROM public.products) AS products,
      (SELECT count(*) FROM public.sales) AS sales,
      COALESCE((SELECT round(sum(total_amount)::numeric, 2) FROM public.sales), 0) AS sales_total,
      COALESCE((SELECT round(sum(amount)::numeric, 2) FROM public.sale_payments), 0) AS payments_total,
      COALESCE((SELECT round(sum(stock)::numeric, 3) FROM public.products), 0) AS stock_total,
      (SELECT count(*) FROM public.user_profiles) AS users,
      (SELECT count(*) FROM public.receipt_settings) AS receipt_configs,
      (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace JOIN pg_language l ON l.oid = p.prolang WHERE n.nspname = 'public' AND l.lanname <> 'c') AS public_functions,
      (SELECT count(*) FROM pg_policies WHERE schemaname = 'public') AS rls_policies,
      (SELECT count(*) FROM storage.buckets) AS storage_buckets,
      (SELECT count(*) FROM storage.objects) AS storage_objects;
  `;
  const raw = psql(container, db, query);
  const [
    companies,
    products,
    sales,
    sales_total,
    payments_total,
    stock_total,
    users,
    receipt_configs,
    public_functions,
    rls_policies,
    storage_buckets,
    storage_objects,
  ] = raw.split("|");

  return {
    companies: Number(companies),
    products: Number(products),
    sales: Number(sales),
    sales_total,
    payments_total,
    stock_total,
    users: Number(users),
    receipt_configs: Number(receipt_configs),
    public_functions: Number(public_functions),
    rls_policies: Number(rls_policies),
    storage_buckets: Number(storage_buckets),
    storage_objects: Number(storage_objects),
  };
}

async function main() {
  const container = getDbContainer();
  const ts = new Date().toISOString().replace(/[:.]/g, "-");
  const backupDir = path.resolve("backups");
  fs.mkdirSync(backupDir, { recursive: true });

  const dumpFile = path.join(backupDir, `nexapdv_verified_backup_${ts}.dump`);
  const isolatedDb = "nexapdv_dr_isolated";

  console.log(`📦 1. Gerando backup verdadeiro (pg_dump -Fc) de ${container}...`);
  execSync(
    `docker exec -i ${container} pg_dump -U postgres -d postgres -Fc --no-owner --no-acl > "${dumpFile}"`,
  );

  const stats = fs.statSync(dumpFile);
  if (stats.size <= 1024) {
    throw new Error(`Backup inválido ou vazio (${stats.size} bytes).`);
  }
  console.log(
    `   ✅ Arquivo gerado: ${path.basename(dumpFile)} (${(stats.size / 1024).toFixed(1)} KB)`,
  );

  const sourceMetrics = collectSnapshot(container, "postgres");

  console.log(`🧪 2. Criando ambiente isolado (${isolatedDb}) e restaurando dump...`);
  psql(container, "postgres", `DROP DATABASE IF EXISTS ${isolatedDb};`);
  psql(container, "postgres", `CREATE DATABASE ${isolatedDb} TEMPLATE template0;`);

  // Prepara schemas auxiliares mínimos exigidos pelo dump no banco isolado
  psql(
    container,
    isolatedDb,
    `CREATE SCHEMA IF NOT EXISTS auth;
     CREATE SCHEMA IF NOT EXISTS storage;
     CREATE SCHEMA IF NOT EXISTS extensions;
     CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
     CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;
     CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb DEFAULT '{}'::jsonb, created_at timestamptz DEFAULT now());
     CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULL::uuid $$;
     CREATE OR REPLACE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT 'authenticated'::text $$;
     CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT '{}'::jsonb $$;
     DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
     DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
     DO $$ BEGIN CREATE ROLE service_role; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
     DO $$ BEGIN CREATE ROLE supabase_admin; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
     DO $$ BEGIN CREATE ROLE supabase_auth_admin; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
     DO $$ BEGIN CREATE ROLE supabase_storage_admin; EXCEPTION WHEN duplicate_object THEN NULL; END $$;`,
  );

  try {
    execSync(
      `docker exec -i ${container} pg_restore -U postgres -d ${isolatedDb} --no-owner --no-acl --schema=public --schema=storage < "${dumpFile}"`,
      { stdio: ["pipe", "pipe", "pipe"] },
    );
  } catch {
    // Avisos não-fatais de objetos já existentes nos schemas base do template são esperados
  }

  const restoredMetrics = collectSnapshot(container, isolatedDb);

  console.log("\n📊 3. Comparativo Origem vs. Ambiente Isolado Restaurado:");
  console.table({
    origem: sourceMetrics,
    restaurado_isolado: restoredMetrics,
  });

  const mismatches = (Object.keys(sourceMetrics) as Array<keyof typeof sourceMetrics>).filter(
    (k) => sourceMetrics[k] !== restoredMetrics[k],
  );

  // Limpa o banco isolado temporário
  psql(container, "postgres", `DROP DATABASE IF EXISTS ${isolatedDb};`);

  if (mismatches.length > 0) {
    throw new Error(
      `Divergência encontrada após restauração nos indicadores: ${mismatches.join(", ")}`,
    );
  }

  console.log("✅ 4. Restauração isolada 100% íntegra! Todos os indicadores conferem exatamente.");
}

main().catch((err) => {
  console.error("❌ Falha na verificação de backup/restauração:", err.message);
  process.exit(1);
});
