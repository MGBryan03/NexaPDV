// Implantacao oficial NexaPDV - harness de teste sobre a copia isolada.
//
// Prova, numa base descartavel (PGlite, sem projeto Supabase pago):
//   1. restore fiel do backup legado (contagens/somas derivadas do
//      manifesto/inventario do backup - 4.3, nada hardcoded de 16/12);
//   2. passo 10 exigindo UUID confirmado (4.5; sem ele recusa), +
//      migrations + passo 20 (Bar do Naldo, Essencial) + passo 30;
//   3. reconciliacao passo 40 com diferencas zero e empresas de teste
//      fora do modelo novo, preservadas no legado isolado (4.1);
//   4. idempotencia (rodar 20/30 de novo nao duplica);
//   5. RLS sem politica permissiva no public, modulos do Essencial e
//      legado revogado de anon/authenticated/service_role;
//   6. passo 50 RECUSA sem as travas (nao roda por acidente na janela)
//      e so exclui com retencao atestada + lista exata de UUIDs (4.1/4.5);
//   7. saldo historico 7.3: venda sintetica fiado/parcial no legado
//      importa com remaining_amount preservado e consultavel no
//      Essencial; fiado NOVO via checkout do proprietario e recusado;
//   7b. Rev11 5.3: contadores/liquido/categorias obrigatorios e
//      PRIMEIRA VENDA NOVA sobre a copia migrada (numero continuo,
//      idempotencia, baixa de estoque, comprovante, reversao);
//   7c. Rev12 3.2 (ressalva): abertura e fechamento de caixa pelo
//      FLUXO NORMAL (RPCs open/close_cash_session_tx como proprietario
//      autenticado), nao so sessao preparada direto na copia;
//   8. rollback funcional completo (4.2, segunda copia): estrutura
//      (tabelas/funcoes/trigger de cadastro/politicas/grants/RLS),
//      auth.users preservado, RPCs legadas executaveis, abertura de
//      caixa, venda legada, ajuste de estoque e permissoes reais.
//      Login antigo real nao e testavel sem hashes de senha (limite
//      documentado): valida-se o estrutural (auth.users + trigger).
//
// Uso (pasta descartavel fora do repo, com @electric-sql/pglite):
//   NEXA_BACKUP_DIR=~/workspace/nexapdv-migracao-oficial/backup-<ts> \
//   NEXA_EMPRESA_REAL_UUID=<uuid confirmado fora do git> \
//     node supabase/implantacao-oficial/harness-copia.mjs
// Opcional: NEXA_EMPRESAS_TESTE_UUIDS=<uuid,uuid,...> (lista confirmada;
// se informada, tem que conferir exatamente com as demais empresas).
// Saida: PASS/FAIL por verificacao (so agregados, sem dados pessoais).
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { restoreLegacy } from "./02-restore-legado.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS = join(HERE, "..", "migrations");
const BACKUP = process.env.NEXA_BACKUP_DIR;
if (!BACKUP) throw new Error("Defina NEXA_BACKUP_DIR (pasta do backup, fora do git)");
const REAL_UUID = process.env.NEXA_EMPRESA_REAL_UUID;
if (!REAL_UUID)
  throw new Error("Defina NEXA_EMPRESA_REAL_UUID (UUID confirmado manualmente, fora do git - 4.5)");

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
const approx = (a, b) => Math.abs(Number(a) - Number(b)) < 0.005;

// 4.3: expectativas derivadas do backup/inventario, nunca hardcoded.
const manifest = JSON.parse(readFileSync(join(BACKUP, "manifest.json"), "utf8"));
const COUNTS = manifest.counts;
const readJsonl = (name) =>
  readFileSync(join(BACKUP, name), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));
const allSales = readJsonl("data-sales.jsonl");
const allProducts = readJsonl("data-products.jsonl");
const companies = readJsonl("data-companies.jsonl");
const catalog = JSON.parse(readFileSync(join(BACKUP, "schema-catalog.json"), "utf8"));
const salesByCompany = new Map();
for (const s of allSales)
  salesByCompany.set(s.company_id, (salesByCompany.get(s.company_id) ?? 0) + 1);
// 4.5: empresa real pelo UUID confirmado; nome/volume so verificacao.
const realCompany = companies.find((c) => c.id === REAL_UUID);
if (!realCompany) throw new Error("NEXA_EMPRESA_REAL_UUID nao existe no backup");
const testCompanies = companies.filter((c) => c.id !== REAL_UUID);
if (process.env.NEXA_EMPRESAS_TESTE_UUIDS) {
  const listed = process.env.NEXA_EMPRESAS_TESTE_UUIDS.split(",")
    .map((x) => x.trim())
    .sort();
  const actual = testCompanies.map((c) => c.id).sort();
  if (JSON.stringify(listed) !== JSON.stringify(actual))
    throw new Error("NEXA_EMPRESAS_TESTE_UUIDS nao confere com o backup");
}
const sum = (rows, key) => rows.reduce((acc, r) => acc + Number(r[key]), 0);
const realSales = allSales.filter((s) => s.company_id === REAL_UUID);
const realProducts = allProducts.filter((p) => p.company_id === REAL_UUID);
const EXPECT = {
  vendasSomaTotal: sum(allSales, "total_amount"),
  estoqueTotal: sum(allProducts, "stock"),
  vendasSomaReal: sum(realSales, "total_amount"),
  estoqueReal: sum(realProducts, "stock"),
  politicasPermissivas: (catalog.policies ?? []).filter((p) => p.qual === "true").length,
  funcoesLegadas: (catalog.functions ?? []).length,
};
check(
  "UUID confirmado: nome Bar do Naldo e maior volume (verificacao adicional)",
  realCompany.name === "Bar do Naldo" &&
    realSales.length > 0 &&
    companies
      .filter((c) => c.name === "Bar do Naldo" && c.id !== REAL_UUID)
      .every((c) => (salesByCompany.get(c.id) ?? 0) < realSales.length),
);

