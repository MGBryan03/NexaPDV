// @vitest-environment node
/**
 * FASE 38.20 — Teste comercial completo (homologação).
 *
 * Aplica TODAS as migrations versionadas num PostgreSQL embarcado
 * (PGlite/WASM, sem banco real) e executa o cenário exato da spec pelas
 * RPCs oficiais do motor comercial:
 *
 *   Empresa fictícia: R$ 1.000 de saldo inicial, estoque vazio, sem dívidas.
 *   1. Comprar 100 un a R$ 5,00 a prazo
 *   2. Receber toda a mercadoria
 *   3. Vender 20 un a R$ 10,00 em dinheiro
 *   4. Vender 10 un a R$ 10,00 pelo e-commerce com Pix confirmado
 *   5. Devolver 5 un da venda presencial (revendáveis)
 *   6. Reembolsar R$ 50 em dinheiro (efeito da devolução)
 *   7. Pagar R$ 200 ao fornecedor
 *   8. Fechar o caixa e consultar relatórios
 *
 * Esperado exato: estoque final 75 un; vendas após devolução R$ 250;
 * CMV R$ 125; lucro bruto R$ 125; contas a pagar restantes R$ 300;
 * saldo total caixa+banco R$ 1.050; valor do estoque restante R$ 375;
 * vendas online líquidas R$ 100.
 *
 * Divergência aqui é erro de regra: investiga-se a causa, nunca se
 * ajusta o esperado. Foi este teste que revelou (38.11) o checkout
 * quebrando por uuid = text e o recebimento online sem baixa bancária.
 *
 * Stubs mínimos do ambiente Supabase: papéis, schema auth com
 * auth.uid()/auth.role() controlados por GUC de teste e pgcrypto no
 * schema extensions. Todo o resto é migration real do repo.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { describe, expect, it } from "vitest";

const COMPANY = "11111111-1111-4111-8111-111111111111";
const USER = "22222222-2222-4222-8222-222222222222";
const PRODUCT = "33333333-3333-4333-8333-333333333333";

const MIGRATIONS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../supabase/migrations",
);

type Row = Record<string, unknown>;

async function createDatabase(): Promise<PGlite> {
  const db = new PGlite({ extensions: { pgcrypto, pg_trgm } });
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
  expect(files.length).toBeGreaterThan(40);
  for (const file of files) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"));
  }
  return db;
}

describe("Fase 38.20 — homologação comercial completa (Postgres embarcado)", () => {
  it("cenário exato da spec fecha valor a valor pelas RPCs oficiais", async () => {
    const db = await createDatabase();
    const query = async (sql: string): Promise<Row[]> => (await db.query(sql)).rows as Row[];
    const one = async (sql: string): Promise<Row> => (await query(sql))[0];
    const num = (v: unknown) => Number(v);

    // Empresa fictícia: saldo inicial R$ 1.000 (banco), estoque vazio,
    // sem dívidas. Caixa físico abre com R$ 0.
    await db.exec(`
        INSERT INTO auth.users (id, email) VALUES ('${USER}', 'homolog@nexa.local');
        INSERT INTO public.companies (id, name, timezone)
        VALUES ('${COMPANY}', 'Empresa Homologação 38.20', 'America/Sao_Paulo');
        INSERT INTO public.user_profiles (id, company_id, role, status, full_name)
        VALUES ('${USER}', '${COMPANY}', 'admin', 'ativo', 'Operador Homologação');
        -- Homologação exercita compras/CRM/financeiro/e-commerce: Enterprise.
        INSERT INTO public.saas_subscriptions (company_id, plan_code, status)
        VALUES ('${COMPANY}', 'enterprise', 'active');
        INSERT INTO public.products (id, company_id, name, price, cost, stock, active, sync_online)
        VALUES ('${PRODUCT}', '${COMPANY}', 'Produto Homologação', 10, 0, 0, true, true);
        SELECT set_config('test.uid', '${USER}', false);
        SELECT set_config('test.role', 'authenticated', false);
      `);
    const bank = await one(
      `SELECT public.create_bank_account_tx('Banco Homologação', 'Banco Teste', 1000) AS r`,
    );
    const bankId = (bank.r as Row).id as string;
    expect(num((bank.r as Row).current_balance)).toBe(1000);

    const opened = await one(
      `SELECT public.open_cash_session_tx(0, NULL::uuid, 'Terminal 1', 'Turno homologação', false) AS r`,
    );
    const sessionId = ((opened.r as Row).session as Row).id as string;

    // 1–2. Comprar 100 × R$ 5 a prazo e receber tudo.
    const po = await one(
      `SELECT public.create_purchase_order_tx(
           'Fornecedor Homologação',
           '[{"product_id":"${PRODUCT}","quantity":100,"unit_cost":5}]'::jsonb,
           NULL, NULL, NULL, CURRENT_DATE + 30, 'Compra homologação 38.20') AS r`,
    );
    const orderId = (po.r as Row).order_id as string;
    expect(num((po.r as Row).total_amount)).toBe(500);
    await query(`SELECT public.approve_purchase_order_tx('${orderId}')`);
    const poItem = await one(
      `SELECT id FROM public.purchase_order_items WHERE purchase_order_id = '${orderId}'`,
    );
    const receipt = await one(
      `SELECT public.receive_purchase_order_tx('${orderId}', 'receipt-homolog-1',
           '[{"purchase_order_item_id":"${poItem.id}","quantity":100}]'::jsonb) AS r`,
    );
    expect(num((receipt.r as Row).total_received)).toBe(500);

    const afterReceive = await one(
      `SELECT stock, cost FROM public.products WHERE id = '${PRODUCT}'`,
    );
    expect(num(afterReceive.stock)).toBe(100);
    expect(num(afterReceive.cost)).toBe(5);
    const payable = await one(`SELECT id, amount, settled_amount FROM public.supplier_payables`);
    expect(num(payable.amount)).toBe(500);
    expect(num(payable.settled_amount)).toBe(0);

    // 3. Vender 20 × R$ 10 em dinheiro (presencial).
    const sale = await one(
      `SELECT * FROM public.checkout_sale_v2(
           _items => '[{"id":"${PRODUCT}","qty":20,"price":10}]'::jsonb,
           _payments => '[{"method":"dinheiro","amount":200,"status":"manual_registered"}]'::jsonb,
           _idempotency_key => 'homolog-sale-1',
           _client_operation_id => 'homolog-sale-1',
           _cash_session_id => '${sessionId}'::uuid)`,
    );
    expect(num(sale.total)).toBe(200);
    const saleId = sale.sale_id as string;

    // 4. Vender 10 × R$ 10 no e-commerce com Pix confirmado (evidência).
    //    A RPC do canal é server-only: ator service_role, como na edge.
    //    Pré-piloto 4.2: a Nexa concede nexacommerce individualmente.
    await db.exec(`
        SELECT set_config('test.uid', '', false);
        SELECT set_config('test.role', 'service_role', false);
        UPDATE public.companies
           SET enabled_modules = enabled_modules || '["nexacommerce"]'::jsonb
         WHERE id = '${COMPANY}';`);
    await db.exec(`
        SELECT set_config('test.uid', '', false);
        SELECT set_config('test.role', 'service_role', false);
        SELECT set_config('request.jwt.claim.role', 'service_role', false);
      `);
    const online = await one(
      `SELECT public.create_omnichannel_order_tx(
           p_company_id => '${COMPANY}'::uuid, p_provider => 'whitelabel-homolog',
           p_channel => 'ecommerce', p_external_order_id => 'homolog-order-1',
           p_customer => '{"name":"Cliente Online"}'::jsonb,
           p_items => '[{"product_id":"${PRODUCT}","quantity":10,"unit_price":10}]'::jsonb,
           p_discount => 0, p_shipping => 0, p_payment_method => 'pix',
           p_payment_status => 'paid', p_reserve_minutes => 30, p_notes => NULL,
           p_metadata => '{}'::jsonb, p_idempotency_key => 'homolog-order-1',
           p_request_hash => 'hash-homolog-1',
           p_payment_evidence => '{"provider":"psp-homolog","reference":"pix-homolog-1","amount":100}'::jsonb) AS r`,
    );
    expect(num((online.r as Row).total_amount)).toBe(100);
    expect((online.r as Row).payment_status).toBe("paid");
    await db.exec(`
        SELECT set_config('test.uid', '${USER}', false);
        SELECT set_config('test.role', 'authenticated', false);
        SELECT set_config('request.jwt.claim.role', 'authenticated', false);
      `);

    // 5–6. Devolver 5 da presencial (revendáveis), reembolso R$ 50 em dinheiro.
    const saleItem = await one(`SELECT id FROM public.sale_items WHERE sale_id = '${saleId}'`);
    const reversal = await one(
      `SELECT public.reverse_sale_tx(
           _sale_id => '${saleId}'::uuid, _kind => 'devolucao',
           _reason => 'Devolução homologação 38.20',
           _items => '[{"sale_item_id":"${saleItem.id}","quantity":5,"condition":"revendavel"}]'::jsonb,
           _refund_method => 'dinheiro', _cash_session_id => '${sessionId}'::uuid,
           _idempotency_key => '44444444-4444-4444-8444-444444444444'::uuid) AS r`,
    );
    expect(num((reversal.r as Row).refunded_amount)).toBe(50);

    // 7. Pagar R$ 200 ao fornecedor (conta bancária).
    const settle = await one(
      `SELECT public.settle_supplier_payable_tx(
           _payable_id => '${payable.id}'::uuid, _amount => 200,
           _bank_account_id => '${bankId}'::uuid, _payment_method => 'transferencia',
           _idempotency_key => 'homolog-settle-1') AS r`,
    );
    expect(num((settle.r as Row).remaining_amount)).toBe(300);

    // 8. Fechar o caixa (gaveta: 0 + 200 − 50 = 150) e relatórios.
    const closed = await one(
      `SELECT public.close_cash_session_tx('${sessionId}'::uuid, 150, NULL) AS r`,
    );
    expect(num((closed.r as Row).expected_amount)).toBe(150);
    expect(num((closed.r as Row).difference_amount)).toBe(0);

    const indicators = (
      await one(`SELECT public.get_commercial_indicators(CURRENT_DATE - 1, CURRENT_DATE + 1) AS r`)
    ).r as Row;
    const inventory = indicators.inventory as Row;

    const product = await one(`SELECT stock, cost FROM public.products WHERE id = '${PRODUCT}'`);
    const bankAfter = await one(
      `SELECT current_balance FROM public.bank_accounts WHERE id = '${bankId}'`,
    );
    const payableAfter = await one(
      `SELECT amount - settled_amount AS remaining FROM public.supplier_payables`,
    );

    // Esperado exato da spec 38.20, valor a valor.
    expect(num(product.stock)).toBe(75); // estoque final (un)
    expect(num(indicators.net_revenue)).toBe(250); // vendas após devolução
    expect(num(indicators.cmv_cost)).toBe(125); // CMV
    expect(num(indicators.gross_profit)).toBe(125); // lucro bruto
    expect(num(payableAfter.remaining)).toBe(300); // contas a pagar restantes
    // Saldo total caixa+banco: gaveta 150 + banco 900
    // (1.000 inicial + 100 Pix online − 200 fornecedor).
    expect(num(bankAfter.current_balance)).toBe(900);
    expect(num((closed.r as Row).expected_amount) + num(bankAfter.current_balance)).toBe(1050);
    expect(num(inventory.stock_value_cost)).toBe(375); // valor do estoque restante
    expect(num(indicators.online_net_revenue)).toBe(100); // vendas online líquidas

    // Correção 38.12: a constraint de kinds precisa existir e aceitar
    // exatamente os kinds gravados pelos fluxos (o banco real tinha uma
    // versão antiga só com sangria/suprimento e a devolução acima
    // quebrava nele, embora passasse aqui sem a constraint).
    const kindCheck = await one(
      `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
        WHERE conrelid = 'public.cash_movements'::regclass
          AND conname = 'cash_movements_kind_check'`,
    );
    for (const kind of [
      "sangria",
      "suprimento",
      "estorno_venda",
      "recebimento_titulo",
      "pagamento_titulo",
    ]) {
      expect(String(kindCheck.def)).toContain(`'${kind}'`);
    }

    // Correção 38.12: schedule_outbox_processor com pg_cron/pg_net/Vault
    // presentes (stubs) não pode quebrar nos appends das listas nem
    // duplicar jobs ao ser chamada de novo sobre jobs já existentes.
    await db.exec(`
        CREATE SCHEMA cron; CREATE SCHEMA net; CREATE SCHEMA vault;
        CREATE TABLE cron.job (
          jobid bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
          jobname text, schedule text, command text, active boolean DEFAULT true);
        CREATE FUNCTION cron.unschedule(bigint) RETURNS boolean LANGUAGE sql AS $$
          DELETE FROM cron.job WHERE jobid = $1 RETURNING true $$;
        CREATE FUNCTION cron.schedule(text, text, text) RETURNS bigint LANGUAGE sql AS $$
          INSERT INTO cron.job (jobname, schedule, command) VALUES ($1, $2, $3)
          RETURNING jobid $$;
        CREATE FUNCTION net.http_post(url text, headers jsonb, body jsonb)
          RETURNS bigint LANGUAGE sql AS $$ SELECT 1::bigint $$;
        CREATE TABLE vault.decrypted_secrets (name text PRIMARY KEY, decrypted_secret text);
        INSERT INTO vault.decrypted_secrets VALUES
          ('nexapdv_outbox_processor_url', 'https://example.invalid/outbox'),
          ('nexapdv_outbox_processor_token', 'token-de-teste');
        INSERT INTO cron.job (jobname, schedule, command) VALUES
          ('nexapdv-outbox-processor', '* * * * *', 'manual'),
          ('nexapdv-release-expired-reservations', '* * * * *', 'manual');
        SELECT set_config('test.uid', '', false);
        SELECT set_config('test.role', 'service_role', false);
        SELECT set_config('request.jwt.claim.role', 'service_role', false);
      `);
    for (let call = 0; call < 2; call += 1) {
      const scheduled = (await one(`SELECT public.schedule_outbox_processor() AS r`)).r as Row;
      expect(scheduled.ok).toBe(true);
      expect(scheduled.scheduled).toEqual([
        "nexapdv-release-expired-reservations",
        "nexapdv-outbox-processor",
      ]);
      expect(scheduled.missing).toEqual([]);
    }
    const jobs = await query(
      `SELECT jobname, count(*)::int AS total FROM cron.job GROUP BY jobname ORDER BY jobname`,
    );
    expect(jobs).toEqual([
      { jobname: "nexapdv-outbox-processor", total: 1 },
      { jobname: "nexapdv-release-expired-reservations", total: 1 },
    ]);

    // Fase 38.13: expurgo oficial de empresa. Sem GUC, venda e auditoria
    // continuam imutáveis; com GUC exato mas papel authenticated, também.
    const OTHER_COMPANY = "55555555-5555-4555-8555-555555555555";
    const OTHER_PRODUCT = "66666666-6666-4666-8666-666666666666";
    await db.exec(`
        INSERT INTO public.companies (id, name, timezone)
        VALUES ('${OTHER_COMPANY}', 'Empresa Preservada', 'America/Sao_Paulo');
        INSERT INTO public.products (id, company_id, name, price, cost, stock, active, sync_online)
        VALUES ('${OTHER_PRODUCT}', '${OTHER_COMPANY}', 'Produto Preservado', 10, 5, 1, true, true);
        INSERT INTO public.audit_logs (company_id, entity_type, action, details)
        VALUES ('${COMPANY}', 'company', 'homologacao', 'registro da empresa expurgada'),
               ('${OTHER_COMPANY}', 'company', 'preservada', 'registro da empresa preservada');
        -- O banco real tem esta FK (ON DELETE SET NULL); reproduz aqui para
        -- o expurgo provar que só anula target_company_id no seu registro.
        ALTER TABLE public.superadmin_audit_logs
          ADD CONSTRAINT superadmin_audit_logs_target_company_fk
          FOREIGN KEY (target_company_id) REFERENCES public.companies(id)
          ON DELETE SET NULL;
        SELECT set_config('nexa.allow_company_purge', '', false);
      `);
    await expect(db.query(`DELETE FROM public.sales WHERE id = '${saleId}'`)).rejects.toThrow();
    await db.exec(`
        SELECT set_config('nexa.allow_company_purge', '${COMPANY}', false);
        SET ROLE authenticated;
      `);
    const wrongRole = await one(
      `SELECT public.company_purge_delete_authorized('${COMPANY}'::uuid) AS authorized`,
    );
    expect(wrongRole.authorized).toBe(false);
    await expect(
      db.query(`SELECT public.purge_company_tx('${COMPANY}'::uuid, 'papel errado')`),
    ).rejects.toThrow();
    await db.exec(`
        RESET ROLE;
        SELECT set_config('nexa.allow_company_purge', '', false);
      `);

    const purge = (
      await one(
        `SELECT public.purge_company_tx('${COMPANY}'::uuid,
         'Limpeza da homologação 38.20 (teste)') AS r`,
      )
    ).r as Row;
    expect(purge.ok).toBe(true);
    expect(num(purge.total_rows)).toBeGreaterThan(0);

    const afterPurge = await one(`
      SELECT
        (SELECT count(*) FROM public.companies WHERE id = '${COMPANY}') AS purged_company,
        (SELECT count(*) FROM public.sales WHERE company_id = '${COMPANY}') AS purged_sales,
        (SELECT count(*) FROM public.audit_logs WHERE company_id = '${COMPANY}') AS purged_audit,
        (SELECT count(*) FROM public.companies WHERE id = '${OTHER_COMPANY}') AS other_company,
        (SELECT count(*) FROM public.products WHERE id = '${OTHER_PRODUCT}') AS other_product,
        (SELECT count(*) FROM public.audit_logs WHERE company_id = '${OTHER_COMPANY}') AS other_audit,
        (SELECT count(*) FROM public.superadmin_audit_logs
          WHERE action = 'company_purge'
            AND metadata ->> 'company_id' = '${COMPANY}') AS purge_record
    `);
    expect(num(afterPurge.purged_company)).toBe(0);
    expect(num(afterPurge.purged_sales)).toBe(0);
    expect(num(afterPurge.purged_audit)).toBe(0);
    expect(num(afterPurge.other_company)).toBe(1);
    expect(num(afterPurge.other_product)).toBe(1);
    expect(num(afterPurge.other_audit)).toBe(1);
    expect(num(afterPurge.purge_record)).toBe(1);

    // Depois do expurgo, os guards voltam a bloquear sem o caminho oficial.
    await expect(
      db.query(`DELETE FROM public.audit_logs WHERE company_id = '${OTHER_COMPANY}'`),
    ).rejects.toThrow();
    await expect(
      db.query(`SELECT public.purge_company_tx('${COMPANY}'::uuid, 'repetir expurgo')`),
    ).rejects.toThrow();

    await db.close();
  }, 180_000);
});
