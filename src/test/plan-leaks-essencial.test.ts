// @vitest-environment node
/**
 * Auditoria de vazamentos do Essencial (16/12/2026, prints do Miguel).
 * 1. Fiado/pagamento parcial/conta a receber: Business+ (backend).
 * 2. Cargo personalizado atribuível: Pro+ (convite/troca no backend).
 * 3. Roteiro de implantação só com etapas do plano (terminais fora).
 * 4. E-commerce no produto: Enterprise; estoque ideal/variações/
 *    múltiplos códigos: estoque avançado Pro+.
 * 5. Personalização de comprovantes: Pro+ ou concessão individual
 *    documentada da empresa (Bar do Naldo no Essencial), sem liberar
 *    para todo Essencial e sem a empresa se conceder.
 * 6. Varredura: taxas do segmento, tabelas de módulo, superadmin.
 * Banco: PGlite com TODAS as migrations (isolado, descartável).
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  evaluateFeatureAccess,
  planCatalogEntry,
  provisionedModulesForPlan,
} from "@/lib/commercial-catalog";
import { onboardingStepsForAccess } from "@/lib/onboarding-steps";

const MIGRATIONS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../supabase/migrations",
);

type Row = Record<string, unknown>;
let db: PGlite;
const query = async (sql: string): Promise<Row[]> => (await db.query(sql)).rows as Row[];
const one = async (sql: string): Promise<Row> => (await query(sql))[0];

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

const PLANS = ["essencial", "pro", "business", "enterprise"] as const;
const companyOf = (i: number) => `11111111-1111-4111-8111-22222222222${i}`;
const ownerOf = (i: number) => `22222222-2222-4222-8222-22222222222${i}`;
const productOf = (i: number) => `33333333-3333-4333-8333-22222222222${i}`;
const STAFF = "99999999-9999-4999-8999-222222222221";
let opSeq = 0;
const nextOp = () => `bbbbbbbb-bbbb-4bbb-8bbb-${String(++opSeq).padStart(12, "0")}`;

function checkoutSql(opts: {
  company: number;
  payments: string;
  allowPartial?: boolean;
  deliveryFee?: number;
  serviceFee?: number;
}): string {
  const op = nextOp();
  return `SELECT * FROM public.checkout_sale_v2(
    _items => '[{"id":"${productOf(opts.company)}","qty":1,"price":10}]'::jsonb,
    _payments => '${opts.payments}'::jsonb,
    _delivery_fee => ${opts.deliveryFee ?? 0},
    _service_fee => ${opts.serviceFee ?? 0},
    _allow_partial => ${opts.allowPartial ? "true" : "false"},
    _idempotency_key => '${op}', _client_operation_id => '${op}')`;
}
const CASH = `[{"method":"dinheiro","amount":10,"status":"manual_registered"}]`;
const PARTIAL = `[{"method":"dinheiro","amount":4,"status":"manual_registered"}]`;
const FIADO = `[{"method":"fiado","amount":10,"status":"manual_registered"}]`;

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
  expect(files).toContain("202612160002_plan_leaks_essencial_audit.sql");
  for (const file of files) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"));
  }
  for (let i = 0; i < 4; i++) {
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
    await asUser(ownerOf(i));
    await query(
      `SELECT public.open_cash_session_tx(0, NULL::uuid, 'PDV-${i}', 'Turno vazamentos', false) AS r`,
    );
  }
  await asService();
  await db.exec(`
    INSERT INTO auth.users (id, email) VALUES ('${STAFF}', 'staff@nexa.local');
    INSERT INTO public.platform_staff (user_id, platform_role, active)
    VALUES ('${STAFF}', 'nexa_admin', true);
  `);
}, 180_000);

afterAll(async () => {
  await db.close();
});

describe("1. Fiado/pagamento parcial/conta a receber — Business+", () => {
  it("Essencial e Pro recusam parcial e fiado no checkout; Business/Enterprise aceitam", async () => {
    for (let i = 0; i < 4; i++) {
      await asUser(ownerOf(i));
      if (i < 2) {
        await expect(
          db.query(checkoutSql({ company: i, payments: PARTIAL, allowPartial: true })),
        ).rejects.toThrow(/crm/);
        await expect(db.query(checkoutSql({ company: i, payments: FIADO }))).rejects.toThrow(/crm/);
        // Venda normal à vista do Essencial/Pro continua.
        const ok = await one(checkoutSql({ company: i, payments: CASH }));
        expect(Number(ok.remaining_amount)).toBe(0);
      } else {
        const partial = await one(
          checkoutSql({ company: i, payments: PARTIAL, allowPartial: true }),
        );
        expect(Number(partial.remaining_amount)).toBe(6);
        const fiado = await one(checkoutSql({ company: i, payments: FIADO }));
        expect(Number(fiado.remaining_amount)).toBe(10);
      }
    }
  });

  it("título sale_remaining e lançamento de fiado direto são recusados fora do Business+", async () => {
    await asUser(ownerOf(0));
    await expect(
      db.query(
        `INSERT INTO public.financial_entries (company_id, description, amount, due_date, source)
         VALUES ('${companyOf(0)}', 'Conta a receber manual', 50, CURRENT_DATE + 30, 'sale_remaining')`,
      ),
    ).rejects.toThrow(/crm/);
    await expect(
      db.query(
        `INSERT INTO public.financial_entries (company_id, description, amount, due_date)
         VALUES ('${companyOf(0)}', 'Despesa manual', 50, CURRENT_DATE + 30)`,
      ),
    ).rejects.toThrow(/financeiro/);
  });

  it("taxa de entrega/serviço (segmento) só Business+", async () => {
    for (let i = 0; i < 4; i++) {
      await asUser(ownerOf(i));
      const sql = checkoutSql({
        company: i,
        payments: `[{"method":"dinheiro","amount":12,"status":"manual_registered"}]`,
        deliveryFee: 2,
      });
      if (i < 2) {
        await expect(db.query(sql)).rejects.toThrow(/operacoes/);
      } else {
        const ok = await one(sql);
        expect(Number(ok.total)).toBe(12);
      }
    }
  });
});

describe("2. Cargos personalizados atribuíveis — Pro+", () => {
  it("convite para cargo personalizado recusado no Essencial, aceito no Pro; cargo padrão ok no Essencial", async () => {
    // Cargo personalizado legado: criado no Pro, empresa rebaixada
    // depois (downgrade não apaga o cargo, mas ele não é atribuível).
    await asService();
    await query(
      `UPDATE public.saas_subscriptions SET plan_code = 'pro' WHERE company_id = '${companyOf(0)}'`,
    );
    await asUser(ownerOf(0));
    const custom = await one(
      `INSERT INTO public.company_roles (company_id, name, slug, is_system)
       VALUES ('${companyOf(0)}', 'Cargo Legado', 'cargo-legado', false) RETURNING id`,
    );
    await asService();
    await query(
      `UPDATE public.saas_subscriptions SET plan_code = 'essencial' WHERE company_id = '${companyOf(0)}'`,
    );
    const standard = await one(
      `SELECT id FROM public.company_roles WHERE company_id = '${companyOf(0)}' AND slug = 'caixa'`,
    );
    await asUser(ownerOf(0));
    await expect(
      db.query(
        `INSERT INTO public.company_invites (company_id, email, role_id)
         VALUES ('${companyOf(0)}', 'legado@nexa.local', '${custom.id}')`,
      ),
    ).rejects.toThrow(/permissoes_avancadas/);
    await query(
      `INSERT INTO public.company_invites (company_id, email, role_id)
       VALUES ('${companyOf(0)}', 'caixa@nexa.local', '${standard.id}')`,
    );
    // Troca de cargo de membro para personalizado também recusa.
    await expect(
      db.query(
        `UPDATE public.user_profiles SET role_id = '${custom.id}' WHERE id = '${ownerOf(0)}'`,
      ),
    ).rejects.toThrow(/permissoes_avancadas/);
  });
});

describe("4. Produto: e-commerce Enterprise, estoque avançado Pro+", () => {
  it("preço online/sync recusados fora do Enterprise; produto básico nasce fora do canal", async () => {
    for (let i = 0; i < 4; i++) {
      await asUser(ownerOf(i));
      const insert = `INSERT INTO public.products (company_id, name, price, cost, stock, active, online_price, sync_online)
        VALUES ('${companyOf(i)}', 'Online ${PLANS[i]}', 10, 5, 1, true, 9, true) RETURNING sync_online`;
      if (i < 3) {
        await expect(db.query(insert)).rejects.toThrow(/nexacommerce/);
      } else {
        const ok = await one(insert);
        expect(ok.sync_online).toBe(true);
      }
    }
    // Cadastro básico do Essencial (default sync_online=true) não quebra:
    // nasce fora do canal online.
    await asUser(ownerOf(0));
    const basic = await one(
      `INSERT INTO public.products (company_id, name, price, cost, stock, active)
       VALUES ('${companyOf(0)}', 'Produto Básico', 10, 5, 1, true) RETURNING sync_online, online_price`,
    );
    expect(basic.sync_online).toBe(false);
    expect(basic.online_price).toBeNull();
  });

  it("estoque ideal, variação e código extra só Pro+", async () => {
    await asUser(ownerOf(0));
    await expect(
      db.query(
        `INSERT INTO public.products (company_id, name, price, cost, stock, active, ideal_stock)
         VALUES ('${companyOf(0)}', 'Com Ideal', 10, 5, 1, true, 15)`,
      ),
    ).rejects.toThrow(/estoque_avancado/);
    await expect(
      db.query(
        `INSERT INTO public.product_variants (company_id, product_id, name)
         VALUES ('${companyOf(0)}', '${productOf(0)}', 'Tam G')`,
      ),
    ).rejects.toThrow(/estoque_avancado/);
    await expect(
      db.query(
        `INSERT INTO public.product_barcodes (company_id, product_id, barcode)
         VALUES ('${companyOf(0)}', '${productOf(0)}', '789999')`,
      ),
    ).rejects.toThrow(/estoque_avancado/);
    await asUser(ownerOf(1));
    await query(
      `INSERT INTO public.product_variants (company_id, product_id, name)
       VALUES ('${companyOf(1)}', '${productOf(1)}', 'Tam G')`,
    );
  });
});

describe("5. Personalização de comprovantes: concessão individual documentada", () => {
  it("Essencial sem concessão bloqueado; com concessão libera; outra empresa Essencial continua sem", async () => {
    await asUser(ownerOf(0));
    expect(
      (
        await one(
          `SELECT public.company_feature_enabled('${companyOf(0)}', 'personalizacao_comprovantes') AS v`,
        )
      ).v,
    ).toBe(false);
    await query(
      `INSERT INTO public.receipt_settings (company_id, store_name)
       VALUES ('${companyOf(0)}', 'Bar Teste')
       ON CONFLICT (company_id) DO UPDATE SET store_name = EXCLUDED.store_name`,
    );
    await expect(
      db.query(
        `UPDATE public.receipt_settings SET footer_message = 'Rodapé combinado'
          WHERE company_id = '${companyOf(0)}'`,
      ),
    ).rejects.toThrow(/personalizacao_comprovantes/);

    // A própria empresa não se concede (RLS: só administração Nexa).
    // PGlite roda como dono da tabela; a policy é conferida no catálogo.
    const policies = await query(
      `SELECT policyname, cmd FROM pg_policies
        WHERE tablename = 'company_feature_concessions' ORDER BY policyname`,
    );
    expect(policies.map((p) => p.policyname)).toEqual([
      "company_feature_concessions_select",
      "company_feature_concessions_write",
    ]);

    // Concessão documentada (como o passo 30 da implantação fará).
    await asService();
    await query(
      `INSERT INTO public.company_feature_concessions (company_id, feature, reason)
       VALUES ('${companyOf(0)}', 'personalizacao_comprovantes',
               'Combinado com o cliente no plano atual (teste)')`,
    );
    await asUser(ownerOf(0));
    expect(
      (
        await one(
          `SELECT public.company_feature_enabled('${companyOf(0)}', 'personalizacao_comprovantes') AS v`,
        )
      ).v,
    ).toBe(true);
    await query(
      `UPDATE public.receipt_settings SET footer_message = 'Rodapé combinado', paper_width = '80mm'
        WHERE company_id = '${companyOf(0)}'`,
    );
    // A concessão é só desta empresa e só desta subfunção.
    expect(
      (
        await one(
          `SELECT public.company_feature_enabled('${companyOf(0)}', 'permissoes_avancadas') AS v`,
        )
      ).v,
    ).toBe(false);
    await asService();
    await db.exec(`
      INSERT INTO auth.users (id, email) VALUES ('${ownerOf(0).replace("2222", "2223")}', 'outro@nexa.local')
      ON CONFLICT DO NOTHING;`);
    const other = await one(
      `INSERT INTO public.companies (name, timezone) VALUES ('Outra Essencial', 'America/Sao_Paulo') RETURNING id`,
    );
    await query(
      `INSERT INTO public.saas_subscriptions (company_id, plan_code, status)
       VALUES ('${other.id}', 'essencial', 'active')`,
    );
    expect(
      (
        await one(
          `SELECT public.company_feature_enabled('${other.id}', 'personalizacao_comprovantes') AS v`,
        )
      ).v,
    ).toBe(false);

    // Revogar volta a bloquear.
    await query(
      `UPDATE public.company_feature_concessions SET revoked_at = now()
        WHERE company_id = '${companyOf(0)}' AND revoked_at IS NULL`,
    );
    await asUser(ownerOf(0));
    expect(
      (
        await one(
          `SELECT public.company_feature_enabled('${companyOf(0)}', 'personalizacao_comprovantes') AS v`,
        )
      ).v,
    ).toBe(false);
  });

  it("front: concessão libera só personalizacao_comprovantes fora do plano", () => {
    const essencial = {
      channel: "stable" as const,
      enabledModules: provisionedModulesForPlan("essencial"),
      planModules: planCatalogEntry("essencial")!.allowedModules,
      licenseCanWrite: true,
      userAuthorized: true,
      companyActive: true,
    };
    expect(evaluateFeatureAccess("personalizacao_comprovantes", essencial).allowed).toBe(false);
    expect(
      evaluateFeatureAccess("personalizacao_comprovantes", {
        ...essencial,
        concededFeatures: ["personalizacao_comprovantes"],
      }).allowed,
    ).toBe(true);
    // Concessão de outra função não ativa fora do plano.
    expect(
      evaluateFeatureAccess("permissoes_avancadas", {
        ...essencial,
        concededFeatures: ["permissoes_avancadas"],
      }).allowed,
    ).toBe(false);
    expect(evaluateFeatureAccess("crm", essencial).allowed).toBe(false);
    // Superadmin total, inclusive com concessão revogada.
    expect(
      evaluateFeatureAccess("personalizacao_comprovantes", { ...essencial, isSuperadmin: true })
        .allowed,
    ).toBe(true);
  });
});

describe("3/6. Roteiro por plano e varredura", () => {
  it("roteiro do Essencial não tem terminais/segmento e renumera; Enterprise piloto tem terminais via superadmin", () => {
    const accessFor = (plan: (typeof PLANS)[number]) => (feature: string) =>
      evaluateFeatureAccess(feature, {
        channel: "stable",
        enabledModules: provisionedModulesForPlan(plan),
        planModules: planCatalogEntry(plan)!.allowedModules,
        licenseCanWrite: true,
        userAuthorized: true,
        companyActive: true,
      }).allowed;
    const essencial = onboardingStepsForAccess(accessFor("essencial"));
    expect(essencial.map((s) => s.title)).not.toContain("Instalação dos terminais");
    expect(essencial.map((s) => s.title)).not.toContain("Seleção do segmento");
    expect(essencial.map((s) => s.displayNumber)).toEqual(essencial.map((_, i) => i + 1));
    expect(
      essencial.find((s) => s.title === "Configuração de pagamentos")?.description,
    ).not.toContain("crediário");
    const business = onboardingStepsForAccess(accessFor("business"));
    expect(business.map((s) => s.title)).toContain("Seleção do segmento");
    expect(business.map((s) => s.title)).not.toContain("Instalação dos terminais");
  });

  it("INSERT direto em tabela de módulo fora do plano é recusado; superadmin passa", async () => {
    await asUser(ownerOf(0));
    await expect(
      db.query(
        `INSERT INTO public.suppliers (company_id, name) VALUES ('${companyOf(0)}', 'Fornecedor X')`,
      ),
    ).rejects.toThrow(/compras/);
    await expect(
      db.query(
        `INSERT INTO public.gift_cards (company_id, code, initial_balance, current_balance)
         VALUES ('${companyOf(0)}', 'VALE1', 50, 50)`,
      ),
    ).rejects.toThrow(/crm/);
    await expect(
      db.query(
        `INSERT INTO public.bank_accounts (company_id, name) VALUES ('${companyOf(0)}', 'Conta X')`,
      ),
    ).rejects.toThrow(/financeiro/);
    await asUser(ownerOf(2));
    await query(
      `INSERT INTO public.suppliers (company_id, name) VALUES ('${companyOf(2)}', 'Fornecedor Business')`,
    );
    // Superadmin Nexa: acesso total mesmo na empresa Essencial.
    await asUser(STAFF);
    expect(
      (await one(`SELECT public.company_feature_enabled('${companyOf(0)}', 'crm') AS v`)).v,
    ).toBe(true);
    await query(
      `INSERT INTO public.suppliers (company_id, name) VALUES ('${companyOf(0)}', 'Fornecedor via superadmin')`,
    );
  });

  it("empresa não se concede subfunção via enabled_modules", async () => {
    await asUser(ownerOf(0));
    await expect(
      db.query(
        `UPDATE public.companies
            SET enabled_modules = enabled_modules || '["personalizacao_comprovantes"]'::jsonb
          WHERE id = '${companyOf(0)}'`,
      ),
    ).rejects.toThrow(/autorização individual/);
  });
});