async function freshCopy() {
  const db = new PGlite({ extensions: { pgcrypto, pg_trgm, uuid_ossp } });
  await db.exec(sqlFile("00-prelude-copia-local.sql"));
  const counts = await restoreLegacy(db, BACKUP);
  return { db, counts };
}
// Total homologado para a janela: se uma migration nova entrar, o
// harness reprova de proposito -- atualizar a homologacao (e este
// numero) antes da CI definitiva, nunca aplicar a mais no oficial.
const EXPECTED_MIGRATIONS = 76;
async function applyMigrations(db) {
  const files = readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const f of files) await db.exec(readFileSync(join(MIGRATIONS, f), "utf8"));
  return files.length;
}
const migrationFileCount = () => readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).length;
async function expectRefusal(db, label, fn) {
  try {
    await fn();
    check(label, false, "nao recusou");
  } catch {
    check(label, true);
  }
}
const setRealUuid = (db) =>
  db.query(`select set_config('implantacao.empresa_real_uuid', $1, false)`, [REAL_UUID]);

// ---- Copia 1: caminho completo; legado preservado, 50 so com travas -------
{
  const { db, counts } = await freshCopy();
  console.log("restore:", counts);
  check(
    "restore contagens = manifesto do backup (4.3)",
    Object.entries(COUNTS).every(([k, v]) => counts[k] === v),
  );
  const sums = await db.query(
    `select (select sum(total_amount) from public.sales) v,
            (select sum(stock) from public.products) e,
            (select count(*) from pg_policies where schemaname='public' and qual='true') pol`,
  );
  check(
    "restore somas/politicas permissivas legadas",
    approx(sums.rows[0].v, EXPECT.vendasSomaTotal) &&
      num(sums.rows[0].e) === EXPECT.estoqueTotal &&
      num(sums.rows[0].pol) === EXPECT.politicasPermissivas,
  );

  // 4.5: sem UUID confirmado o passo 10 recusa e nao isola nada.
  await expectRefusal(db, "passo 10 recusa sem UUID confirmado (4.5)", () =>
    db.exec(sqlFile("10-renomear-legado.sql")),
  );
  await setRealUuid(db);
  await db.exec(sqlFile("10-renomear-legado.sql"));
  // Idempotencia do passo 10 ja isolado (revalida UUID).
  await db.exec(sqlFile("10-renomear-legado.sql"));
  check("passo 10 idempotente com UUID confirmado", true);

  const nMig = await applyMigrations(db);
  check(
    `migrations aplicadas = total de arquivos = ${EXPECTED_MIGRATIONS} homologadas`,
    nMig === migrationFileCount() && nMig === EXPECTED_MIGRATIONS,
    `aplicadas=${nMig} arquivos=${migrationFileCount()}`,
  );

  await db.exec(sqlFile("20-dados-bar-do-naldo.sql"));
  const fakeAdmin = "00000000-0000-4000-8000-000000000001";
  await db.query(
    `insert into auth.users (id, email, created_at) values ($1, 'superadmin-copia@local', now())`,
    [fakeAdmin],
  );
  await db.query(`select set_config('implantacao.superadmin_user_id', $1, false)`, [fakeAdmin]);
  await db.exec(sqlFile("30-provisionamento-superadmin.sql"));

  const rec1 = (await db.query(sqlFile("40-reconciliacao.sql"))).rows[0].reconciliacao;
  console.log("reconciliacao:", JSON.stringify(rec1, null, 1));
  check(
    "reconciliacao diferencas zero",
    Object.values(rec1.diferencas)
      .map(num)
      .every((d) => d === 0),
  );
  check(
    "so a empresa real no modelo novo; testes preservadas no legado (4.1)",
    num(rec1.depois_novo.empresas) === 1 &&
      num(rec1.antes_legado.empresas_teste_legado) === testCompanies.length &&
      num(rec1.antes_legado.empresas_legado_total) === companies.length,
  );
  check(
    "assinatura Essencial ativa",
    rec1.assinatura.plan_code === "essencial" && rec1.assinatura.status === "active",
  );
  check(
    "modulos exatos do Essencial",
    JSON.stringify([...rec1.modulos].sort()) ===
      JSON.stringify(["cash", "pdv", "products", "sales", "settings", "team"]),
  );
  check("cargos provisionados", rec1.cargos.includes("proprietario") && rec1.cargos.length === 5);
  check("platform_staff superadmin da copia", num(rec1.platform_staff_ativos) === 1);
  const concessao = await db.query(
    `select count(*)::int n from public.company_feature_concessions
      where company_id = $1 and feature = 'personalizacao_comprovantes'
        and revoked_at is null`,
    [REAL_UUID],
  );
  check(
    "concessao de comprovantes do Naldo ativa (Essencial, so esta empresa)",
    concessao.rows[0].n === 1,
  );
  check("sem politica permissiva no public novo", num(rec1.politicas_permissivas_public) === 0);
  const licNaldo = await db.query(
    `select count(*)::int n,
            count(*) filter (where s.plan_code='essencial' and s.status='active'
                             and s.billing_cycle='monthly')::int ok,
            (select p.monthly_price from public.saas_plans p where p.code='essencial') preco,
            (select count(*)::int from public.saas_invoices i where i.company_id=$1) faturas
       from public.saas_subscriptions s where s.company_id=$1`,
    [REAL_UUID],
  );
  check(
    "Rev9 5.4: exatamente 1 assinatura Essencial R$100 ativa, sem faturas ficticias (vencimento = decisao Miguel na janela)",
    licNaldo.rows[0].n === 1 &&
      licNaldo.rows[0].ok === 1 &&
      Number(licNaldo.rows[0].preco) === 100 &&
      licNaldo.rows[0].faturas === 0,
    JSON.stringify(licNaldo.rows[0]),
  );
  check(
    "pagamentos historicos = vendas com pagamento e soma = pago aplicado (7.3)",
    num(rec1.depois_novo.pagamentos) ===
      realSales.filter((x) => Number(x.amount_paid) > 0).length &&
      approx(rec1.depois_novo.pagamentos_soma, rec1.antes_legado.pagamentos_esperado_soma) &&
      approx(rec1.diferencas.amount_paid_soma, 0) &&
      approx(rec1.diferencas.saldo_pendente_soma, 0) &&
      num(rec1.diferencas.vendas_com_saldo) === 0,
  );
  check("aberturas de estoque no ledger", num(rec1.depois_novo.aberturas_estoque) > 0);
  // Rev11 5.3: verificacoes obrigatorias individuais (nao so diferencas).
  check(
    "Rev11 5.3 proximo numero de venda = maior historico + 1",
    num(rec1.depois_novo.proximo_numero_venda) === num(rec1.depois_novo.maior_numero_venda) + 1,
    `maior=${rec1.depois_novo.maior_numero_venda} proximo=${rec1.depois_novo.proximo_numero_venda}`,
  );
  check(
    "Rev11 5.3 proximo cupom inicializado (= maior historico + 1)",
    num(rec1.depois_novo.proximo_numero_cupom) === num(rec1.depois_novo.maior_numero_venda) + 1,
    `cupom=${rec1.depois_novo.proximo_numero_cupom}`,
  );
  check(
    "Rev11 5.3 pagamentos historicos com liquido preservado (sem liquido=0)",
    num(rec1.depois_novo.pagamentos_sem_liquido) === 0 && num(rec1.depois_novo.pagamentos) > 0,
    `sem_liquido=${rec1.depois_novo.pagamentos_sem_liquido}`,
  );
  const catCheck = await db.query(
    `select (select count(distinct coalesce(nullif(btrim(category), ''), 'Geral'))
               from public.products where company_id = $1)::int categorias_produtos,
            (select count(*)::int from public.product_categories
              where company_id = $1) categorias_formais,
            (select count(*)::int from public.products p
              where p.company_id = $1 and not exists (
                select 1 from public.product_categories pc
                 where pc.company_id = p.company_id
                   and lower(pc.name) =
                       lower(coalesce(nullif(btrim(p.category), ''), 'Geral'))))
              produtos_sem_categoria`,
    [REAL_UUID],
  );
  check(
    "Rev11 5.3 categorias formais correspondem aos produtos importados",
    catCheck.rows[0].produtos_sem_categoria === 0 &&
      catCheck.rows[0].categorias_formais >= catCheck.rows[0].categorias_produtos &&
      num(rec1.depois_novo.categorias) === catCheck.rows[0].categorias_formais,
    JSON.stringify(catCheck.rows[0]),
  );

  await db.exec(sqlFile("20-dados-bar-do-naldo.sql"));
  await db.exec(sqlFile("30-provisionamento-superadmin.sql"));
  const rec2 = (await db.query(sqlFile("40-reconciliacao.sql"))).rows[0].reconciliacao;
  check(
    "idempotencia 20/30",
    JSON.stringify(rec2.depois_novo) === JSON.stringify(rec1.depois_novo),
  );

  await db.exec(`set role authenticated`);
  const seen = await db.query(`select count(*)::int n from public.sales`);
  await db.exec(`reset role`);
  check("RLS: authenticated anonimo ve 0 vendas", num(seen.rows[0].n) === 0);

  // 7.3: venda historica sintetica fiado/parcial (total 100, pago 40)
  // no legado importa preservando o saldo, consultavel no Essencial;
  // fiado NOVO do proprietario via checkout continua recusado.
  {
    const synthId = "00000000-0000-4000-8000-000000000731";
    await db.query(
      `insert into legado_oficial.sales
         (id, total_amount, amount_paid, discount, payment_method, created_at,
          cash_session_id, company_id, customer_name)
       values ($1, 100, 40, 0, 'fiado', now(), null, $2, 'Cliente sintetico 7.3')`,
      [synthId, REAL_UUID],
    );
    await db.exec(sqlFile("20-dados-bar-do-naldo.sql"));
    const imported = await db.query(
      `select amount_paid, remaining_amount, remaining_balance, status,
              (select amount from public.sale_payments sp where sp.sale_id = s.id) pagamento
         from public.sales s where s.id = $1`,
      [synthId],
    );
    check(
      "7.3 historico fiado/parcial importa com saldo preservado (pago 40, saldo 60)",
      imported.rows.length === 1 &&
        approx(imported.rows[0].amount_paid, 40) &&
        approx(imported.rows[0].remaining_amount, 60) &&
        approx(imported.rows[0].remaining_balance, 60) &&
        approx(imported.rows[0].pagamento, 40),
      JSON.stringify(imported.rows[0] ?? null),
    );
    const recSynth = (await db.query(sqlFile("40-reconciliacao.sql"))).rows[0].reconciliacao;
    check(
      "7.3 reconciliacao com saldo: diferencas amount_paid/saldo zero",
      approx(recSynth.diferencas.amount_paid_soma, 0) &&
        approx(recSynth.diferencas.saldo_pendente_soma, 0) &&
        num(recSynth.diferencas.vendas_com_saldo) === 0 &&
        approx(recSynth.depois_novo.saldo_pendente_soma, 60),
    );
    // Consultavel pelo proprietario (Essencial) via RLS real.
    const owner = (
      await db.query(
        `select id from public.user_profiles where company_id = $1 and role = 'proprietario' limit 1`,
        [REAL_UUID],
      )
    ).rows[0].id;
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [owner]);
    await db.query(`select set_config('request.jwt.claim.role', 'authenticated', false)`);
    await db.exec(`set role authenticated`);
    const visible = await db.query(`select remaining_amount from public.sales where id = $1`, [
      synthId,
    ]);
    await db.exec(`reset role`);
    check(
      "7.3 saldo historico consultavel pelo proprietario no Essencial (RLS)",
      visible.rows.length === 1 && approx(visible.rows[0].remaining_amount, 60),
    );
    // Fiado NOVO: checkout parcial do proprietario recusado (crm).
    const prod = (
      await db.query(
        `select id, price from public.products where company_id = $1 and stock >= 1 order by stock desc limit 1`,
        [REAL_UUID],
      )
    ).rows[0];
    // Sessao aberta direta como postgres (andaime do teste): a RPC de
    // abertura grava audit log com extensions.digest, ausente na copia.
    await db.query(
      `insert into public.cash_sessions (company_id, user_id, opened_at, opening_amount, status, register_id)
       select $1, $2, now(), 0, 'open', id from public.cash_registers where company_id = $1 limit 1`,
      [REAL_UUID, owner],
    );
    const op = "00000000-0000-4000-8000-000000000732";
    await expectRefusal(db, "7.3 fiado novo no Essencial recusado no checkout", () =>
      db.query(
        `select * from public.checkout_sale_v2(
           _items => $1::jsonb, _payments => $2::jsonb,
           _delivery_fee => 0::numeric, _service_fee => 0::numeric, _allow_partial => true,
           _idempotency_key => $3, _client_operation_id => $3)`,
        [
          JSON.stringify([{ id: prod.id, qty: 1, price: Number(prod.price) || 10 }]),
          JSON.stringify([
            { method: "fiado", amount: Number(prod.price) || 10, status: "manual_registered" },
          ]),
          op,
        ],
      ),
    );
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
    await db.query(`select set_config('request.jwt.claim.role', '', false)`);
    // Limpeza do sintetico: contagens do passo 50 voltam ao backup.
    await db.query(`delete from public.sale_payments where sale_id = $1`, [synthId]);
    await db.query(`delete from public.sales where id = $1`, [synthId]);
    await db.query(`delete from legado_oficial.sales where id = $1`, [synthId]);
  }

  // Rev11 5.3 (decisivo): primeira venda NOVA sobre a copia do legado
  // ja migrada, como proprietario autenticado (Essencial). Numero
  // continuo, segundo envio idempotente, baixa, comprovante e reversao.
  let rev11SaleTotal = 0;
  {
    const owner = (
      await db.query(
        `select id from public.user_profiles where company_id = $1 and role = 'proprietario' limit 1`,
        [REAL_UUID],
      )
    ).rows[0].id;
    const prod = (
      await db.query(
        `select id, price, stock from public.products
          where company_id = $1 and stock >= 2 and price > 0
          order by stock desc limit 1`,
        [REAL_UUID],
      )
    ).rows[0];
    const before = (
      await db.query(
        `select (select coalesce(max(number),0) from public.sales where company_id=$1)::int maior,
                (select next_number from public.company_sale_counters where company_id=$1)::int proximo,
                (select next_receipt_number from public.receipt_settings where company_id=$1)::int cupom,
                (select count(*)::int from public.sales where company_id=$1) vendas`,
        [REAL_UUID],
      )
    ).rows[0];
    // Sessao de caixa aberta do proprietario (a do bloco 7.3 ou nova).
    let session = (
      await db.query(
        `select id from public.cash_sessions
          where company_id = $1 and user_id = $2 and status = 'open'
          order by opened_at desc limit 1`,
        [REAL_UUID, owner],
      )
    ).rows[0];
    if (!session) {
      session = (
        await db.query(
          `insert into public.cash_sessions (company_id, user_id, opened_at, opening_amount, status, register_id)
           select $1, $2, now(), 0, 'open', id from public.cash_registers where company_id = $1 limit 1
           returning id`,
          [REAL_UUID, owner],
        )
      ).rows[0];
    }
    const price = Number(prod.price);
    rev11SaleTotal = price;
    const op = "rev11-primeira-venda-pos-migracao";
    const checkout = () =>
      db.query(
        `select * from public.checkout_sale_v2(
           _items => $1::jsonb, _payments => $2::jsonb,
           _delivery_fee => 0::numeric, _service_fee => 0::numeric,
           _idempotency_key => $3, _client_operation_id => $3,
           _cash_session_id => $4::uuid)`,
        [
          JSON.stringify([{ id: prod.id, qty: 1, price }]),
          JSON.stringify([{ method: "dinheiro", amount: price, status: "manual_registered" }]),
          op,
          session.id,
        ],
      );
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [owner]);
    await db.query(`select set_config('request.jwt.claim.role', 'authenticated', false)`);
    await db.exec(`set role authenticated`);
    const first = (await checkout()).rows[0];
    const stockAfterFirst = num(
      (await db.query(`select stock from public.products where id = $1`, [prod.id])).rows[0].stock,
    );
    check(
      "Rev11 5.3 primeira venda nova registrada com numero continuo",
      // Continuidade pelo contador (a venda sintetica 7.3 consumiu um
      // numero na copia; na janela, proximo = maior+1, provado acima).
      !!first.sale_id && num(first.number) === before.proximo && before.proximo > before.maior,
      `numero=${first.number} esperado=${before.proximo} maior=${before.maior}`,
    );
    check(
      "Rev11 5.3 baixa de estoque correta na primeira venda",
      stockAfterFirst === num(prod.stock) - 1,
      `antes=${prod.stock} depois=${stockAfterFirst}`,
    );
    const second = (await checkout()).rows[0];
    const afterSecond = (
      await db.query(
        `select (select count(*)::int from public.sales where company_id=$1) vendas,
                (select stock from public.products where id=$2) estoque`,
        [REAL_UUID, prod.id],
      )
    ).rows[0];
    check(
      "Rev11 5.3 segundo envio da mesma venda sem duplicacao (idempotencia)",
      second.sale_id === first.sale_id &&
        afterSecond.vendas === before.vendas + 1 &&
        num(afterSecond.estoque) === stockAfterFirst,
      `vendas=${afterSecond.vendas} antes=${before.vendas}`,
    );
    const receipt = (
      await db.query(`select public.allocate_next_receipt_number($1::uuid) as n`, [first.sale_id])
    ).rows[0];
    const saleRow = (
      await db.query(
        `select receipt_number, status, total_amount from public.sales where id = $1`,
        [first.sale_id],
      )
    ).rows[0];
    check(
      "Rev11 5.3 comprovante gerado com numero inicializado",
      num(receipt.n) === before.cupom && num(saleRow.receipt_number) === before.cupom,
      `cupom=${receipt.n} esperado=${before.cupom}`,
    );
    const reversed = (
      await db.query(
        `select public.reverse_sale_tx($1::uuid,'cancelamento','cancelamento harness Rev11',NULL,NULL,'dinheiro',NULL,NULL,$2::uuid) as r`,
        [first.sale_id, session.id],
      )
    ).rows[0].r;
    await db.exec(`reset role`);
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
    await db.query(`select set_config('request.jwt.claim.role', '', false)`);
    const afterReverse = (
      await db.query(
        `select (select stock from public.products where id=$1) estoque,
                (select status from public.sales where id=$2) status`,
        [prod.id, first.sale_id],
      )
    ).rows[0];
    check(
      "Rev11 5.3 cancelamento/reversao consistente (estoque devolvido)",
      reversed &&
        reversed.ok !== false &&
        num(afterReverse.estoque) === num(prod.stock) &&
        afterReverse.status !== saleRow.status,
      `status=${afterReverse.status} estoque=${afterReverse.estoque}`,
    );
  }

  // Rev12 3.2 (ressalva): a sessao da primeira venda foi preparada/
  // reutilizada direto na copia; aqui abertura e fechamento passam
  // pelo fluxo normal da aplicacao (RPCs que o front chama), como
  // proprietario autenticado no Essencial. Fecha a sessao aberta do
  // bloco Rev11, abre nova pela RPC e fecha pela RPC, conferindo
  // status/esperado/diferenca e o pending_cash da abertura. O
  // esperado e lido do resumo do banco (postgres, fora do mascaramento
  // do fechamento cego); contado = esperado (ou 0 se esperado
  // negativo) sempre com justificativa valida, entao divergencia
  // residual nao bloqueia nem fica sem registro.
  {
    const owner = (
      await db.query(
        `select id from public.user_profiles where company_id = $1 and role = 'proprietario' limit 1`,
        [REAL_UUID],
      )
    ).rows[0].id;
    const openSessions = (
      await db.query(
        `select id, register_id, blind_closing from public.cash_sessions
          where company_id = $1 and user_id = $2 and status = 'open'
          order by opened_at asc`,
        [REAL_UUID, owner],
      )
    ).rows;
    const openSession = openSessions[openSessions.length - 1];
    const expectedOf = async (sessionId) =>
      num(
        (await db.query(`select public.cash_session_summary_data($1::uuid) as s`, [sessionId]))
          .rows[0].s.expected_cash,
      );
    const asOwner = async (fn) => {
      await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [owner]);
      await db.query(`select set_config('request.jwt.claim.role', 'authenticated', false)`);
      await db.exec(`set role authenticated`);
      try {
        return await fn();
      } finally {
        await db.exec(`reset role`);
        await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
        await db.query(`select set_config('request.jwt.claim.role', '', false)`);
      }
    };
    const closeRow = async (sessionId) =>
      (
        await db.query(
          `select status, expected_amount, counted_amount, difference_amount
             from public.cash_sessions where id = $1`,
          [sessionId],
        )
      ).rows[0];

    // 1) Fechar pela RPC normal TODAS as sessoes abertas do
    // proprietario (a do bloco Rev11 e eventual caixa antigo aberto
    // do historico -- a RPC de abertura recusa com caixa aberto, como
    // na aplicacao; na janela isso e a anomalia a decidir/fechar).
    let closedAllOk = openSessions.length > 0;
    const closedDetail = [];
    for (const sess of openSessions) {
      const expected = await expectedOf(sess.id);
      const counted = Math.max(expected, 0);
      const closed = await asOwner(
        async () =>
          (
            await db.query(`select public.close_cash_session_tx($1::uuid, $2::numeric, $3) as r`, [
              sess.id,
              counted,
              "fechamento harness Rev12 pelo fluxo normal",
            ])
          ).rows[0].r,
      );
      const row = await closeRow(sess.id);
      closedAllOk &&=
        row.status === "closed" &&
        approx(row.expected_amount, expected) &&
        approx(row.counted_amount, counted) &&
        approx(row.difference_amount, counted - expected) &&
        // Retorno coerente; esperado/diferenca podem vir mascarados
        // (null) no fechamento cego sem visao gerencial.
        approx(closed.counted_amount, counted) &&
        (closed.expected_amount == null || approx(closed.expected_amount, expected)) &&
        (closed.difference_amount == null || approx(closed.difference_amount, counted - expected));
      closedDetail.push(
        `esperado=${row.expected_amount} contado=${row.counted_amount} diferenca=${row.difference_amount} cego=${sess.blind_closing}`,
      );
    }
    check(
      "Rev12 3.2 fechamento das sessoes abertas do proprietario pela RPC normal",
      closedAllOk,
      `sessoes=${openSessions.length} ${closedDetail.join(" | ")}`,
    );

    // 2) Abrir nova sessao pela RPC normal (mesmo terminal, se houver).
    const pendingBefore = num(
      (
        await db.query(
          `select count(*)::int n from public.sale_refund_allocations
            where company_id = $1 and status = 'pending_cash'`,
          [REAL_UUID],
        )
      ).rows[0].n,
    );
    const opened = await asOwner(
      async () =>
        (
          await db.query(
            `select public.open_cash_session_tx(
               _opening_amount => 50::numeric, _register_id => $1::uuid,
               _terminal_name => 'Harness Rev12', _shift_label => 'Integral',
               _blind_closing => false) as r`,
            [openSession.register_id],
          )
        ).rows[0].r,
    );
    const newSessionId = opened.session?.id;
    const pendingAfter = num(
      (
        await db.query(
          `select count(*)::int n from public.sale_refund_allocations
            where company_id = $1 and status = 'pending_cash'`,
          [REAL_UUID],
        )
      ).rows[0].n,
    );
    check(
      "Rev12 3.2 abertura de nova sessao pela RPC normal (pending_cash coerente)",
      !!newSessionId &&
        opened.session.status === "open" &&
        opened.session.user_id === owner &&
        approx(opened.session.opening_amount, 50) &&
        num(opened.pending_cash_remaining) === pendingAfter &&
        pendingAfter <= pendingBefore &&
        // Baixa de pending_cash na abertura sai desta gaveta: o
        // esperado nasce 50 menos o total baixado.
        approx(await expectedOf(newSessionId), 50 - num(opened.pending_cash_settled_total)),
      `status=${opened.session?.status} abertura=${opened.session?.opening_amount} pending_antes=${pendingBefore} pending_depois=${pendingAfter} baixado=${opened.pending_cash_settled_total}`,
    );

    // 3) Fechar a nova sessao pela RPC normal.
    const expected2 = await expectedOf(newSessionId);
    const counted2 = Math.max(expected2, 0);
    const closed2 = await asOwner(
      async () =>
        (
          await db.query(`select public.close_cash_session_tx($1::uuid, $2::numeric, $3) as r`, [
            newSessionId,
            counted2,
            "fechamento harness Rev12 pelo fluxo normal",
          ])
        ).rows[0].r,
    );
    const row2 = await closeRow(newSessionId);
    const stillOpen = num(
      (
        await db.query(
          `select count(*)::int n from public.cash_sessions
            where company_id = $1 and user_id = $2 and status = 'open'`,
          [REAL_UUID, owner],
        )
      ).rows[0].n,
    );
    check(
      "Rev12 3.2 fechamento da nova sessao pela RPC normal",
      row2.status === "closed" &&
        approx(row2.expected_amount, expected2) &&
        approx(row2.counted_amount, counted2) &&
        approx(row2.difference_amount, counted2 - expected2) &&
        approx(closed2.expected_amount, expected2) &&
        approx(closed2.difference_amount, counted2 - expected2),
      `status=${row2.status} esperado=${row2.expected_amount} contado=${row2.counted_amount} diferenca=${row2.difference_amount}`,
    );
    check(
      "Rev12 3.2 nenhuma sessao do proprietario resta aberta apos o fluxo normal",
      stillOpen === 0,
      `abertas=${stillOpen}`,
    );
  }

  // 4.1: legado isolado/protegido durante a retencao.
  const priv = await db.query(
    `select has_schema_privilege('anon','legado_oficial','usage') anon_uso,
            has_schema_privilege('authenticated','legado_oficial','usage') auth_uso,
            has_schema_privilege('service_role','legado_oficial','usage') svc_uso,
            (select count(*) from legado_oficial.companies) empresas_legado`,
  );
  check(
    "legado revogado de anon/authenticated/service_role e preservado (4.1)",
    !priv.rows[0].anon_uso &&
      !priv.rows[0].auth_uso &&
      !priv.rows[0].svc_uso &&
      num(priv.rows[0].empresas_legado) === companies.length,
  );

  // 4.1/4.5: passo 50 recusa sem travas e com lista errada.
  await expectRefusal(db, "passo 50 recusa sem confirmacoes (fora da janela)", () =>
    db.exec(sqlFile("50-finalizar-excluir-legado.sql")),
  );
  await db.query(`select set_config('implantacao.finalizar_confirmado','sim',false)`);
  await db.query(`select set_config('implantacao.retencao_7_14_dias_cumprida','sim',false)`);
  await db.query(
    `select set_config('implantacao.empresas_teste_uuids','00000000-0000-4000-8000-000000000099',false)`,
  );
  await expectRefusal(db, "passo 50 recusa com lista de UUIDs divergente (4.5)", () =>
    db.exec(sqlFile("50-finalizar-excluir-legado.sql")),
  );
  // Com retencao atestada + lista exata: exclusao posterior limpa.
  await db.query(`select set_config('implantacao.empresas_teste_uuids', $1, false)`, [
    testCompanies.map((c) => c.id).join(","),
  ]);
  await db.exec(sqlFile("50-finalizar-excluir-legado.sql"));
  const fin = await db.query(
    `select (select count(*) from public.companies) empresas,
            (select count(*) from public.sales) vendas,
            (select sum(total_amount) from public.sales) soma,
            (select count(*) from public.products) produtos,
            (select sum(stock) from public.products) estoque,
            to_regnamespace('legado_oficial') is null as legado_removido`,
  );
  check(
    "passo 50 posterior com travas: so empresa real, dados integros",
    num(fin.rows[0].empresas) === 1 &&
      num(fin.rows[0].vendas) === realSales.length + 1 &&
      approx(fin.rows[0].soma, EXPECT.vendasSomaReal + rev11SaleTotal) &&
      num(fin.rows[0].produtos) === realProducts.length &&
      num(fin.rows[0].estoque) === EXPECT.estoqueReal &&
      fin.rows[0].legado_removido === true,
  );
  await db.close();
}

