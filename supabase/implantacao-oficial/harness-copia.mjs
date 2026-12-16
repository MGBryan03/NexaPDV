// Implantacao oficial NexaPDV - harness de teste sobre a copia isolada.
//
// Prova, numa base descartavel (PGlite, sem projeto Supabase pago):
//   1. restore fiel do backup legado (contagens/somas);
//   2. passo 10 (isolar legado) + 64 migrations + passo 20 (dados do
//      Bar do Naldo, Essencial) + passo 30 (superadmin de teste);
//   3. reconciliacao passo 40 com diferencas zero e exclusao das 8
//      empresas de teste do modelo novo;
//   4. idempotencia (rodar 20/30 de novo nao duplica);
//   5. RLS sem politica permissiva no public e modulos exatos do
//      Essencial (sem dashboard/financeiro/CRM/compras/integracoes);
//   6. passo 50 (exclusao limpa do legado) preservando o Naldo;
//   7. rollback (segunda copia) devolvendo o legado integral a public.
//
// Uso (pasta descartavel fora do repo, com @electric-sql/pglite):
//   NEXA_BACKUP_DIR=~/workspace/nexapdv-migracao-oficial/backup \
//     node supabase/implantacao-oficial/harness-copia.mjs
// Saida: relatorio JSON em stdout (sem dados pessoais; so agregados).
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { restoreLegacy } from "./02-restore-legado.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS = join(HERE, "..", "migrations");
const BACKUP = process.env.NEXA_BACKUP_DIR;
if (!BACKUP) throw new Error("Defina NEXA_BACKUP_DIR (pasta do backup, fora do git)");

const { PGlite } = await import("@electric-sql/pglite");
const { pgcrypto } = await import("@electric-sql/pglite/contrib/pgcrypto");
const { pg_trgm } = await import("@electric-sql/pglite/contrib/pg_trgm");
const { uuid_ossp } = await import("@electric-sql/pglite/contrib/uuid_ossp");

const sqlFile = (name) => readFileSync(join(HERE, name), "utf8");
let failures = 0;
const check = (label, cond, extra = "") => {
  console.log(`${cond ? "PASS" : "FAIL"} ${label}${extra ? " :: " + extra : ""}`);
  if (!cond) failures++;
};
const num = (v) => Number(v);
// Somas esperadas derivadas do backup (nenhum valor real no repo).
const readJsonl = (name) =>
  readFileSync(join(BACKUP, name), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));
const allSales = readJsonl("data-sales.jsonl");
const allProducts = readJsonl("data-products.jsonl");
const companies = readJsonl("data-companies.jsonl");
const salesByCompany = new Map();
for (const s of allSales)
  salesByCompany.set(s.company_id, (salesByCompany.get(s.company_id) ?? 0) + 1);
const realCompany = companies
  .filter((c) => c.name === "Bar do Naldo")
  .sort((a, b) => (salesByCompany.get(b.id) ?? 0) - (salesByCompany.get(a.id) ?? 0))[0];
const sum = (rows, key) => rows.reduce((acc, r) => acc + Number(r[key]), 0);
const EXPECT = {
  vendasSomaTotal: sum(allSales, "total_amount"),
  estoqueTotal: sum(allProducts, "stock"),
  vendasSomaReal: sum(
    allSales.filter((s) => s.company_id === realCompany.id),
    "total_amount",
  ),
  estoqueReal: sum(
    allProducts.filter((p) => p.company_id === realCompany.id),
    "stock",
  ),
};

async function freshCopy() {
  const db = new PGlite({ extensions: { pgcrypto, pg_trgm, uuid_ossp } });
  await db.exec(sqlFile("00-prelude-copia-local.sql"));
  const counts = await restoreLegacy(db, BACKUP);
  return { db, counts };
}

async function applyMigrations(db) {
  const files = readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const f of files) await db.exec(readFileSync(join(MIGRATIONS, f), "utf8"));
  return files.length;
}

