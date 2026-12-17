// @vitest-environment node
/**
 * Auditoria Revisão 4 §5.1 + §5.2 (16/12/2026).
 *
 * §5.1 — Escrita direta em vendas fechada: as políticas antigas
 * tenant_sync_offline_sales / tenant_sync_offline_sale_items e as
 * políticas granulares de INSERT/UPDATE em sales/sale_items/
 * sale_payments/estornos foram removidas (migration
 * 202612160001_audit_rev4_direct_sales_write), os privilégios de
 * escrita de authenticated/anon revogados e a exceção por
 * client_operation_id no trigger de licença eliminada. Só o motor
 * transacional (checkout_sale_v2 / reverse_sale_tx SECURITY DEFINER)
 * grava venda.
 *
 * §5.2 — Papel autenticado REAL: diferente da suíte da Revisão 3 (que
 * simula identidade via GUC numa sessão privilegiada), aqui cada
 * cenário roda com SET ROLE authenticated de verdade, sujeito a
 * GRANTs + RLS como no Supabase. Para isso o setup reproduz os
 * privilégios padrão do Supabase (default privileges concedendo DML
 * em public a anon/authenticated/service_role) ANTES das migrations —
 * é esse o estado real em que as políticas RLS são a barreira.
 *
 * Banco: PGlite com TODAS as migrations (isolado, descartável).
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const MIGRATIONS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../supabase/migrations",
);

type Row = Record<string, unknown>;
let db: PGlite;
const query = async (sql: string): Promise<Row[]> => (await db.query(sql)).rows as Row[];
const one = async (sql: string): Promise<Row> => (await query(sql))[0];

/** Sessão privilegiada (setup/administração controlada via service_role). */
async function asService(): Promise<void> {
  await db.exec(`
    RESET ROLE;
    SELECT set_config('test.uid', '', false);
    SELECT set_config('test.role', 'service_role', false);
    SELECT set_config('request.jwt.claim.role', 'service_role', false);`);
}

/**
 * Sessão de usuário comum REAL: identidade via GUC (como o JWT do
 * Supabase alimenta auth.uid()) E papel PostgreSQL authenticated via
 * SET ROLE — GRANTs e RLS valem de verdade.
 */
async function asAuthenticated(uid: string): Promise<void> {
  await db.exec(`
    RESET ROLE;
    SELECT set_config('test.uid', '${uid}', false);
    SELECT set_config('test.role', 'authenticated', false);
    SELECT set_config('request.jwt.claim.role', 'authenticated', false);
    SET ROLE authenticated;`);
  const role = await one(`SELECT current_user AS u, session_user AS s`);
  expect(role.u).toBe("authenticated");
}

const PLANS = ["essencial", "pro", "enterprise"] as const;
const companyOf = (i: number) => `11111111-1111-4111-8111-11111111111${i}`;
const ownerOf = (i: number) => `22222222-2222-4222-8222-22222222222${i}`;
const productOf = (i: number) => `33333333-3333-4333-8333-33333333333${i}`;
const COMMON = "55555555-5555-4555-8555-555555555551";
let opSeq = 0;
const nextOp = () => `bbbbbbbb-bbbb-4bbb-8bbb-${String(++opSeq).padStart(12, "0")}`;

function checkoutSql(opts: {
  company: number;
  payments: string;
  op?: string;
  offlineTerminal?: string;
  offlineCreated?: string;
  jti?: string | null;
}): string {
  const op = opts.op ?? nextOp();
  return `SELECT * FROM public.checkout_sale_v2(
    _items => '[{"id":"${productOf(opts.company)}","qty":1,"price":10}]'::jsonb,
    _payments => '${opts.payments}'::jsonb,
    _idempotency_key => '${op}', _client_operation_id => '${op}'
    ${opts.offlineTerminal ? `, _offline_terminal_id => '${opts.offlineTerminal}'` : ""}
    ${opts.offlineCreated ? `, _offline_created_at => ${opts.offlineCreated}` : ""}
    ${opts.jti ? `, _offline_auth_jti => '${opts.jti}'::uuid` : ""})`;
}
const CASH = `[{"method":"dinheiro","amount":10,"status":"manual_registered"}]`;
const SPLIT = `[{"method":"dinheiro","amount":5,"status":"manual_registered"},{"method":"pix","amount":5,"status":"manual_registered"}]`;

