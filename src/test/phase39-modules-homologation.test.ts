// @vitest-environment node
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isDesktopApp, printReceiptSmart } from "@/services/desktop-runtime.service";

const COMPANY_A = "11111111-1111-4111-8111-111111111111";
const USER_A = "22222222-2222-4222-8222-222222222222";
const PRODUCT_A = "33333333-3333-4333-8333-333333333333";
const MIGRATIONS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../supabase/migrations",
);

type Row = Record<string, unknown>;
let db: PGlite;
let sessionA = "";

const query = async (sql: string): Promise<Row[]> => (await db.query(sql)).rows as Row[];
const one = async (sql: string): Promise<Row> => (await query(sql))[0];

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto, pg_trgm } });
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE ROLE supabase_admin; CREATE ROLE authenticator;
    CREATE SCHEMA auth; CREATE SCHEMA extensions; CREATE SCHEMA realtime;
    CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb DEFAULT '{}', created_at timestamptz DEFAULT now());
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('test.uid', true), '')::uuid $$;
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT COALESCE(NULLIF(current_setting('test.role', true), ''), 'authenticated') $$;
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT '{}'::jsonb $$;
    CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
  `);
  for (const file of readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"));
  }
  await db.exec(`
    INSERT INTO auth.users (id, email) VALUES ('${USER_A}', 'a@nexa.local');
    INSERT INTO public.companies (id, name, timezone) VALUES ('${COMPANY_A}', 'Empresa Homolog 39.8', 'America/Sao_Paulo');
    INSERT INTO public.user_profiles (id, company_id, role, status, full_name) VALUES ('${USER_A}', '${COMPANY_A}', 'admin', 'ativo', 'Proprietario');
    -- Homologação dos 14 módulos: empresa Enterprise (cards 15/12/2026).
    INSERT INTO public.saas_subscriptions (company_id, plan_code, status) VALUES ('${COMPANY_A}', 'enterprise', 'active');
    INSERT INTO public.products (id, company_id, name, barcode, price, cost, stock, active, sync_online)
    VALUES ('${PRODUCT_A}', '${COMPANY_A}', 'Produto Base 39.8', '789398001', 10, 5, 50, true, true);
    SELECT set_config('test.uid', '${USER_A}', false);
    SELECT set_config('test.role', 'authenticated', false);
    SELECT set_config('request.jwt.claim.role', 'authenticated', false);
  `);
  const opened = await one(
    `SELECT public.open_cash_session_tx(100, NULL::uuid, 'PDV-01', 'Turno 39.8', false) AS r`,
  );
  sessionA = ((opened.r as Row).session as Row).id as string;
}, 180_000);

afterAll(async () => {
  await db.close();
});

describe("39.8 — Homologação funcional dos 14 módulos principais", { timeout: 120_000 }, () => {
  it("01. Autenticação — sessão resolve uid e empresa vinculada", async () => {
    const res = await one(
      "SELECT auth.uid()::text AS uid, public.current_company_id()::text AS cid",
    );
    expect(res.uid).toBe(USER_A);
    expect(res.cid).toBe(COMPANY_A);
  });

  it("02. Empresa — dados cadastrais e configuração da loja", async () => {
    await db.exec(
      `UPDATE public.companies SET phone = '11999998888', pix_key = 'pix@nexa.local' WHERE id = '${COMPANY_A}'`,
    );
    const co = await one(`SELECT phone, pix_key FROM public.companies WHERE id = '${COMPANY_A}'`);
    expect(co.pix_key).toBe("pix@nexa.local");
  });

  it("03. Usuários — cargos e convite de membro", async () => {
    const role = await one(
      `SELECT id::text FROM public.company_roles WHERE company_id = '${COMPANY_A}' LIMIT 1`,
    );
    const inv = await one(
      `INSERT INTO public.company_invites (company_id, email, full_name, role_id, invited_by, status) VALUES ('${COMPANY_A}', 'op398@nexa.local', 'Operador 39.8', '${role.id}'::uuid, '${USER_A}'::uuid, 'pendente') RETURNING id::text`,
    );
    expect(inv.id).toBeTruthy();
  });

  it("04. Produtos — cadastro, lote com validade e atualização de preço", async () => {
    const p = await one(
      `INSERT INTO public.products (company_id, name, sku, barcode, price, cost, stock, min_stock) VALUES ('${COMPANY_A}', 'Leite 1L', 'LEI398', '789398002', 6.5, 4.0, 20, 5) RETURNING id::text`,
    );
    const b = await one(
      `INSERT INTO public.product_batches (company_id, product_id, batch_number, expiration_date, quantity) VALUES ('${COMPANY_A}', '${p.id}', 'L398', '2026-12-30', 20) RETURNING id::text`,
    );
    expect(b.id).toBeTruthy();
  });

  it("05. PDV — venda com pagamento misto (Dinheiro + PIX)", async () => {
    const sale = await one(`SELECT * FROM public.checkout_sale_v2(
      _items => '[{"id":"${PRODUCT_A}","qty":2,"price":10}]'::jsonb,
      _payments => '[{"method":"dinheiro","amount":10,"status":"manual_registered"},{"method":"pix","amount":10,"status":"manual_registered"}]'::jsonb,
      _idempotency_key => 'pdv-398-misto', _client_operation_id => 'pdv-398-misto',
      _cash_session_id => '${sessionA}'::uuid)`);
    expect(sale.sale_id).toBeTruthy();
  });

  it("06. Caixa — suprimento e sangria auditados na sessão", async () => {
    const sup = await one(
      `INSERT INTO public.cash_movements (company_id, session_id, user_id, kind, amount, reason) VALUES ('${COMPANY_A}', '${sessionA}', '${USER_A}', 'suprimento', 50, 'Reforco troco') RETURNING id::text`,
    );
    const san = await one(
      `INSERT INTO public.cash_movements (company_id, session_id, user_id, kind, amount, reason) VALUES ('${COMPANY_A}', '${sessionA}', '${USER_A}', 'sangria', 20, 'Sangria cofre') RETURNING id::text`,
    );
    expect(sup.id).toBeTruthy();
    expect(san.id).toBeTruthy();
  });

  it("07. Estoque — ajuste auditado de saldo", async () => {
    await db.exec(`SELECT public.adjust_stock('${PRODUCT_A}'::uuid, 'in', 5, 'Inventario 39.8')`);
    const p = await one(`SELECT stock FROM public.products WHERE id = '${PRODUCT_A}'`);
    expect(Number(p.stock)).toBeGreaterThan(0);
  });
  it("08. Compras — fornecedor e ordem de compra", async () => {
    const sup = await one(
      `INSERT INTO public.suppliers (company_id, name, cnpj) VALUES ('${COMPANY_A}', 'Fornecedor 39.8', '12345678000199') RETURNING id::text`,
    );
    const po = await one(
      `SELECT public.create_purchase_order_tx('Fornecedor 39.8', '[{"product_id":"${PRODUCT_A}","quantity":10,"unit_cost":5}]'::jsonb, '${sup.id}'::uuid) AS r`,
    );
    expect(po.r).toBeTruthy();
  });

  it("09. CRM — cliente com pontos e limite de fiado", async () => {
    const c = await one(
      `INSERT INTO public.customers (company_id, full_name, phone, credit_limit) VALUES ('${COMPANY_A}', 'Cliente 39.8', '11988887777', 500) RETURNING id::text`,
    );
    expect(c.id).toBeTruthy();
  });

  it("10. Financeiro — conta a pagar e resumo de fluxo", async () => {
    const f = await one(
      `INSERT INTO public.financial_entries (company_id, kind, category, description, amount, due_date) VALUES ('${COMPANY_A}', 'expense', 'Fornecedores', 'Boleto 39.8', 150, CURRENT_DATE) RETURNING id::text`,
    );
    const sum = await one(
      `SELECT COALESCE(SUM(amount), 0)::numeric AS total FROM public.financial_entries WHERE company_id = '${COMPANY_A}'`,
    );
    expect(f.id).toBeTruthy();
    expect(Number(sum.total)).toBe(150);
  });

  it("11. Integrações — pedido omnichannel e outbox de webhook", async () => {
    // Pré-piloto 4.2: pedido novo exige nexacommerce autorizado e a RPC é
    // chamada pela Edge como service_role; aqui a Nexa concede o módulo
    // (manutenção) e o ator é service_role, como em produção.
    await db.exec(`
      SELECT set_config('test.uid', '', false);
      SELECT set_config('test.role', 'service_role', false);
      SELECT set_config('request.jwt.claim.role', 'service_role', false);
      UPDATE public.companies
         SET enabled_modules = enabled_modules || '["nexacommerce"]'::jsonb
       WHERE id = '${COMPANY_A}';`);
    const om = await one(`SELECT public.create_omnichannel_order_tx(
      p_company_id => '${COMPANY_A}'::uuid, p_provider => 'wl-398', p_channel => 'ecommerce',
      p_external_order_id => 'EXT-398-1', p_customer => '{"name":"Cli Omni"}'::jsonb,
      p_items => '[{"product_id":"${PRODUCT_A}","quantity":1,"unit_price":10}]'::jsonb,
      p_discount => 0, p_shipping => 0, p_payment_method => 'pix', p_payment_status => 'paid',
      p_reserve_minutes => 30, p_notes => NULL, p_metadata => '{}'::jsonb,
      p_idempotency_key => 'EXT-398-1', p_request_hash => 'h-398',
      p_payment_evidence => '{"provider":"psp","reference":"EXT-398-1","amount":10}'::jsonb) AS r`);
    expect(om.r).toBeTruthy();
    await db.exec(`
      SELECT set_config('test.uid', '${USER_A}', false);
      SELECT set_config('test.role', 'authenticated', false);
      SELECT set_config('request.jwt.claim.role', 'authenticated', false);`);
  });

  it("12. Offline — sincronização idempotente sem duplicar venda", async () => {
    const q = `SELECT * FROM public.checkout_sale_v2(
      _items => '[{"id":"${PRODUCT_A}","qty":1,"price":10}]'::jsonb,
      _payments => '[{"method":"dinheiro","amount":10,"status":"manual_registered"}]'::jsonb,
      _idempotency_key => 'off-398-dup', _client_operation_id => 'off-398-dup',
      _cash_session_id => '${sessionA}'::uuid)`;
    const s1 = await one(q);
    const s2 = await one(q);
    expect(s1.sale_id).toBe(s2.sale_id);
  });

  it("13. Desktop — bridge Electron e fallback seguro de impressão", async () => {
    expect(isDesktopApp()).toBe(false);
    let fallbackCalled = false;
    await printReceiptSmart({
      html: "<p>Cupom</p>",
      fallbackBrowserPrint: () => {
        fallbackCalled = true;
      },
    });
    expect(fallbackCalled).toBe(true);
  });

  it("14. Super Admin — verificação de acesso restrito da plataforma", async () => {
    await db.exec(
      `INSERT INTO public.platform_staff (user_id, platform_role, mfa_enforced, active) VALUES ('${USER_A}', 'nexa_admin', false, true)`,
    );
    const v = await one("SELECT public.superadmin_verify_access(false) AS r");
    expect((v.r as Row).platform_role).toBe("nexa_admin");
  });
});