// ---- Copia 1: caminho completo ate a finalizacao ---------------------------
{
  const { db, counts } = await freshCopy();
  console.log("restore:", counts);
  check(
    "restore contagens",
    counts.companies === 9 &&
      counts.products === 229 &&
      counts.sales === 652 &&
      counts.sale_items === 1982 &&
      counts.cash_sessions === 11 &&
      counts.cash_movements === 4 &&
      counts.user_profiles === 2 &&
      counts.auth_users === 2,
  );
  const sums = await db.query(
    `select (select sum(total_amount) from public.sales) v,
            (select sum(stock) from public.products) e,
            (select count(*) from pg_policies where schemaname='public' and qual='true') pol`,
  );
  check(
    "restore somas/politicas permissivas legadas",
    num(sums.rows[0].v) === EXPECT.vendasSomaTotal &&
      num(sums.rows[0].e) === EXPECT.estoqueTotal &&
      num(sums.rows[0].pol) === 9,
    JSON.stringify(sums.rows[0]),
  );

  await db.exec(sqlFile("10-renomear-legado.sql"));
  const nMig = await applyMigrations(db);
  check("64 migrations aplicadas sobre public vazio", nMig === 64);

  await db.exec(sqlFile("20-dados-bar-do-naldo.sql"));
  // Superadmin de teste da copia (na janela: conta nova real via Auth).
  const fakeAdmin = "00000000-0000-4000-8000-000000000001";
  await db.query(
    `insert into auth.users (id, email, created_at) values ($1, 'superadmin-copia@local', now())`,
    [fakeAdmin],
  );
  await db.query(`select set_config('implantacao.superadmin_user_id', $1, false)`, [fakeAdmin]);
  await db.exec(sqlFile("30-provisionamento-superadmin.sql"));

  const rec1 = (await db.query(sqlFile("40-reconciliacao.sql"))).rows[0].reconciliacao;
  console.log("reconciliacao:", JSON.stringify(rec1, null, 1));
  const diffs = Object.values(rec1.diferencas).map(num);
  check(
    "reconciliacao diferencas zero",
    diffs.every((d) => d === 0),
  );
  check(
    "so o Bar do Naldo no modelo novo",
    num(rec1.depois_novo.empresas) === 1 && num(rec1.antes_legado.empresas_teste_legado) === 8,
  );
  check(
    "assinatura Essencial ativa",
    rec1.assinatura.plan_code === "essencial" && rec1.assinatura.status === "active",
  );
  check(
    "modulos exatos do Essencial",
    JSON.stringify([...rec1.modulos].sort()) ===
      JSON.stringify(["cash", "pdv", "products", "sales", "settings", "team"]),
    JSON.stringify(rec1.modulos),
  );
  check(
    "cargos provisionados",
    rec1.cargos.includes("proprietario") && rec1.cargos.length === 5,
    JSON.stringify(rec1.cargos),
  );
  check("platform_staff superadmin da copia", num(rec1.platform_staff_ativos) === 1);
  check("sem politica permissiva no public novo", num(rec1.politicas_permissivas_public) === 0);
  check(
    "pagamentos historicos = vendas e soma confere",
    num(rec1.depois_novo.pagamentos) === num(rec1.depois_novo.vendas) &&
      num(rec1.depois_novo.pagamentos_soma) === num(rec1.depois_novo.vendas_soma),
  );
  check(
    "aberturas de estoque no ledger",
    num(rec1.depois_novo.aberturas_estoque) > 0,
    String(rec1.depois_novo.aberturas_estoque),
  );

  // Idempotencia: rodar 20/30 de novo nao muda nada.
  await db.exec(sqlFile("20-dados-bar-do-naldo.sql"));
  await db.exec(sqlFile("30-provisionamento-superadmin.sql"));
  const rec2 = (await db.query(sqlFile("40-reconciliacao.sql"))).rows[0].reconciliacao;
  check(
    "idempotencia 20/30",
    JSON.stringify(rec2.depois_novo) === JSON.stringify(rec1.depois_novo),
  );

  // RLS real: authenticated sem sessao nao ve vendas do Naldo.
  await db.exec(`set role authenticated`);
  const seen = await db.query(`select count(*)::int n from public.sales`);
  await db.exec(`reset role`);
  check("RLS: authenticated anonimo ve 0 vendas", num(seen.rows[0].n) === 0);

  // Finalizacao: exclusao limpa das 8 de teste + legado.
  await db.query(`select set_config('implantacao.finalizar_confirmado', 'sim', false)`);
  await db.exec(sqlFile("50-finalizar-excluir-legado.sql"));
  const fin = await db.query(
    `select (select count(*) from public.companies) empresas,
            (select count(*) from public.sales) vendas,
            (select sum(total_amount) from public.sales) soma,
            (select count(*) from public.products) produtos,
            (select sum(stock) from public.products) estoque,
            to_regnamespace('legado_oficial') is null as legado_removido`,
  );
  console.log("pos-finalizacao:", fin.rows[0]);
  check(
    "exclusao limpa: so Naldo, dados integros, legado removido",
    num(fin.rows[0].empresas) === 1 &&
      num(fin.rows[0].vendas) === 648 &&
      num(fin.rows[0].soma) === EXPECT.vendasSomaReal &&
      num(fin.rows[0].produtos) === 225 &&
      num(fin.rows[0].estoque) === EXPECT.estoqueReal &&
      fin.rows[0].legado_removido === true,
  );
  await db.close();
}

// ---- Copia 2: rollback pre-virada devolve o legado integral -----------------
{
  const { db } = await freshCopy();
  await db.exec(sqlFile("10-renomear-legado.sql"));
  await applyMigrations(db);
  await db.exec(sqlFile("20-dados-bar-do-naldo.sql"));
  await db.query(`select set_config('implantacao.rollback_confirmado', 'sim', false)`);
  await db.exec(sqlFile("90-rollback-copia.sql"));
  const rb = await db.query(
    `select (select count(*) from public.companies) empresas,
            (select count(*) from public.sales) vendas,
            (select sum(total_amount) from public.sales) soma,
            (select count(*) from public.products) produtos,
            (select count(*) from public.sale_items) itens`,
  );
  console.log("pos-rollback:", rb.rows[0]);
  check(
    "rollback devolve legado integral (9 empresas, 652 vendas)",
    num(rb.rows[0].empresas) === 9 &&
      num(rb.rows[0].vendas) === 652 &&
      num(rb.rows[0].soma) === EXPECT.vendasSomaTotal &&
      num(rb.rows[0].produtos) === 229 &&
      num(rb.rows[0].itens) === 1982,
  );
  await db.close();
}

console.log(failures === 0 ? "HARNESS OK" : `HARNESS COM ${failures} FALHA(S)`);
process.exit(failures === 0 ? 0 : 1);