async function salesCount(company: number): Promise<number> {
  await asService();
  const r = await one(
    `SELECT count(*)::int AS c FROM public.sales WHERE company_id = '${companyOf(company)}'`,
  );
  return r.c as number;
}

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto, pg_trgm } });
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE ROLE supabase_admin; CREATE ROLE authenticator;
    -- Privilégios padrão do Supabase: tabelas/sequências criadas em
    -- public nascem com DML para anon/authenticated/service_role.
    -- Sem isto, SET ROLE authenticated falharia por falta de GRANT e
    -- o teste não provaria nada sobre RLS/políticas.
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT ALL ON TABLES TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
    GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
    CREATE SCHEMA auth; CREATE SCHEMA extensions; CREATE SCHEMA realtime;
    CREATE TABLE auth.users (
      id uuid PRIMARY KEY, email text,
      raw_user_meta_data jsonb DEFAULT '{}', created_at timestamptz DEFAULT now());
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT NULLIF(current_setting('test.uid', true), '')::uuid $$;
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
      SELECT COALESCE(NULLIF(current_setting('test.role', true), ''), 'authenticated') $$;
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT '{}'::jsonb $$;
    GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
    GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO anon, authenticated, service_role;
    CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
  `);
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  expect(files).toContain("202612160001_audit_rev4_direct_sales_write.sql");
  for (const file of files) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"));
  }
  for (let i = 0; i < PLANS.length; i++) {
    await asService();
    await db.exec(`
      INSERT INTO auth.users (id, email) VALUES ('${ownerOf(i)}', 'dono${i}@nexa.local');
      INSERT INTO public.companies (id, name, timezone)
      VALUES ('${companyOf(i)}', 'Empresa ${PLANS[i]}', 'America/Sao_Paulo');
      INSERT INTO public.user_profiles (id, company_id, role, status, full_name, email)
      VALUES ('${ownerOf(i)}', '${companyOf(i)}', 'proprietario', 'ativo',
              'Dono ${PLANS[i]}', 'dono${i}@nexa.local');
      INSERT INTO public.saas_subscriptions (company_id, plan_code, status)
      VALUES ('${companyOf(i)}', '${PLANS[i]}', 'active');
      INSERT INTO public.products (id, company_id, name, barcode, price, cost, stock, active, sync_online)
      VALUES ('${productOf(i)}', '${companyOf(i)}', 'Produto ${PLANS[i]}',
              '789300${i}', 10, 5, 500, true, true);
    `);
    // Abertura de caixa já com papel autenticado real.
    await asAuthenticated(ownerOf(i));
    await query(
      `SELECT public.open_cash_session_tx(0, NULL::uuid, 'PDV-${i}', 'Turno rev4', false) AS r`,
    );
  }
  await asService();
  await db.exec(`
    INSERT INTO auth.users (id, email) VALUES ('${COMMON}', 'comum@nexa.local');
    INSERT INTO public.user_profiles (id, company_id, role, status, full_name, email)
    VALUES ('${COMMON}', '${companyOf(0)}', 'operador', 'ativo', 'Usuário Comum', 'comum@nexa.local');
  `);
}, 180_000);

afterAll(async () => {
  await db.close();
});

describe("Revisão 4 §5.1 — escrita direta em vendas bloqueada (papel real)", () => {
  it("políticas antigas removidas e privilégios de escrita revogados; SELECT preservado", async () => {
    await asService();
    const policies = await query(
      `SELECT tablename, policyname, cmd FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename IN ('sales','sale_items','sale_payments','sale_refunds',
                            'sale_refund_items','sale_reversals','sale_refund_allocations')
          AND cmd IN ('INSERT','UPDATE','ALL')`,
    );
    expect(policies).toHaveLength(0);
    for (const t of ["sales", "sale_items", "sale_payments"]) {
      const priv = await one(
        `SELECT has_table_privilege('authenticated', 'public.${t}', 'INSERT') AS ins,
                has_table_privilege('authenticated', 'public.${t}', 'UPDATE') AS upd,
                has_table_privilege('authenticated', 'public.${t}', 'DELETE') AS del,
                has_table_privilege('authenticated', 'public.${t}', 'SELECT') AS sel,
                has_table_privilege('anon', 'public.${t}', 'SELECT') AS anon_sel`,
      );
      expect(priv, t).toEqual({ ins: false, upd: false, del: false, sel: true, anon_sel: false });
    }
  });

  it("inserção direta de venda sem checkout bloqueia (mesmo com client_operation_id/offline)", async () => {
    const before = await salesCount(1);
    await asAuthenticated(ownerOf(1));
    await expect(
      db.query(
        `INSERT INTO public.sales (company_id, user_id, payment_method, total, total_amount,
                                   client_operation_id, synced_from_offline)
         VALUES ('${companyOf(1)}', '${ownerOf(1)}', 'dinheiro', 10, 10,
                 '${nextOp()}', true)`,
      ),
    ).rejects.toThrow(/permission denied|row-level security/i);
    expect(await salesCount(1)).toBe(before);
  });

  it("itens/pagamentos indevidos em venda existente e alteração de histórico bloqueiam", async () => {
    // Venda legítima pelo motor transacional, papel real.
    await asAuthenticated(ownerOf(1));
    const sale = await one(checkoutSql({ company: 1, payments: CASH }));
    expect(Number(sale.total)).toBe(10);
    const saleId = sale.sale_id as string;

    await expect(
      db.query(
        `INSERT INTO public.sale_items (sale_id, product_id, product_name, quantity, unit_price, price, total)
         VALUES ('${saleId}', '${productOf(1)}', 'Produto pro', 99, 10, 10, 990)`,
      ),
    ).rejects.toThrow(/permission denied|row-level security/i);
    await expect(
      db.query(
        `INSERT INTO public.sale_payments (company_id, sale_id, payment_method, method, amount)
         VALUES ('${companyOf(1)}', '${saleId}', 'dinheiro', 'dinheiro', 999)`,
      ),
    ).rejects.toThrow(/permission denied|row-level security/i);
    await expect(
      db.query(`UPDATE public.sales SET total = 0, status = 'cancelada' WHERE id = '${saleId}'`),
    ).rejects.toThrow(/permission denied|row-level security/i);
    await expect(db.query(`DELETE FROM public.sales WHERE id = '${saleId}'`)).rejects.toThrow(
      /permission denied|row-level security/i,
    );
    // Histórico intacto e leitura legítima funcionando.
    const seen = await one(`SELECT total, status FROM public.sales WHERE id = '${saleId}'`);
    expect(Number(seen.total)).toBe(10);
    expect(seen.status).not.toBe("cancelada");
  });

  it("licença suspensa: venda nova bloqueia no checkout E na escrita direta com client_operation_id", async () => {
    await asService();
    await query(
      `UPDATE public.saas_subscriptions SET status = 'suspended' WHERE company_id = '${companyOf(1)}'`,
    );
    const before = await salesCount(1);
    await asAuthenticated(ownerOf(1));
    await expect(db.query(checkoutSql({ company: 1, payments: CASH }))).rejects.toThrow(/Licença/);
    await expect(
      db.query(
        `INSERT INTO public.sales (company_id, user_id, payment_method, total, total_amount,
                                   client_operation_id, synced_from_offline)
         VALUES ('${companyOf(1)}', '${ownerOf(1)}', 'dinheiro', 10, 10,
                 '${nextOp()}', true)`,
      ),
    ).rejects.toThrow(/permission denied|row-level security|Licença/i);
    // Operação nova qualquer também bloqueia (produto direto).
    await expect(
      db.query(
        `INSERT INTO public.products (company_id, name, price, stock, active)
         VALUES ('${companyOf(1)}', 'Produto suspenso', 1, 1, true)`,
      ),
    ).rejects.toThrow(/Licença/);
    expect(await salesCount(1)).toBe(before);
    await asService();
    await query(
      `UPDATE public.saas_subscriptions SET status = 'active' WHERE company_id = '${companyOf(1)}'`,
    );
  });

  it("reconciliação offline legítima permite com licença suspensa; reenvio não duplica", async () => {
    const ENT = 2;
    await asService();
    await query(
      `UPDATE public.companies SET release_channel = 'pilot', offline_authorized = true,
         enabled_modules = enabled_modules || '["offline"]'::jsonb
       WHERE id = '${companyOf(ENT)}'`,
    );
    const issued = await one(
      `SELECT public.issue_offline_authorization(
         gen_random_uuid(), '${companyOf(ENT)}', '${ownerOf(ENT)}', 'TERM-REV4',
         'nexa-offline-p256-v1',
         '{"can_sell":true,"can_apply_discount":true,"max_discount_percent":100}'::jsonb,
         '{"max_offline_sales":50}'::jsonb,
         now() - interval '2 hours', now() + interval '10 hours', 'sig-rev4') AS jti`,
    );
    const jti = issued.jti as string;
    expect(jti).toBeTruthy();
    await query(
      `UPDATE public.saas_subscriptions SET status = 'suspended' WHERE company_id = '${companyOf(ENT)}'`,
    );
    const before = await salesCount(ENT);
    const op = nextOp();
    await asAuthenticated(ownerOf(ENT));
    const sale = await one(
      checkoutSql({
        company: ENT,
        payments: CASH,
        op,
        offlineTerminal: "TERM-REV4",
        offlineCreated: "now() - interval '1 hour'",
        jti,
      }),
    );
    expect(Number(sale.total)).toBe(10);
    expect(sale.idempotent_replay).toBe(false);
    const replay = await one(
      checkoutSql({
        company: ENT,
        payments: CASH,
        op,
        offlineTerminal: "TERM-REV4",
        offlineCreated: "now() - interval '1 hour'",
        jti,
      }),
    );
    expect(replay.idempotent_replay).toBe(true);
    expect(replay.sale_id).toBe(sale.sale_id);
    expect(await salesCount(ENT)).toBe(before + 1);
    await asService();
    await query(
      `UPDATE public.saas_subscriptions SET status = 'active' WHERE company_id = '${companyOf(ENT)}'`,
    );
  });
});

describe("Revisão 4 §5.2 — sessões com papel autenticado real", () => {
  it("usuário comum não vira Super Admin (platform_staff, flag e e-mail)", async () => {
    await asAuthenticated(COMMON);
    await expect(
      db.query(
        `INSERT INTO public.platform_staff (user_id, platform_role, active)
         VALUES ('${COMMON}', 'nexa_admin', true)`,
      ),
    ).rejects.toThrow(/permission denied|row-level security/i);
    await expect(
      db.query(`UPDATE public.user_profiles SET is_superadmin = true WHERE id = '${COMMON}'`),
    ).rejects.toThrow(/§6\.1|privilégio|Violação|permission denied|row-level security/i);
    // Trocar o e-mail (se a política permitir) não concede nada.
    await db
      .query(
        `UPDATE public.user_profiles SET email = 'miguel2002.oliveira@outlook.com' WHERE id = '${COMMON}'`,
      )
      .catch(() => undefined);
    expect((await one(`SELECT public.is_nexa_admin() AS v`)).v).toBe(false);
    expect((await one(`SELECT public.get_platform_role() AS v`)).v).toBeNull();
    await asService();
    await query(
      `UPDATE public.user_profiles SET email = 'comum@nexa.local' WHERE id = '${COMMON}'`,
    );
  });

  it("revogação de Super Admin remove o acesso de verdade (papel real)", async () => {
    await asService();
    await query(
      `INSERT INTO public.platform_staff (user_id, platform_role, active)
       VALUES ('${COMMON}', 'nexa_admin', true)`,
    );
    await asAuthenticated(COMMON);
    expect((await one(`SELECT public.is_nexa_admin() AS v`)).v).toBe(true);
    expect((await one(`SELECT public.get_platform_role() AS v`)).v).toBe("nexa_admin");

    await asService();
    await query(`UPDATE public.platform_staff SET active = false WHERE user_id = '${COMMON}'`);
    await asAuthenticated(COMMON);
    expect((await one(`SELECT public.is_nexa_admin() AS v`)).v).toBe(false);
    expect((await one(`SELECT public.get_platform_role() AS v`)).v).toBeNull();
    // E não consegue se re-conceder: sem política de UPDATE, a RLS
    // filtra a linha e nada muda (0 linhas afetadas).
    const selfGrant = await db.query(
      `UPDATE public.platform_staff SET active = true WHERE user_id = '${COMMON}'`,
    );
    expect(selfGrant.affectedRows ?? 0).toBe(0);
    expect((await one(`SELECT public.is_nexa_admin() AS v`)).v).toBe(false);
    await asService();
    await query(`DELETE FROM public.platform_staff WHERE user_id = '${COMMON}'`);
  });

  it("proprietário não administra outra empresa (leitura, escrita, cargos, produto)", async () => {
    await asAuthenticated(ownerOf(0));
    const foreign = await query(`SELECT id FROM public.sales WHERE company_id = '${companyOf(1)}'`);
    expect(foreign).toHaveLength(0);
    const upd = await db.query(
      `UPDATE public.companies SET name = 'Invadida' WHERE id = '${companyOf(1)}'`,
    );
    expect(upd.affectedRows ?? 0).toBe(0);
    await expect(
      db.query(`SELECT public.provision_default_company_roles('${companyOf(1)}'::uuid)`),
    ).rejects.toThrow(/§6\.2|permission denied/i);
    await expect(
      db.query(
        `INSERT INTO public.products (company_id, name, price, stock, active)
         VALUES ('${companyOf(1)}', 'Produto invasor', 1, 1, true)`,
      ),
    ).rejects.toThrow(/permission denied|row-level security|Acesso negado|Licença suspended/i); // Rev9: licença de outra empresa = estado negado
    await asService();
    const name = await one(`SELECT name FROM public.companies WHERE id = '${companyOf(1)}'`);
    expect(name.name).toBe("Empresa pro");
  });

  it("Essencial não usa pagamentos divididos; operações legítimas funcionam", async () => {
    await asAuthenticated(ownerOf(0));
    await expect(db.query(checkoutSql({ company: 0, payments: SPLIT }))).rejects.toThrow(
      /pagamentos_divididos/,
    );
    const single = await one(checkoutSql({ company: 0, payments: CASH }));
    expect(Number(single.total)).toBe(10);

    await asAuthenticated(ownerOf(1));
    const split = await one(checkoutSql({ company: 1, payments: SPLIT }));
    expect(Number(split.total)).toBe(10);
    const mine = await query(`SELECT id FROM public.sales WHERE company_id = '${companyOf(1)}'`);
    expect(mine.length).toBeGreaterThanOrEqual(2);
  });
});