// ---- Copia 2: rollback funcional completo (4.2) ----------------------------
{
  const { db } = await freshCopy();
  const structure = async () => {
    const q = async (sql) => (await db.query(sql)).rows;
    return {
      tabelas: await q(
        `select table_name from information_schema.tables
         where table_schema='public' and table_type='BASE TABLE' order by 1`,
      ),
      funcoes: await q(
        `select p.proname || '(' || oidvectortypes(p.proargtypes) || ')' sig
         from pg_proc p join pg_namespace n on n.oid=p.pronamespace
         where n.nspname='public' and p.prokind in ('f','p','a')
           and not exists (select 1 from pg_depend d where d.objid=p.oid and d.deptype='e')
         order by 1`,
      ),
      triggers: await q(
        `select t.tgname, c.relname tabela, ns.nspname esquema
         from pg_trigger t join pg_class c on c.oid=t.tgrelid
         join pg_namespace ns on ns.oid=c.relnamespace
         where not t.tgisinternal
           and ((ns.nspname='public') or (ns.nspname='auth' and c.relname='users'))
         order by 3,2,1`,
      ),
      politicas: await q(
        `select tablename, policyname, cmd, roles::text roles, qual, with_check
         from pg_policies where schemaname='public' order by 1,2`,
      ),
      rls: await q(
        `select c.relname, c.relrowsecurity, c.relforcerowsecurity
         from pg_class c join pg_namespace n on n.oid=c.relnamespace
         where n.nspname='public' and c.relkind='r' order by 1`,
      ),
      grantsTabela: await q(
        `select table_name, grantee, privilege_type
         from information_schema.role_table_grants
         where table_schema='public' and grantee <> 'postgres' order by 1,2,3`,
      ),
      grantsSchema: await q(
        `select case when a.grantee=0 then 'PUBLIC' else r.rolname end grantee,
                a.privilege_type
         from pg_namespace n, aclexplode(n.nspacl) a
         left join pg_roles r on r.oid=a.grantee
         where n.nspname='public' and n.nspacl is not null order by 1,2`,
      ),
      authUsers: await q(
        `select count(*)::int n, md5(string_agg(id::text, ',' order by id)) ids from auth.users`,
      ),
    };
  };
  const antes = await structure();

  await setRealUuid(db);
  await db.exec(sqlFile("10-renomear-legado.sql"));
  const nMig2 = await applyMigrations(db);
  check(
    `copia 2: migrations = total de arquivos = ${EXPECTED_MIGRATIONS}`,
    nMig2 === migrationFileCount() && nMig2 === EXPECTED_MIGRATIONS,
  );
  await db.exec(sqlFile("20-dados-bar-do-naldo.sql"));

  // Rollback recusa sem cenario declarado (protecao transacoes novas).
  await db.query(`select set_config('implantacao.rollback_confirmado','sim',false)`);
  await expectRefusal(db, "rollback recusa sem cenario declarado (4.2)", () =>
    db.exec(sqlFile("90-rollback-copia.sql")),
  );
  await db.query(
    `select set_config('implantacao.rollback_cenario','antes_de_novas_operacoes',false)`,
  );
  await db.exec(sqlFile("90-rollback-copia.sql"));

  const depois = await structure();
  for (const key of Object.keys(antes)) {
    check(
      `rollback estrutura identica: ${key}`,
      JSON.stringify(depois[key]) === JSON.stringify(antes[key]),
      key === "funcoes" ? `${depois[key].length} funcoes` : "",
    );
  }
  const rb = await db.query(
    `select (select count(*) from public.companies) empresas,
            (select count(*) from public.sales) vendas,
            (select sum(total_amount) from public.sales) soma,
            (select count(*) from public.products) produtos,
            (select count(*) from public.sale_items) itens,
            to_regnamespace('legado_oficial') is null as legado_removido`,
  );
  check(
    "rollback contagens/somas do legado integral",
    num(rb.rows[0].empresas) === COUNTS.companies &&
      num(rb.rows[0].vendas) === COUNTS.sales &&
      approx(rb.rows[0].soma, EXPECT.vendasSomaTotal) &&
      num(rb.rows[0].produtos) === COUNTS.products &&
      num(rb.rows[0].itens) === COUNTS.sale_items &&
      rb.rows[0].legado_removido === true,
  );

  // Funcional 1: trigger de cadastro dispara (auth.users -> empresa+perfil).
  const novoUser = "00000000-0000-4000-8000-000000000777";
  await db.query(
    `insert into auth.users (id, email, created_at) values ($1,'rollback-teste@local',now())`,
    [novoUser],
  );
  const perfil = await db.query(
    `select role, status, company_id is not null as tem_empresa
     from public.user_profiles where id=$1`,
    [novoUser],
  );
  check(
    "rollback trigger de cadastro cria perfil/empresa",
    perfil.rows.length === 1 && perfil.rows[0].tem_empresa === true,
    JSON.stringify(perfil.rows[0] ?? null),
  );

  // Funcional 2: abertura de caixa legada como authenticated (permissoes).
  const prod = realProducts.find((p) => Number(p.stock) > 5) ?? realProducts[0];
  await db.exec(`set role authenticated`);
  const caixa = await db.query(
    `insert into public.cash_sessions (company_id, opening_amount, status)
     values ($1, 100, 'open') returning id, status`,
    [REAL_UUID],
  );
  check("rollback abertura de caixa como authenticated", caixa.rows[0].status === "open");
  const visiveis = await db.query(`select count(*)::int n from public.sales`);
  check(
    "rollback permissoes legadas: authenticated le vendas (politica original)",
    num(visiveis.rows[0].n) === COUNTS.sales,
  );
  await db.exec(`reset role`);

  // Funcional 3: ajuste de estoque via RPC legada adjust_stock.
  const estoqueAntes = num(
    (await db.query(`select stock from public.products where id=$1`, [prod.id])).rows[0].stock,
  );
  await db.query(`select public.adjust_stock('entrada', $1, 3, 'teste rollback')`, [prod.id]);
  const estoqueAposAjuste = num(
    (await db.query(`select stock from public.products where id=$1`, [prod.id])).rows[0].stock,
  );
  check("rollback RPC adjust_stock executavel", estoqueAposAjuste === estoqueAntes + 3);

  // Funcional 4: venda legada via RPC finalize_sale (baixa estoque, item).
  const preco = Number(prod.price) || 1;
  const venda = await db.query(
    `select public.finalize_sale($1::numeric, $1::numeric, 0::numeric, $2::jsonb, 'dinheiro') as id`,
    [preco * 2, JSON.stringify([{ product_id: prod.id, quantity: 2, price: preco }])],
  );
  const vendaCheck = await db.query(
    `select (select count(*) from public.sale_items where sale_id=$1) itens,
            (select stock from public.products where id=$2) estoque`,
    [venda.rows[0].id, prod.id],
  );
  check(
    "rollback RPC finalize_sale: venda+item+baixa de estoque",
    num(vendaCheck.rows[0].itens) === 1 &&
      num(vendaCheck.rows[0].estoque) === estoqueAposAjuste - 2,
  );
  await db.close();
}

console.log(failures === 0 ? "HARNESS OK" : `HARNESS COM ${failures} FALHA(S)`);
process.exit(failures === 0 ? 0 : 1);
