// @vitest-environment node
/**
 * FASE 39 — Unidade 3: integração real (39.6), concorrência determinística
 * (39.9) e falhas simuladas (39.10) sobre TODAS as migrations aplicadas
 * num PostgreSQL embarcado (PGlite/WASM, banco isolado descartável —
 * nunca produção).
 *
 * Limitação honesta do ambiente: o PGlite é single-backend (uma sessão,
 * queries serializadas), então aqui os cenários de concorrência rodam
 * como duplicidades sequenciais repetidas (mesmo resultado determinístico
 * esperado). A concorrência com conexões paralelas de verdade roda em
 * PostgreSQL real isolado via scripts/phase39-real-pg-concurrency.mjs
 * (70/70 em 14/12/2026, incluindo a regressão do cancelamento
 * concorrente com a mesma chave corrigida na migration 202612140008).
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  isEligibleForOfflineSync,
  summarizeOfflineQueue,
  type OfflineQueueItemLike,
} from "@/lib/offline-rules";

const COMPANY_A = "11111111-1111-4111-8111-111111111111";
const COMPANY_B = "55555555-5555-4555-8555-555555555555";
const USER_A = "22222222-2222-4222-8222-222222222222";
const USER_B = "66666666-6666-4666-8666-666666666666";
const PRODUCT_A = "33333333-3333-4333-8333-333333333333";
const PRODUCT_B = "77777777-7777-4777-8777-777777777777";
const REPS = 5;

const MIGRATIONS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../supabase/migrations",
);

type Row = Record<string, unknown>;
let db: PGlite;
let sessionA = "";
let productSeq = 0;

const query = async (sql: string): Promise<Row[]> => (await db.query(sql)).rows as Row[];
const one = async (sql: string): Promise<Row> => (await query(sql))[0];
const num = (v: unknown) => Number(v);

async function asUser(uid: string): Promise<void> {
  await db.exec(`
    SELECT set_config('test.uid', '${uid}', false);
    SELECT set_config('test.role', 'authenticated', false);
    SELECT set_config('request.jwt.claim.role', 'authenticated', false);`);
}
async function asService(): Promise<void> {
  await db.exec(`
    SELECT set_config('test.uid', '', false);
    SELECT set_config('test.role', 'service_role', false);
    SELECT set_config('request.jwt.claim.role', 'service_role', false);`);
}

async function newProduct(stock: number, company = COMPANY_A): Promise<string> {
  productSeq += 1;
  const row = await one(
    `INSERT INTO public.products (company_id, name, barcode, price, cost, stock, active, sync_online)
     VALUES ('${company}', 'Produto 39.${productSeq}', '79100${String(productSeq).padStart(8, "0")}',
             10, 5, ${stock}, true, true)
     RETURNING id`,
  );
  return row.id as string;
}
async function stockOf(productId: string): Promise<number> {
  return num((await one(`SELECT stock FROM public.products WHERE id = '${productId}'`)).stock);
}
async function checkout(productId: string, qty: number, key: string): Promise<Row> {
  return one(
    `SELECT * FROM public.checkout_sale_v2(
       _items => '[{"id":"${productId}","qty":${qty},"price":10}]'::jsonb,
       _payments => '[{"method":"dinheiro","amount":${qty * 10},"status":"manual_registered"}]'::jsonb,
       _idempotency_key => '${key}', _client_operation_id => '${key}',
       _cash_session_id => '${sessionA}'::uuid)`,
  );
}
async function omnichannelOrder(
  productId: string,
  externalId: string,
  paymentStatus: "paid" | "pending",
): Promise<Row> {
  const evidence =
    paymentStatus === "paid"
      ? `'{"provider":"psp-39","reference":"${externalId}","amount":10}'::jsonb`
      : "NULL";
  const row = await one(
    `SELECT public.create_omnichannel_order_tx(
       p_company_id => '${COMPANY_A}'::uuid, p_provider => 'wl-39',
       p_channel => 'ecommerce', p_external_order_id => '${externalId}',
       p_customer => '{"name":"Cliente 39"}'::jsonb,
       p_items => '[{"product_id":"${productId}","quantity":1,"unit_price":10}]'::jsonb,
       p_discount => 0, p_shipping => 0, p_payment_method => 'pix',
       p_payment_status => '${paymentStatus}', p_reserve_minutes => 30,
       p_notes => NULL, p_metadata => '{}'::jsonb,
       p_idempotency_key => '${externalId}', p_request_hash => 'hash-${externalId}',
       p_payment_evidence => ${evidence}) AS r`,
  );
  return row.r as Row;
}

// Auditoria planos x funções: e-commerce/integrações/compras são de
// planos superiores; cenários que os operam sobem para Enterprise e
// revogam voltando ao Essencial (sem assinatura), sem resíduo.
async function grantModules(modules: string[]): Promise<void> {
  await asService();
  // Idempotente: concessão anterior (outbox, migration 71) pode ter
  // mantido a assinatura Enterprise ativa entre cenários.
  await query(`DELETE FROM public.saas_subscriptions WHERE company_id = '${COMPANY_A}'`);
  await query(
    `INSERT INTO public.saas_subscriptions (company_id, plan_code, status)
     VALUES ('${COMPANY_A}', 'enterprise', 'active')`,
  );
  await query(
    `UPDATE public.companies
        SET enabled_modules = enabled_modules || '${JSON.stringify(modules)}'::jsonb
      WHERE id = '${COMPANY_A}'`,
  );
}
async function revokeModules(modules: string[]): Promise<void> {
  await asService();
  await query(`DELETE FROM public.saas_subscriptions WHERE company_id = '${COMPANY_A}'`);
  await query(`SELECT public.sync_company_plan_modules('${COMPANY_A}', 'essencial', NULL)`);
  for (const m of [...modules, "nexacommerce", "segment_ops"]) {
    await query(
      `UPDATE public.companies SET enabled_modules = enabled_modules - '${m}'
        WHERE id = '${COMPANY_A}'`,
    );
  }
  await asUser(USER_A);
}

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto, pg_trgm } });
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE ROLE supabase_admin; CREATE ROLE authenticator;
    CREATE SCHEMA auth; CREATE SCHEMA extensions; CREATE SCHEMA realtime;
    CREATE TABLE auth.users (
      id uuid PRIMARY KEY, email text,
      raw_user_meta_data jsonb DEFAULT '{}', created_at timestamptz DEFAULT now());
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
  expect(files.length).toBeGreaterThan(50);
  for (const file of files) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"));
  }
  await db.exec(`
    INSERT INTO auth.users (id, email) VALUES
      ('${USER_A}', 'a@nexa.local'), ('${USER_B}', 'b@nexa.local');
    INSERT INTO public.companies (id, name, timezone) VALUES
      ('${COMPANY_A}', 'Empresa A 39', 'America/Sao_Paulo'),
      ('${COMPANY_B}', 'Empresa B 39', 'America/Sao_Paulo');
    INSERT INTO public.user_profiles (id, company_id, role, status, full_name) VALUES
      ('${USER_A}', '${COMPANY_A}', 'admin', 'ativo', 'Operador A'),
      ('${USER_B}', '${COMPANY_B}', 'admin', 'ativo', 'Operador B');
    INSERT INTO public.products (id, company_id, name, barcode, price, cost, stock, active, sync_online)
    VALUES ('${PRODUCT_A}', '${COMPANY_A}', 'Produto A', '7890001', 10, 5, 50, true, true),
           ('${PRODUCT_B}', '${COMPANY_B}', 'Produto B', '7890002', 20, 8, 7, true, true);
  `);
  await asUser(USER_A);
  const opened = await one(
    `SELECT public.open_cash_session_tx(100, NULL::uuid, 'Terminal 1', 'Turno 39', false) AS r`,
  );
  sessionA = ((opened.r as Row).session as Row).id as string;
}, 180_000);

afterAll(async () => {
  await db.close();
});

describe("39.6 — integração real (migrations + RPCs oficiais)", { timeout: 120_000 }, () => {
  it("venda completa registra itens, pagamentos, estoque, ledger, caixa e outbox", async () => {
    await asUser(USER_A);
    const sale = await checkout(PRODUCT_A, 2, "int-venda-1");
    expect(num(sale.total)).toBe(20);
    expect(sale.idempotent_replay).toBe(false);

    const items = await query(
      `SELECT quantity, unit_price, total FROM public.sale_items WHERE sale_id = '${sale.sale_id}'`,
    );
    expect(items).toHaveLength(1);
    expect(num(items[0].quantity)).toBe(2);
    expect(num(items[0].total)).toBe(20);

    const payments = await query(
      `SELECT payment_method, amount, status FROM public.sale_payments WHERE sale_id = '${sale.sale_id}'`,
    );
    expect(payments).toHaveLength(1);
    expect(payments[0].payment_method).toBe("dinheiro");
    expect(num(payments[0].amount)).toBe(20);

    expect(await stockOf(PRODUCT_A)).toBe(48);
    const ledger = await query(
      `SELECT movement_type, quantity_delta, balance_after FROM public.stock_ledger
        WHERE product_id = '${PRODUCT_A}' AND reference_type = 'sale'`,
    );
    expect(ledger).toHaveLength(1);
    expect(num(ledger[0].quantity_delta)).toBe(-2);
    expect(num(ledger[0].balance_after)).toBe(48);

    const summary = (await one(`SELECT public.get_cash_session_summary('${sessionA}'::uuid) AS r`))
      .r as Row;
    expect(num(summary.opening_amount)).toBe(100);
    expect(num(summary.cash_sales)).toBe(20);
    expect(num(summary.expected_cash)).toBe(120);

    const outbox = await query(
      `SELECT event_type, status FROM public.integration_outbox_events
        WHERE company_id = '${COMPANY_A}' AND event_type = 'sale.created'`,
    );
    expect(outbox.length).toBeGreaterThanOrEqual(1);
  });

  it("RLS: empresa A não lê nem escreve dados da empresa B", async () => {
    await asUser(USER_A);
    await db.exec("SET ROLE authenticated;");
    try {
      const visible = await query(`SELECT name FROM public.products ORDER BY name`);
      expect(visible.map((r) => r.name)).toEqual(["Produto A"]);
      const salesB = await query(`SELECT id FROM public.sales WHERE company_id = '${COMPANY_B}'`);
      expect(salesB).toHaveLength(0);
      // Escrita direta é negada (authenticated só tem SELECT; escrita é via RPC).
      await expect(
        db.query(`UPDATE public.products SET price = 1 WHERE id = '${PRODUCT_B}'`),
      ).rejects.toThrow(/permission denied/);
      await expect(
        db.query(
          `INSERT INTO public.products (company_id, name, price) VALUES ('${COMPANY_B}', 'invasao', 1)`,
        ),
      ).rejects.toThrow(/permission denied/);
      await expect(
        db.query(`DELETE FROM public.products WHERE id = '${PRODUCT_B}'`),
      ).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec("RESET ROLE;");
    }
    // Nem pela RPC oficial: produto de outra empresa não vende no caixa de A.
    await expect(checkout(PRODUCT_B, 1, "int-rls-checkout")).rejects.toThrow(
      /não encontrado ou pertence a outra empresa/,
    );
    expect(await stockOf(PRODUCT_B)).toBe(7);
  });

  it("constraints: barcode único por empresa, tenant, precisão e FK", async () => {
    await asUser(USER_A);
    await expect(
      db.query(
        `INSERT INTO public.products (company_id, name, barcode, price)
         VALUES ('${COMPANY_A}', 'dup', '7890001', 1)`,
      ),
    ).rejects.toThrow(/uq_products_company_barcode/);
    // Mesmo barcode em outra empresa é permitido (unicidade é por tenant).
    await asUser(USER_B);
    const other = await one(
      `INSERT INTO public.products (company_id, name, barcode, price)
       VALUES ('${COMPANY_B}', 'mesmo barcode B', '7890001', 1) RETURNING id`,
    );
    expect(other.id).toBeTruthy();
    await asUser(USER_A);
    // Trigger de tenant barra inserir em outra empresa com o GUC de A.
    await expect(
      db.query(
        `INSERT INTO public.products (company_id, name, price)
         VALUES ('${COMPANY_B}', 'invasao trigger', 1)`,
      ),
    ).rejects.toThrow(/outra empresa|Licença suspended/); // Rev9: estado negado p/ outra empresa
    const sale = await one(`SELECT id FROM public.sales WHERE company_id = '${COMPANY_A}' LIMIT 1`);
    await expect(
      db.query(
        `INSERT INTO public.sale_items (sale_id, product_id, quantity, unit_price)
         VALUES ('${sale.id}', '${PRODUCT_A}', 0, 10)`,
      ),
    ).rejects.toThrow(/quantidade do item deve ser maior que zero/);
    await expect(
      db.query(
        `INSERT INTO public.sale_items (sale_id, product_id, quantity, unit_price)
         VALUES ('${sale.id}', '88888888-8888-4888-8888-888888888888', 1, 10)`,
      ),
    ).rejects.toThrow();
  });

  it("RPCs críticas: compra → recebimento → contas a pagar → indicadores", async () => {
    await grantModules(["purchases"]);
    await asUser(USER_A);
    const product = await newProduct(0);
    const po = (
      await one(
        `SELECT public.create_purchase_order_tx('Fornecedor 39',
           '[{"product_id":"${product}","quantity":10,"unit_cost":5}]'::jsonb,
           NULL, NULL, NULL, CURRENT_DATE + 30, 'compra 39.6') AS r`,
      )
    ).r as Row;
    await query(`SELECT public.approve_purchase_order_tx('${po.order_id}')`);
    const item = await one(
      `SELECT id FROM public.purchase_order_items WHERE purchase_order_id = '${po.order_id}'`,
    );
    const receipt = (
      await one(
        `SELECT public.receive_purchase_order_tx('${po.order_id}', 'int-recv-1',
           '[{"purchase_order_item_id":"${item.id}","quantity":10}]'::jsonb) AS r`,
      )
    ).r as Row;
    expect(num(receipt.total_received)).toBe(50);
    expect(await stockOf(product)).toBe(10);
    const payable = await one(
      `SELECT amount FROM public.supplier_payables WHERE purchase_order_id = '${po.order_id}'`,
    );
    expect(num(payable.amount)).toBe(50);
    const indicators = (
      await one(`SELECT public.get_commercial_indicators(CURRENT_DATE - 1, CURRENT_DATE + 1) AS r`)
    ).r as Row;
    expect(num(indicators.net_revenue)).toBeGreaterThanOrEqual(20);
    await revokeModules(["purchases"]);
  });

  it("recuperação após erro transacional: rollback e checkout inválido sem resíduo", async () => {
    await asUser(USER_A);
    await db.exec("BEGIN");
    await query(
      `INSERT INTO public.products (company_id, name, price) VALUES ('${COMPANY_A}', 'rollback-me', 1)`,
    );
    await db.exec("ROLLBACK");
    const residue = await one(
      `SELECT count(*)::int AS c FROM public.products WHERE name = 'rollback-me'`,
    );
    expect(residue.c).toBe(0);

    const before = await one(
      `SELECT count(*)::int AS c FROM public.sales WHERE company_id = '${COMPANY_A}'`,
    );
    const stockBefore = await stockOf(PRODUCT_A);
    await expect(
      one(
        `SELECT * FROM public.checkout_sale_v2(
           _items => '[{"id":"${PRODUCT_A}","qty":1,"price":10},
                       {"id":"88888888-8888-4888-8888-888888888888","qty":1,"price":10}]'::jsonb,
           _payments => '[{"method":"dinheiro","amount":20,"status":"manual_registered"}]'::jsonb,
           _idempotency_key => 'int-erro-1', _client_operation_id => 'int-erro-1',
           _cash_session_id => '${sessionA}'::uuid)`,
      ),
    ).rejects.toThrow(/não encontrado ou pertence a outra empresa/);
    const after = await one(
      `SELECT count(*)::int AS c FROM public.sales WHERE company_id = '${COMPANY_A}'`,
    );
    expect(after.c).toBe(before.c);
    expect(await stockOf(PRODUCT_A)).toBe(stockBefore);
  });
});

describe(
  "39.9 — concorrência (duplicidades repetidas; paralelo real no script PG)",
  { timeout: 120_000 },
  () => {
    it(`última unidade: segundo caixa falha (${REPS}x)`, async () => {
      await asUser(USER_A);
      for (let i = 0; i < REPS; i += 1) {
        const product = await newProduct(1);
        await checkout(product, 1, `last-a-${i}`);
        await expect(checkout(product, 1, `last-b-${i}`)).rejects.toThrow(/Estoque insuficiente/);
        expect(await stockOf(product)).toBe(0);
      }
    });

    it(`PDV x e-commerce na última unidade: só um vence (${REPS}x, ordem alternada)`, async () => {
      await grantModules(["nexacommerce"]);
      for (let i = 0; i < REPS; i += 1) {
        const product = await newProduct(1);
        if (i % 2 === 0) {
          await asUser(USER_A);
          await checkout(product, 1, `pdv-ec-${i}`);
          await asService();
          await expect(omnichannelOrder(product, `ec-${i}`, "paid")).rejects.toThrow(
            /Estoque insuficiente/,
          );
        } else {
          await asService();
          await omnichannelOrder(product, `ec-${i}`, "paid");
          await asUser(USER_A);
          await expect(checkout(product, 1, `pdv-ec-${i}`)).rejects.toThrow(/Estoque insuficiente/);
        }
        expect(await stockOf(product)).toBe(0);
      }
      await revokeModules(["nexacommerce"]);
    });

    it(`dois cancelamentos: mesma chave = replay, chave nova = erro, efeito único (${REPS}x)`, async () => {
      await asUser(USER_A);
      for (let i = 0; i < REPS; i += 1) {
        const product = await newProduct(10);
        const sale = await checkout(product, 2, `cancel-base-${i}`);
        const item = await one(
          `SELECT id FROM public.sale_items WHERE sale_id = '${sale.sale_id}'`,
        );
        const key = `44444444-4444-4444-8444-${String(i).padStart(12, "0")}`;
        const reverse = (k: string) =>
          one(
            `SELECT public.reverse_sale_tx(
             _sale_id => '${sale.sale_id}'::uuid, _kind => 'cancelamento',
             _reason => 'concorrência 39',
             _items => '[{"sale_item_id":"${item.id}","quantity":2,"condition":"revendavel"}]'::jsonb,
             _refund_method => 'dinheiro', _cash_session_id => '${sessionA}'::uuid,
             _idempotency_key => '${k}'::uuid) AS r`,
          );
        const first = (await reverse(key)).r as Row;
        expect(num(first.refunded_amount)).toBe(20);
        const replay = (await reverse(key)).r as Row;
        expect(num(replay.refunded_amount)).toBe(20);
        await expect(
          reverse(`44444444-4444-4444-8444-${String(1000 + i).padStart(12, "0")}`),
        ).rejects.toThrow(/já foi totalmente cancelada/);
        expect(await stockOf(product)).toBe(10);
      }
    });

    it("regressão 39.9: re-check de idempotência fica antes do status na função", async () => {
      const def = (
        await one(
          `SELECT pg_get_functiondef(p.oid) AS def FROM pg_proc p
          JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname = 'public' AND p.proname = 'reverse_sale_tx'`,
        )
      ).def as string;
      const recheck = def.indexOf("Fase 39.9: re-check de idempotência");
      const status = def.indexOf("IF _sale.status IN ('cancelled', 'cancelada')");
      expect(recheck).toBeGreaterThan(-1);
      expect(status).toBeGreaterThan(recheck);
    });

    it(`dois webhooks do mesmo pagamento: baixa única (${REPS}x)`, async () => {
      await grantModules(["nexacommerce"]);
      for (let i = 0; i < REPS; i += 1) {
        const product = await newProduct(5);
        await asService();
        const order = await omnichannelOrder(product, `wh-ord-${i}`, "pending");
        const confirm = (key: string) =>
          one(
            `SELECT public.confirm_omnichannel_payment_tx('${COMPANY_A}'::uuid,
             '${order.order_id}'::uuid,
             '{"provider":"psp-39","reference":"pix-39","amount":10}'::jsonb,
             'webhook', '${key}', 'hash-${key}') AS r`,
          );
        await confirm(`wh-a-${i}`);
        await confirm(`wh-b-${i}`);
        await confirm(`wh-a-${i}`);
        expect(await stockOf(product)).toBe(4);
        const paid = await one(
          `SELECT paid_amount FROM public.omnichannel_orders WHERE id = '${order.order_id}'`,
        );
        expect(num(paid.paid_amount)).toBe(10);
      }
      await revokeModules(["nexacommerce"]);
    });

    it(`dois workers outbox: claims disjuntos (${REPS}x)`, async () => {
      // Criar endpoint exige nexa_connect autorizado + plano com
      // integrações (pré-piloto 4.2); concessão temporária da Nexa.
      await grantModules(["nexa_connect"]);
      await asUser(USER_A);
      await query(
        `SELECT public.create_webhook_endpoint('hook-39', 'https://example.com/hook39', ARRAY['sale.created'])`,
      );
      // Migration 71: outbox só entrega com nexa_connect vigente —
      // concessão mantida durante os claims e revogada ao final.
      for (let i = 0; i < REPS; i += 1) {
        const product = await newProduct(10);
        await checkout(product, 1, `outbox-sale-${i}`);
        await asService();
        const claimA = await query(
          `SELECT delivery_id FROM public.claim_outbox_deliveries('worker-1', 25, 120, '${COMPANY_A}'::uuid)`,
        );
        const claimB = await query(
          `SELECT delivery_id FROM public.claim_outbox_deliveries('worker-2', 25, 120, '${COMPANY_A}'::uuid)`,
        );
        const idsA = claimA.map((r) => r.delivery_id as string);
        const idsB = claimB.map((r) => r.delivery_id as string);
        expect(idsA.filter((id) => idsB.includes(id))).toHaveLength(0);
        expect(idsA.length + idsB.length).toBeGreaterThanOrEqual(1);
        for (const [worker, ids] of [
          ["worker-1", idsA],
          ["worker-2", idsB],
        ] as const) {
          for (const id of ids) {
            await query(
              `SELECT public.complete_outbox_delivery('${id}'::uuid, '${worker}', true, 200)`,
            );
          }
        }
        await asUser(USER_A);
      }
    });

    it(`dois recebimentos da mesma compra: replay/erro, estoque uma vez (${REPS}x)`, async () => {
      await grantModules(["purchases"]);
      await asUser(USER_A);
      for (let i = 0; i < REPS; i += 1) {
        const product = await newProduct(0);
        const po = (
          await one(
            `SELECT public.create_purchase_order_tx('Fornecedor 39',
             '[{"product_id":"${product}","quantity":10,"unit_cost":5}]'::jsonb,
             NULL, NULL, NULL, CURRENT_DATE + 30, 'compra 39.9') AS r`,
          )
        ).r as Row;
        await query(`SELECT public.approve_purchase_order_tx('${po.order_id}')`);
        const item = await one(
          `SELECT id FROM public.purchase_order_items WHERE purchase_order_id = '${po.order_id}'`,
        );
        const receive = (key: string) =>
          one(
            `SELECT public.receive_purchase_order_tx('${po.order_id}', '${key}',
             '[{"purchase_order_item_id":"${item.id}","quantity":10}]'::jsonb) AS r`,
          );
        const first = (await receive(`recv-${i}`)).r as Row;
        const replay = (await receive(`recv-${i}`)).r as Row;
        expect(replay.receipt_id).toBe(first.receipt_id);
        await expect(receive(`recv-outra-${i}`)).rejects.toThrow(/já foi recebido integralmente/);
        expect(await stockOf(product)).toBe(10);
      }
      await revokeModules(["purchases"]);
    });

    it(`sync offline repetido: mesma operação 4x = uma venda (${REPS}x)`, async () => {
      await asUser(USER_A);
      for (let i = 0; i < REPS; i += 1) {
        const product = await newProduct(10);
        const results: Row[] = [];
        for (let attempt = 0; attempt < 4; attempt += 1) {
          results.push(await checkout(product, 3, `offline-sync-${i}`));
        }
        expect(new Set(results.map((r) => r.sale_id)).size).toBe(1);
        expect(results[0].idempotent_replay).toBe(false);
        expect(results.slice(1).every((r) => r.idempotent_replay === true)).toBe(true);
        expect(await stockOf(product)).toBe(7);
      }
      await revokeModules(["nexa_connect"]);
    });
  },
);

describe("39.10 — falhas simuladas (testável neste ambiente)", { timeout: 120_000 }, () => {
  it("resposta perdida após commit: retry idempotente não duplica", async () => {
    await asUser(USER_A);
    const product = await newProduct(10);
    const committed = await checkout(product, 2, "falha-resposta-perdida");
    // Cliente não viu a resposta e repete a MESMA operação.
    const retry = await checkout(product, 2, "falha-resposta-perdida");
    expect(retry.sale_id).toBe(committed.sale_id);
    expect(retry.idempotent_replay).toBe(true);
    expect(await stockOf(product)).toBe(8);
    const sales = await one(
      `SELECT count(*)::int AS c FROM public.sales
        WHERE company_id = '${COMPANY_A}' AND id = '${committed.sale_id}'`,
    );
    expect(sales.c).toBe(1);
  });

  it("webhook rejeitado: backoff controlado e retry posterior entrega", async () => {
    // Migration 71: entrega exige nexa_connect vigente (Enterprise).
    await grantModules(["nexa_connect"]);
    await asUser(USER_A);
    const product = await newProduct(10);
    await checkout(product, 1, "falha-webhook-1");
    await asService();
    const claimed = await query(
      `SELECT delivery_id, attempt_number FROM public.claim_outbox_deliveries(
         'worker-falha', 25, 120, '${COMPANY_A}'::uuid)`,
    );
    expect(claimed.length).toBeGreaterThanOrEqual(1);
    const deliveryId = claimed[0].delivery_id as string;
    const failed = (
      await one(
        `SELECT public.complete_outbox_delivery('${deliveryId}'::uuid, 'worker-falha',
           false, 500, 'HTTP_500', 'erro simulado') AS r`,
      )
    ).r as Row;
    expect(failed.delivery_status).toBe("failed");
    expect(num(failed.attempts)).toBeGreaterThanOrEqual(1);
    const delivery = await one(
      `SELECT status, next_retry_at > now() AS backoff_future
         FROM public.integration_outbox_deliveries WHERE id = '${deliveryId}'`,
    );
    expect(delivery.status).toBe("failed");
    expect(delivery.backoff_future).toBe(true);
    // Antes do backoff vencer, ninguém reivindica a mesma entrega.
    const early = await query(
      `SELECT delivery_id FROM public.claim_outbox_deliveries(
         'worker-falha', 25, 120, '${COMPANY_A}'::uuid)`,
    );
    expect(early.map((r) => r.delivery_id)).not.toContain(deliveryId);
    // Vencido o backoff (simulado), o retry reivindica e entrega.
    await query(
      `UPDATE public.integration_outbox_deliveries
          SET next_retry_at = now() - interval '1 second' WHERE id = '${deliveryId}'`,
    );
    const retried = await query(
      `SELECT delivery_id, attempt_number FROM public.claim_outbox_deliveries(
         'worker-falha', 25, 120, '${COMPANY_A}'::uuid)`,
    );
    const mine = retried.find((r) => r.delivery_id === deliveryId);
    expect(mine).toBeTruthy();
    expect(num(mine?.attempt_number)).toBeGreaterThanOrEqual(2);
    const done = (
      await one(
        `SELECT public.complete_outbox_delivery('${deliveryId}'::uuid, 'worker-falha',
           true, 200) AS r`,
      )
    ).r as Row;
    expect(done.delivery_status).toBe("delivered");
    await revokeModules(["nexa_connect"]);
    await asUser(USER_A);
  });

  it("fila offline preservada após reinício: reabre, sincroniza uma vez", async () => {
    await asUser(USER_A);
    const product = await newProduct(10);
    const queue: OfflineQueueItemLike[] = [
      {
        client_operation_id: "falha-fila-offline-1",
        status: "pending",
        attempts: 1,
        payload: { total: 20, items: [{ product_id: product, quantity: 2 }] },
      },
      {
        client_operation_id: "falha-fila-offline-2",
        status: "syncing",
        attempts: 1,
        sync_lease: null,
        payload: { total: 10, items: [{ product_id: product, quantity: 1 }] },
      },
    ];
    // "Reinício": a fila persistida (IndexedDB no cliente) é serializada e
    // relida num processo novo; nada se perde e o item preso em syncing
    // sem lease volta a ser elegível.
    const reopened = JSON.parse(JSON.stringify(queue)) as OfflineQueueItemLike[];
    const summary = summarizeOfflineQueue(reopened);
    expect(summary.unsyncedCount).toBe(2);
    expect(summary.pending).toBe(1);
    expect(summary.syncing).toBe(1);
    const now = Date.now();
    expect(reopened.every((item) => isEligibleForOfflineSync(item, now))).toBe(true);
    // Sincroniza as duas operações; repetir o sync não duplica.
    for (const item of reopened) {
      const qty = item.payload?.items?.[0]?.quantity ?? 1;
      await checkout(product, qty, item.client_operation_id);
      const again = await checkout(product, qty, item.client_operation_id);
      expect(again.idempotent_replay).toBe(true);
    }
    expect(await stockOf(product)).toBe(7);
  });

  it("licença expirada: bloqueia escrita, preserva dados e leitura", async () => {
    await asUser(USER_A);
    await query(
      `INSERT INTO public.saas_plans (code, name) VALUES ('essencial', 'Essencial')
       ON CONFLICT (code) DO NOTHING`,
    );
    await query(
      `INSERT INTO public.saas_subscriptions (company_id, plan_code, status, expires_at)
       VALUES ('${COMPANY_A}', 'essencial', 'active', now() - interval '30 days')`,
    );
    try {
      const state = (await one(`SELECT public.get_company_license_state('${COMPANY_A}') AS r`))
        .r as Row;
      expect(state.effective_status).toBe("expired");
      expect(state.can_write_operations).toBe(false);
      expect(state.can_read_and_export).toBe(true);
      expect(state.can_sync_offline_pending).toBe(true);
      const salesBefore = await one(
        `SELECT count(*)::int AS c FROM public.sales WHERE company_id = '${COMPANY_A}'`,
      );
      await expect(checkout(PRODUCT_A, 1, "falha-licenca-1")).rejects.toThrow(
        /Licença expired: novas operações estão bloqueadas|pré-piloto 4\.2/,
      );
      const salesAfter = await one(
        `SELECT count(*)::int AS c FROM public.sales WHERE company_id = '${COMPANY_A}'`,
      );
      expect(salesAfter.c).toBe(salesBefore.c);
      expect(num(salesAfter.c)).toBeGreaterThan(0);
    } finally {
      await query(`DELETE FROM public.saas_subscriptions WHERE company_id = '${COMPANY_A}'`);
    }
  });

  it("banco fora: erro é lançado e tratável, sem sucesso silencioso", async () => {
    const isolated = new PGlite({ extensions: { pgcrypto, pg_trgm } });
    await isolated.query("SELECT 1");
    await isolated.close();
    let treated: string | null = null;
    try {
      await isolated.query("SELECT 1");
    } catch (error) {
      treated = error instanceof Error ? error.message : String(error);
    }
    expect(treated).toBeTruthy();
  });
});

describe("Pré-piloto §4.2 (U2) — feature gates nas operações (SQL)", () => {
  const feature = async (f: string, read = false) =>
    (
      await one(
        `SELECT public.${read ? "company_feature_read_enabled" : "company_feature_enabled"}('${COMPANY_A}', '${f}') AS v`,
      )
    ).v as boolean;

  it("módulo parcial sem autorização individual: INSERT de operação nova bloqueado no banco", async () => {
    await asUser(USER_A);
    expect(await feature("nexa_connect")).toBe(false);
    await expect(
      db.query(
        `INSERT INTO public.api_keys (company_id, name, key_prefix, key_hash)
         VALUES ('${COMPANY_A}', 'chave sem modulo', 'nxp_test', 'hash')`,
      ),
    ).rejects.toThrow(/pré-piloto 4\.2/);
    await expect(
      db.query(
        `INSERT INTO public.segment_orders (company_id, reference_label, items_summary)
         VALUES ('${COMPANY_A}', 'Mesa 1', 'item')`,
      ),
    ).rejects.toThrow(/pré-piloto 4\.2/);
    // Fiscal: negado para todos, inclusive service_role.
    await asService();
    await expect(
      db.query(
        `INSERT INTO public.fiscal_documents (company_id, doc_model, doc_number)
         VALUES ('${COMPANY_A}', '65', 1)`,
      ),
    ).rejects.toThrow(/fiscal bloqueado para todos/);
    await asUser(USER_A);
  });

  it("licença suspensa: escrita nova bloqueada, leitura preservada e reconciliação só pelo checkout (Rev4 §5.1)", async () => {
    await asUser(USER_A);
    await query(
      `INSERT INTO public.saas_plans (code, name) VALUES ('essencial', 'Essencial')
       ON CONFLICT (code) DO NOTHING`,
    );
    await query(
      `INSERT INTO public.saas_subscriptions (company_id, plan_code, status)
       VALUES ('${COMPANY_A}', 'essencial', 'suspended')`,
    );
    try {
      expect(await feature("pdv")).toBe(false);
      expect(await feature("pdv", true)).toBe(true);
      expect(await feature("nexa_fiscal", true)).toBe(false);
      await expect(
        db.query(
          `INSERT INTO public.sales (company_id, user_id, total, payment_method)
           VALUES ('${COMPANY_A}', '${USER_A}', 10, 'dinheiro')`,
        ),
        // Trigger de licença existente pode barrar antes, com a mesma decisão.
      ).rejects.toThrow(/pré-piloto 4\.2|Licença suspended/);
      await expect(
        db.query(
          `INSERT INTO public.customers (company_id, full_name)
           VALUES ('${COMPANY_A}', 'Cliente suspenso')`,
        ),
      ).rejects.toThrow(/pré-piloto 4\.2|Licença suspended/);
      // Consulta de registros anteriores continua.
      const rows = await query(
        `SELECT count(*)::int AS c FROM public.sales WHERE company_id = '${COMPANY_A}'`,
      );
      expect(num(rows[0].c)).toBeGreaterThan(0);
      // Venda já realizada offline e sincronizada depois: reconciliação.
      // Revisão 2 §5.2: exige autorização offline registrada válida
      // (terminal provisionado + jti da mesma empresa/terminal/usuário).
      await asService();
      await query(
        `INSERT INTO public.offline_terminals (company_id, terminal_id, status)
         VALUES ('${COMPANY_A}', 'TERM-39', 'active')
         ON CONFLICT (company_id, terminal_id) DO UPDATE SET status = 'active'`,
      );
      const auth39 = await one(
        `INSERT INTO public.offline_authorizations
           (company_id, user_id, terminal_id, expires_at, signature)
         VALUES ('${COMPANY_A}', '${USER_A}', 'TERM-39', now() + interval '12 hours', 'sig-39')
         RETURNING jti`,
      );
      await asUser(USER_A);
      // Revisão 4 §5.1: INSERT direto não reconcilia mais, nem com
      // autorização offline válida — escrita direta em vendas foi
      // fechada (políticas + privilégios + exceção por
      // client_operation_id removida). A reconciliação legítima com
      // licença suspensa acontece pelo checkout real
      // (checkout_sale_v2), provada em audit-rev3-security e
      // audit-rev4-authenticated-role.
      expect(auth39.jti).toBeTruthy();
      await expect(
        db.query(
          `INSERT INTO public.sales (company_id, user_id, number, total, payment_method,
             synced_from_offline, client_operation_id, offline_terminal_id,
             offline_auth_jti, offline_created_at)
           VALUES ('${COMPANY_A}', '${USER_A}', 999001, 10, 'dinheiro', true,
             '99999999-9999-4999-8999-999999999901', 'TERM-39', '${auth39.jti}', now())
           RETURNING id`,
        ),
      ).rejects.toThrow(/Licença/);
      // Sem delete: apagar registro anterior com licença suspensa é
      // bloqueado pelo guard de licença (preservação de dados).
    } finally {
      await query(`DELETE FROM public.saas_subscriptions WHERE company_id = '${COMPANY_A}'`);
    }
    expect(await feature("pdv")).toBe(true);
  });

  it("autorização individual concedida pela Nexa libera o módulo (e só ele)", async () => {
    await asService();
    await query(
      `UPDATE public.companies
          SET enabled_modules = enabled_modules || '["nexa_connect"]'::jsonb
        WHERE id = '${COMPANY_A}'`,
    );
    try {
      await asUser(USER_A);
      // Plano essencial não inclui integrações: plano continua barrando.
      expect(await feature("nexa_connect")).toBe(false);
      await expect(
        db.query(
          `INSERT INTO public.api_keys (company_id, name, key_prefix, key_hash)
           VALUES ('${COMPANY_A}', 'chave sem plano', 'nxp_test2', 'hash')`,
        ),
      ).rejects.toThrow(/pré-piloto 4\.2/);
    } finally {
      await asService();
      await query(
        `UPDATE public.companies SET enabled_modules = enabled_modules - 'nexa_connect'
          WHERE id = '${COMPANY_A}'`,
      );
      await asUser(USER_A);
    }
  });
});

describe("Auditoria v1.20.0 §4.1/4.2/4.3 — flags unificadas e purge protegido (SQL)", () => {
  const feature = async (company: string, f: string) =>
    (await one(`SELECT public.company_feature_enabled('${company}', '${f}') AS v`)).v as boolean;

  it("pré-piloto §4.1: proprietário comum não vira piloto, não se autoriza offline nem altera licenciamento; edição comum funciona", async () => {
    await asUser(USER_A); // admin/proprietário da própria empresa, sem superadmin
    await expect(
      db.query(`UPDATE public.companies SET release_channel='pilot' WHERE id='${COMPANY_A}'`),
    ).rejects.toThrow(/administração Nexa/);
    await expect(
      db.query(`UPDATE public.companies SET offline_authorized=true WHERE id='${COMPANY_A}'`),
    ).rejects.toThrow(/administração Nexa/);
    await expect(
      db.query(`UPDATE public.companies SET offline_max_sales=99999 WHERE id='${COMPANY_A}'`),
    ).rejects.toThrow(/administração Nexa/);
    await expect(
      db.query(
        `UPDATE public.companies SET enabled_modules = enabled_modules || '["nexacommerce"]'::jsonb WHERE id='${COMPANY_A}'`,
      ),
    ).rejects.toThrow(/autorização individual/);
    await expect(
      db.query(
        `UPDATE public.companies SET enabled_modules = enabled_modules || '["offline","integracao_experimental"]'::jsonb WHERE id='${COMPANY_A}'`,
      ),
    ).rejects.toThrow(/autorização individual/);
    // Nada mudou.
    const row = await one(
      `SELECT release_channel, offline_authorized FROM public.companies WHERE id='${COMPANY_A}'`,
    );
    expect(row.release_channel).toBe("stable");
    expect(row.offline_authorized).toBe(false);
    // Edição comum autorizada continua: nome, endereço, logo e onboarding
    // (segmento + módulos-núcleo do segmento).
    await db.query(
      `UPDATE public.companies SET name='Empresa A 39', address='Rua Teste, 1',
         logo_url='https://example.com/logo.png', business_segment='general_retail',
         enabled_modules='["pdv","products","sales","cash","settings","team"]'::jsonb
       WHERE id='${COMPANY_A}'`,
    );
    // Licenciamento comercial: trial/desconto também são da Nexa.
    await asService();
    await query(
      `INSERT INTO public.saas_subscriptions (company_id, plan_code, status)
       VALUES ('${COMPANY_A}', 'essencial', 'trialing')`,
    );
    try {
      await asUser(USER_A);
      await expect(
        db.query(
          `UPDATE public.saas_subscriptions SET trial_ends_at=now()+interval '365 days' WHERE company_id='${COMPANY_A}'`,
        ),
      ).rejects.toThrow(/licenciamento/);
      await expect(
        db.query(
          `UPDATE public.saas_subscriptions SET discount_percent=100 WHERE company_id='${COMPANY_A}'`,
        ),
      ).rejects.toThrow(/licenciamento/);
    } finally {
      await asService();
      await query(`DELETE FROM public.saas_subscriptions WHERE company_id='${COMPANY_A}'`);
    }
  });

  it("pré-piloto §4.1: admin Nexa (superadmin) consegue conceder piloto/offline/módulo", async () => {
    const ADMIN = "99999999-9999-4999-8999-999999999999";
    await asService();
    await db.exec(`
      INSERT INTO auth.users (id, email) VALUES ('${ADMIN}', 'admin@nexa.local')
      ON CONFLICT (id) DO NOTHING;
      INSERT INTO public.user_profiles (id, company_id, role, status, full_name, is_superadmin)
      VALUES ('${ADMIN}', '${COMPANY_A}', 'admin', 'ativo', 'Admin Nexa', false)
      ON CONFLICT (id) DO NOTHING;
      -- Revisão 3 §6.1: superadmin só via platform_staff.
      INSERT INTO public.platform_staff (user_id, platform_role, active)
      VALUES ('${ADMIN}', 'nexa_admin', true)
      ON CONFLICT (user_id) DO UPDATE SET platform_role='nexa_admin', active=true;`);
    await asUser(ADMIN);
    await db.query(
      `UPDATE public.companies SET release_channel='pilot', offline_authorized=true,
         enabled_modules = enabled_modules || '["nexacommerce"]'::jsonb
       WHERE id='${COMPANY_A}'`,
    );
    const granted = await one(
      `SELECT release_channel, offline_authorized FROM public.companies WHERE id='${COMPANY_A}'`,
    );
    expect(granted.release_channel).toBe("pilot");
    expect(granted.offline_authorized).toBe(true);
    expect(await feature(COMPANY_A, "nexacommerce")).toBe(true);
    // Revoga para não contaminar os próximos testes.
    await db.query(
      `UPDATE public.companies SET release_channel='stable', offline_authorized=false,
         enabled_modules = enabled_modules - 'nexacommerce'
       WHERE id='${COMPANY_A}'`,
    );
    await asService();
    // Perfil admin permanece no fixture descartável (delete esbarra no
    // guard histórico de user_profiles); sem sessão dele, não afeta os
    // próximos testes.
  });

  it("política SQL espelha o front: núcleo, fiscal, desconhecido, desktop", async () => {
    await asService();
    expect(await feature(COMPANY_A, "pdv")).toBe(true);
    expect(await feature(COMPANY_A, "cash")).toBe(true); // alias legado
    expect(await feature(COMPANY_A, "fiscal")).toBe(false);
    expect(await feature(COMPANY_A, "nexa_fiscal")).toBe(false);
    expect(await feature(COMPANY_A, "modulo_inventado")).toBe(false);
    expect(await feature(COMPANY_A, "nexa_desktop")).toBe(false);
    // Plano essencial não inclui integrações: nexa_connect negado mesmo com flag.
    await db.exec(
      `UPDATE public.companies SET release_channel='pilot',
         enabled_modules = enabled_modules || '["nexa_connect","offline","integracao_experimental"]'::jsonb
       WHERE id='${COMPANY_A}'`,
    );
    expect(await feature(COMPANY_A, "nexa_connect")).toBe(false);
    expect(await feature(COMPANY_A, "integracao_experimental")).toBe(true);
    // Pré-piloto §4.2: ser pilot NÃO libera parcial sem autorização
    // individual registrada; com a flag individual, libera (até em stable).
    expect(await feature(COMPANY_A, "nexacommerce")).toBe(false);
    expect(await feature(COMPANY_A, "nexa_payments")).toBe(false);
    expect(await feature(COMPANY_A, "operacoes")).toBe(false);
    expect(await feature(COMPANY_A, "nexa_admin")).toBe(false);
    await db.exec(
      `UPDATE public.companies SET enabled_modules = enabled_modules || '["nexacommerce","nexa_fiscal"]'::jsonb WHERE id='${COMPANY_A}'`,
    );
    // Concessão preservada fora do Enterprise não ativa (auditoria planos).
    expect(await feature(COMPANY_A, "nexacommerce")).toBe(false);
    expect(await feature(COMPANY_A, "fiscal")).toBe(false); // fiscal: ninguém
    await db.exec(
      `UPDATE public.companies SET enabled_modules = enabled_modules - 'nexacommerce' - 'nexa_fiscal' WHERE id='${COMPANY_A}'`,
    );
    // Offline piloto + flag, mas sem autorização explícita: negado.
    expect(await feature(COMPANY_A, "offline")).toBe(false);
    await db.exec(`UPDATE public.companies SET offline_authorized=true WHERE id='${COMPANY_A}'`);
    // Autorizado, mas Essencial: offline é item do Enterprise.
    expect(await feature(COMPANY_A, "offline")).toBe(false);
    await db.exec(
      `INSERT INTO public.saas_subscriptions (company_id, plan_code, status)
       VALUES ('${COMPANY_A}', 'enterprise', 'active')`,
    );
    expect(await feature(COMPANY_A, "offline")).toBe(true);
    expect(await feature(COMPANY_A, "nexacommerce")).toBe(true);
    await db.exec(`DELETE FROM public.saas_subscriptions WHERE company_id='${COMPANY_A}'`);
    await db.exec(`SELECT public.sync_company_plan_modules('${COMPANY_A}', 'essencial', NULL)`);
    await db.exec(
      `UPDATE public.companies SET enabled_modules = enabled_modules - 'nexacommerce' - 'segment_ops'
        WHERE id='${COMPANY_A}'`,
    );
    // Stable nunca, mesmo autorizado.
    await db.exec(`UPDATE public.companies SET release_channel='stable' WHERE id='${COMPANY_A}'`);
    expect(await feature(COMPANY_A, "offline")).toBe(false);
    expect(await feature(COMPANY_A, "integracao_experimental")).toBe(false);
  });

  it("purge preview conta sem apagar (incl. dependentes sem company_id); guarded exige backup/retenção/total conferido", async () => {
    await asService();
    // Dependentes sem company_id próprio da empresa B: venda + itens +
    // movimentação de estoque (resolvem a empresa pelo pai).
    const saleB = await one(
      `INSERT INTO public.sales (company_id, user_id, subtotal, total, payment_method)
       VALUES ('${COMPANY_B}', '${USER_B}', 20, 20, 'dinheiro') RETURNING id`,
    );
    await query(
      `INSERT INTO public.sale_items (sale_id, product_id, quantity, unit_price, total)
       VALUES ('${saleB.id}', '${PRODUCT_B}', 1, 20, 20)`,
    );
    await query(
      `INSERT INTO public.stock_movements (product_id, kind, quantity, reason, sale_id)
       VALUES ('${PRODUCT_B}', 'sale', -1, 'teste pré-piloto', '${saleB.id}')`,
    );
    const preview = (await one(`SELECT public.purge_company_preview('${COMPANY_B}') AS v`))
      .v as Row;
    const counts = preview.counts as Row;
    expect(Number(counts.sale_items)).toBeGreaterThanOrEqual(1);
    expect(Number(counts.stock_movements)).toBeGreaterThanOrEqual(1);
    const total = Number(preview.total_rows);
    expect(total).toBeGreaterThan(Number(preview.total_rows_with_company_id));
    // Nada foi apagado pelo preview.
    expect(
      num((await one(`SELECT count(*) AS n FROM public.companies WHERE id='${COMPANY_B}'`)).n),
    ).toBe(1);
    await expect(
      db.query(`SELECT public.purge_company_guarded('${COMPANY_B}', 'teste', '', true, ${total})`),
    ).rejects.toThrow(/backup/);
    await expect(
      db.query(
        `SELECT public.purge_company_guarded('${COMPANY_B}', 'teste', 'bkp-1', false, ${total})`,
      ),
    ).rejects.toThrow(/reten/);
    await expect(
      db.query(
        `SELECT public.purge_company_guarded('${COMPANY_B}', 'teste', 'bkp-1', true, ${total + 1})`,
      ),
    ).rejects.toThrow(/difere/);
    // Empresa B intacta após tentativas recusadas; empresa A também.
    expect(
      num(
        (await one(`SELECT count(*) AS n FROM public.products WHERE company_id='${COMPANY_B}'`)).n,
      ),
    ).toBeGreaterThan(0);
  });

  it("pré-piloto §4.3: chamada direta ao purge_company_tx é recusada; expurgo autorizado pelo guarded isola totalmente as empresas", async () => {
    const salesABefore = num(
      (await one(`SELECT count(*) AS n FROM public.sales WHERE company_id='${COMPANY_A}'`)).n,
    );
    expect(salesABefore).toBeGreaterThan(0);
    await asService();
    const preview = (await one(`SELECT public.purge_company_preview('${COMPANY_B}') AS v`))
      .v as Row;
    const total = Number(preview.total_rows);
    // Serviço comum (service_role) NÃO executa o mecanismo interno direto:
    // EXECUTE revogado. Idem authenticated.
    await db.exec("SET ROLE service_role;");
    try {
      await expect(
        db.query(`SELECT public.purge_company_tx('${COMPANY_B}'::uuid, 'direto')`),
      ).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec("RESET ROLE;");
    }
    await asUser(USER_A);
    await db.exec("SET ROLE authenticated;");
    try {
      await expect(
        db.query(`SELECT public.purge_company_tx('${COMPANY_B}'::uuid, 'direto')`),
      ).rejects.toThrow(/permission denied/);
      await expect(
        db.query(`SELECT public.purge_company_guarded('${COMPANY_B}', 'x', 'bkp', true, ${total})`),
      ).rejects.toThrow(/permission denied|manutenção privilegiada/);
    } finally {
      await db.exec("RESET ROLE;");
    }
    // Caminho protegido como service_role: guarded (SECURITY DEFINER) chama
    // o mecanismo interno mesmo sem EXECUTE direto — e só apaga a empresa B.
    await asService();
    await db.exec("SET ROLE service_role;");
    let result: Row;
    try {
      result = (
        await one(
          `SELECT public.purge_company_guarded('${COMPANY_B}', 'expurgo autorizado teste pré-piloto', 'bkp-teste-1', true, ${total}) AS v`,
        )
      ).v as Row;
    } finally {
      await db.exec("RESET ROLE;");
    }
    expect(result.ok).toBe(true);
    expect(Number(result.total_rows)).toBe(total);
    const after = await one(`
      SELECT
        (SELECT count(*) FROM public.companies WHERE id='${COMPANY_B}') AS b_company,
        (SELECT count(*) FROM public.products WHERE company_id='${COMPANY_B}') AS b_products,
        (SELECT count(*) FROM public.sales WHERE company_id='${COMPANY_B}') AS b_sales,
        (SELECT count(*) FROM public.sale_items i JOIN public.sales s ON s.id=i.sale_id
          WHERE s.company_id='${COMPANY_B}') AS b_items,
        (SELECT count(*) FROM public.user_profiles WHERE company_id='${COMPANY_B}') AS b_profiles,
        (SELECT count(*) FROM public.companies WHERE id='${COMPANY_A}') AS a_company,
        (SELECT count(*) FROM public.sales WHERE company_id='${COMPANY_A}') AS a_sales,
        (SELECT count(*) FROM public.products WHERE company_id='${COMPANY_A}') AS a_products,
        (SELECT count(*) FROM public.superadmin_audit_logs
          WHERE action='company_purge' AND metadata->>'company_id'='${COMPANY_B}') AS audit_record`);
    expect(num(after.b_company)).toBe(0);
    expect(num(after.b_products)).toBe(0);
    expect(num(after.b_sales)).toBe(0);
    expect(num(after.b_items)).toBe(0);
    expect(num(after.b_profiles)).toBe(0);
    expect(num(after.a_company)).toBe(1);
    expect(num(after.a_sales)).toBe(salesABefore);
    expect(num(after.a_products)).toBeGreaterThan(0);
    expect(num(after.audit_record)).toBe(1);
  });
});

describe("Superadmin total (15/12/2026) — banco, os dois lados (SQL)", () => {
  // Empresa no pior cenário: stable, nenhuma flag individual, plano
  // essencial com licença SUSPENSA. Proprietário comum: tudo bloqueado.
  // Superadmin Nexa legítimo: tudo liberado, menos documento fiscal real.
  const COMPANY_C = "c1111111-1111-4111-8111-111111111111";
  const OWNER_C = "c2222222-2222-4222-8222-222222222222";
  const SUPER_C = "c3333333-3333-4333-8333-333333333333";
  const PLATFORM_C = "c4444444-4444-4444-8444-444444444444";
  const SUPPORT_C = "c5555555-5555-4555-8555-555555555555";
  const ALL_FEATURES = [
    "pdv",
    "estoque",
    "caixa",
    "compras",
    "financeiro",
    "relatorios",
    "crm",
    "operacoes",
    "nexa_connect",
    "nexacommerce",
    "nexa_payments",
    "nexa_admin",
    "integracao_experimental",
    "offline",
    "nexa_fiscal",
    "nexa_desktop",
  ];
  const feature = async (f: string, read = false) =>
    (
      await one(
        `SELECT public.${read ? "company_feature_read_enabled" : "company_feature_enabled"}('${COMPANY_C}', '${f}') AS v`,
      )
    ).v as boolean;

  beforeAll(async () => {
    await asService();
    await db.exec(`
      -- Fixture: trigger de lifecycle revoga sessões ao suspender perfil;
      -- no Supabase real essas tabelas/colunas auth existem, no PGlite
      -- são stubs vazios.
      CREATE TABLE IF NOT EXISTS auth.sessions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid);
      CREATE TABLE IF NOT EXISTS auth.refresh_tokens (
        user_id text, revoked boolean DEFAULT false, updated_at timestamptz);
      ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS banned_until timestamptz;
      ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS updated_at timestamptz;
      INSERT INTO auth.users (id, email) VALUES
        ('${OWNER_C}', 'dono-c@nexa.local'),
        ('${SUPER_C}', 'super-c@nexa.local'),
        ('${PLATFORM_C}', 'platform-c@nexa.local'),
        ('${SUPPORT_C}', 'suporte-c@nexa.local')
      ON CONFLICT (id) DO NOTHING;
      INSERT INTO public.companies (id, name, timezone, release_channel, enabled_modules, offline_authorized)
      VALUES ('${COMPANY_C}', 'Empresa C Superadmin', 'America/Sao_Paulo', 'stable', '[]'::jsonb, false);
      INSERT INTO public.saas_plans (code, name) VALUES ('essencial', 'Essencial')
      ON CONFLICT (code) DO NOTHING;
      INSERT INTO public.saas_subscriptions (company_id, plan_code, status)
      VALUES ('${COMPANY_C}', 'essencial', 'suspended');
      INSERT INTO public.user_profiles (id, company_id, role, status, full_name, is_superadmin) VALUES
        ('${OWNER_C}', '${COMPANY_C}', 'proprietario', 'ativo', 'Dono C', false),
        ('${SUPER_C}', '${COMPANY_C}', 'operador', 'ativo', 'Super C', false),
        ('${PLATFORM_C}', '${COMPANY_C}', 'operador', 'ativo', 'Platform C', false),
        ('${SUPPORT_C}', '${COMPANY_C}', 'operador', 'ativo', 'Suporte C', false);
      INSERT INTO public.platform_staff (user_id, platform_role, active) VALUES
        ('${SUPER_C}', 'nexa_admin', true),
        ('${PLATFORM_C}', 'nexa_admin', true),
        ('${SUPPORT_C}', 'nexa_support', true)
      ON CONFLICT (user_id) DO NOTHING;
    `);
  });

  it("proprietário comum: nenhum módulo, nenhuma escrita, campos comerciais protegidos", async () => {
    await asUser(OWNER_C);
    expect((await one(`SELECT public.is_nexa_superadmin_actor() AS v`)).v).toBe(false);
    for (const f of ALL_FEATURES) {
      expect(await feature(f), f).toBe(false);
    }
    // Leitura preservada do núcleo que o plano tinha; fiscal nem leitura.
    expect(await feature("pdv", true)).toBe(true);
    expect(await feature("nexa_fiscal", true)).toBe(false);
    await expect(
      db.query(
        `INSERT INTO public.customers (company_id, full_name) VALUES ('${COMPANY_C}', 'Cliente dono')`,
      ),
    ).rejects.toThrow(/pré-piloto 4\.2|Licença suspended/);
    await expect(
      db.query(
        `INSERT INTO public.api_keys (company_id, name, key_prefix, key_hash)
         VALUES ('${COMPANY_C}', 'chave dono', 'nxp_dono', 'hash')`,
      ),
    ).rejects.toThrow(/pré-piloto 4\.2/);
    await expect(
      db.query(
        `INSERT INTO public.segment_orders (company_id, reference_label, items_summary)
         VALUES ('${COMPANY_C}', 'Mesa dono', 'item')`,
      ),
    ).rejects.toThrow(/pré-piloto 4\.2/);
    await expect(
      db.query(
        `INSERT INTO public.omnichannel_orders (company_id, external_order_id, customer_name)
         VALUES ('${COMPANY_C}', 'pedido-dono-1', 'Cliente')`,
      ),
    ).rejects.toThrow(/pré-piloto 4\.2/);
    await expect(
      db.query(
        `INSERT INTO public.fiscal_documents (company_id, doc_model, doc_number)
         VALUES ('${COMPANY_C}', '65', 1)`,
      ),
      // Trigger de licença pode barrar antes do gate fiscal: bloqueado igual.
    ).rejects.toThrow(/fiscal bloqueado para todos|Licença suspended/);
    await expect(
      db.query(`SELECT public.assert_company_feature('${COMPANY_C}', 'nexa_fiscal')`),
    ).rejects.toThrow(/fiscal bloqueado para todos/);
    expect((await one(`SELECT public.has_company_permission('can_sell') AS v`)).v).toBe(false);
    const perms = (await one(`SELECT public.get_my_permissions() AS r`)).r as Row;
    expect(perms.can_sell).toBe(false);
    await expect(
      db.query(`UPDATE public.companies SET release_channel='pilot' WHERE id='${COMPANY_C}'`),
    ).rejects.toThrow(/administração Nexa/);
    await expect(
      db.query(
        `UPDATE public.companies SET enabled_modules = enabled_modules || '["nexa_fiscal"]'::jsonb WHERE id='${COMPANY_C}'`,
      ),
    ).rejects.toThrow(/autorização individual/);
  });

  it("superadmin (flag): todos os módulos, escreve e vende mesmo com licença suspensa; documento fiscal real não", async () => {
    await asUser(SUPER_C);
    expect((await one(`SELECT public.is_nexa_superadmin_actor() AS v`)).v).toBe(true);
    for (const f of ALL_FEATURES) {
      expect(await feature(f), f).toBe(true);
      expect(await feature(f, true), f).toBe(true);
    }
    expect(await feature("modulo_inventado")).toBe(false);
    // Assert de acesso fiscal passa (tela/configuração/teste)…
    await db.query(`SELECT public.assert_company_feature('${COMPANY_C}', 'nexa_fiscal')`);
    // …mas documento fiscal real continua bloqueado para todos.
    await expect(
      db.query(
        `INSERT INTO public.fiscal_documents (company_id, doc_model, doc_number)
         VALUES ('${COMPANY_C}', '65', 2)`,
      ),
    ).rejects.toThrow(/fiscal bloqueado para todos/);

    await db.query(
      `INSERT INTO public.customers (company_id, full_name) VALUES ('${COMPANY_C}', 'Cliente super')`,
    );
    await db.query(
      `INSERT INTO public.api_keys (company_id, name, key_prefix, key_hash)
       VALUES ('${COMPANY_C}', 'chave super', 'nxp_super', 'hash')`,
    );
    await db.query(
      `INSERT INTO public.segment_orders (company_id, reference_label, items_summary)
       VALUES ('${COMPANY_C}', 'Mesa super', 'item')`,
    );
    await db.query(
      `INSERT INTO public.omnichannel_orders (company_id, external_order_id, customer_name)
       VALUES ('${COMPANY_C}', 'pedido-super-1', 'Cliente')`,
    );

    // Venda real pelo caminho oficial: produto + caixa + checkout.
    const product = await one(
      `INSERT INTO public.products (company_id, name, barcode, price, cost, stock, active, sync_online)
       VALUES ('${COMPANY_C}', 'Produto Super', '7911111111111', 10, 5, 10, true, true)
       RETURNING id`,
    );
    const opened = await one(
      `SELECT public.open_cash_session_tx(100, NULL::uuid, 'Terminal Super', 'Turno Super', false) AS r`,
    );
    const sessionId = ((opened.r as Row).session as Row).id as string;
    const sale = await one(
      `SELECT * FROM public.checkout_sale_v2(
         _items => '[{"id":"${product.id}","qty":1,"price":10}]'::jsonb,
         _payments => '[{"method":"dinheiro","amount":10,"status":"manual_registered"}]'::jsonb,
         _idempotency_key => 'super-venda-1', _client_operation_id => 'super-venda-1',
         _cash_session_id => '${sessionId}'::uuid)`,
    );
    expect(num(sale.total)).toBe(10);
    expect(await stockOf(product.id as string)).toBe(9);

    // Matriz total mesmo sem slug de proprietário e com licença suspensa.
    expect((await one(`SELECT public.has_company_permission('can_sell') AS v`)).v).toBe(true);
    expect(
      (await one(`SELECT public.has_company_permission('can_configure_company') AS v`)).v,
    ).toBe(true);
    expect((await one(`SELECT public.cash_close_mode() AS v`)).v).toBe("any");
    const perms = (await one(`SELECT public.get_my_permissions() AS r`)).r as Row;
    expect(perms.can_sell).toBe(true);
    expect(perms.close_cash_mode).toBe("any");
    expect(num(perms.max_discount_percent)).toBe(100);
    // Estado real da empresa continua reportado, sem maquiagem.
    expect(perms.company_operational).toBe(false);

    // Campos comerciais: superadmin concede e revoga.
    await db.query(
      `UPDATE public.companies SET release_channel='pilot', offline_authorized=true,
         enabled_modules = enabled_modules || '["nexa_fiscal","offline"]'::jsonb
       WHERE id='${COMPANY_C}'`,
    );
    await db.query(
      `UPDATE public.companies SET release_channel='stable', offline_authorized=false,
         enabled_modules='[]'::jsonb
       WHERE id='${COMPANY_C}'`,
    );

    // Equipe e Permissões: cria cargo mesmo sem slug de proprietário.
    const roleId = await one(
      `SELECT public.upsert_company_role(NULL, 'Cargo Super Teste', true, false, false, false,
         'none', 'none', 0, 'own', false, 'none', false) AS id`,
    );
    expect(roleId.id).toBeTruthy();
  });

  it("platform_staff nexa_admin (sem flag) também é superadmin total; nexa_support não", async () => {
    await asUser(PLATFORM_C);
    expect((await one(`SELECT public.is_nexa_superadmin_actor() AS v`)).v).toBe(true);
    expect(await feature("pdv")).toBe(true);
    expect(await feature("nexa_fiscal")).toBe(true);
    expect(await feature("offline")).toBe(true);
    await db.query(
      `INSERT INTO public.customers (company_id, full_name) VALUES ('${COMPANY_C}', 'Cliente platform')`,
    );
    expect((await one(`SELECT public.has_company_permission('can_sell') AS v`)).v).toBe(true);

    await asUser(SUPPORT_C);
    expect((await one(`SELECT public.is_nexa_superadmin_actor() AS v`)).v).toBe(false);
    expect(await feature("pdv")).toBe(false);
    expect(await feature("nexa_fiscal")).toBe(false);
    await expect(
      db.query(
        `INSERT INTO public.customers (company_id, full_name) VALUES ('${COMPANY_C}', 'Cliente suporte')`,
      ),
    ).rejects.toThrow(/pré-piloto 4\.2|Licença suspended/);
    expect((await one(`SELECT public.has_company_permission('can_sell') AS v`)).v).toBe(false);
  });

  it("anon e service_role puro não ganham bypass (política comercial da empresa intacta)", async () => {
    await db.exec(`
      SELECT set_config('test.uid', '', false);
      SELECT set_config('test.role', 'anon', false);
      SELECT set_config('request.jwt.claim.role', 'anon', false);`);
    expect((await one(`SELECT public.is_nexa_superadmin_actor() AS v`)).v).toBe(false);
    expect(await feature("pdv")).toBe(false);
    expect(await feature("nexa_fiscal")).toBe(false);
    await expect(
      db.query(
        `INSERT INTO public.customers (company_id, full_name) VALUES ('${COMPANY_C}', 'Cliente anon')`,
      ),
    ).rejects.toThrow(/pré-piloto 4\.2|Licença suspended/);

    // Edge de API/webhook (service_role, sem ator humano): a empresa
    // suspensa continua bloqueada; superadmin não vaza para a máquina.
    await asService();
    expect((await one(`SELECT public.is_nexa_superadmin_actor() AS v`)).v).toBe(false);
    expect(await feature("pdv")).toBe(false);
    expect(await feature("nexa_fiscal")).toBe(false);
    await expect(
      db.query(
        `INSERT INTO public.omnichannel_orders (company_id, external_order_id, customer_name)
         VALUES ('${COMPANY_C}', 'pedido-api-1', 'Cliente')`,
      ),
    ).rejects.toThrow(/pré-piloto 4\.2/);
    await expect(
      db.query(
        `INSERT INTO public.fiscal_documents (company_id, doc_model, doc_number)
         VALUES ('${COMPANY_C}', '65', 3)`,
      ),
    ).rejects.toThrow(/fiscal bloqueado para todos/);
  });

  it("superadmin com perfil inativo perde o bypass; reativado, volta", async () => {
    await asService();
    await db.query(`UPDATE public.user_profiles SET status='suspenso' WHERE id='${SUPER_C}'`);
    await asUser(SUPER_C);
    expect((await one(`SELECT public.is_nexa_superadmin_actor() AS v`)).v).toBe(false);
    expect(await feature("pdv")).toBe(false);
    expect((await one(`SELECT public.has_company_permission('can_sell') AS v`)).v).toBe(false);
    await asService();
    await db.query(`UPDATE public.user_profiles SET status='ativo' WHERE id='${SUPER_C}'`);
    await asUser(SUPER_C);
    expect(await feature("pdv")).toBe(true);
  });
});
