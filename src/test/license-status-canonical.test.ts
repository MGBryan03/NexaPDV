// @vitest-environment node
/**
 * Status de licença canônico (16/12/2026, print do Miguel):
 * Superadmin mostrava formulário "Ativo" e badge "Pendente" para a
 * mesma empresa. Causa: status bruto fora do enum de 4 do front
 * (banco reconhece trialing + aliases; coluna sem CHECK) caía no
 * fallback Pendente da lista e o <select> sem opção exibia "Ativo".
 *
 * Cobertura: máquina de estados completa espelhando
 * get_company_license_state, contadores exaustivos, varredura das
 * telas (superadmin/minha-assinatura sem derivação local) e a
 * migration em PGlite com todas as migrations.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  normalizeSubscriptionStatus,
  resolveInvoiceDisplay,
  resolveLicenseState,
  resolvePlanCardState,
  summarizeLicenseStates,
} from "@/lib/subscription-state";

const NOW = new Date("2026-12-16T12:00:00-03:00");
const FUTURE = "2026-12-20T12:00:00-03:00";
const PAST = "2026-12-14T12:00:00-03:00"; // dentro da tolerância de 5 dias
const PAST_BEYOND_GRACE = "2026-12-01T12:00:00-03:00";

describe("máquina canônica — status bruto x vencimento/trial/tolerância", () => {
  it.each([
    // [input, effective, canWrite, label]
    [{ status: "active" }, "active", true, "Ativo"],
    [{ status: "active", expires_at: FUTURE }, "active", true, "Ativo"],
    [{ status: "ativo", expires_at: FUTURE }, "active", true, "Ativo"],
    [{ status: " ACTIVE " }, "active", true, "Ativo"],
    [{ status: "active", expires_at: PAST }, "grace_period", true, "Em tolerância"],
    [{ status: "active", expires_at: PAST_BEYOND_GRACE }, "expired", false, "Vencido"],
    [
      { status: "active", expires_at: PAST_BEYOND_GRACE, grace_until: FUTURE },
      "grace_period",
      true,
      "Em tolerância",
    ],
    [{ status: "active", expires_at: PAST, grace_until: PAST }, "expired", false, "Vencido"],
    [
      { status: "active", expires_at: PAST, grace_period_days: 10 },
      "grace_period",
      true,
      "Em tolerância",
    ],
    [{ status: "past_due" }, "grace_period", true, "Em tolerância"],
    [{ status: "past_due", expires_at: PAST_BEYOND_GRACE }, "expired", false, "Vencido"],
    [{ status: "trialing", trial_ends_at: FUTURE }, "trialing", true, "Em avaliação"],
    [{ status: "trialing" }, "trialing", true, "Em avaliação"],
    [
      { status: "trialing", trial_ends_at: PAST, expires_at: PAST },
      "grace_period",
      true,
      "Em tolerância",
    ],
    [
      { status: "trialing", trial_ends_at: PAST, expires_at: PAST_BEYOND_GRACE },
      "expired",
      false,
      "Vencido",
    ],
    [{ status: "pending_activation" }, "pending_activation", true, "Aguardando ativação"],
    [
      { status: "pending_activation", expires_at: FUTURE },
      "pending_activation",
      true,
      "Aguardando ativação",
    ],
    [{ status: "pending_activation", expires_at: PAST }, "expired", false, "Vencido"],
    [{ status: "suspended" }, "suspended", false, "Suspenso"],
    [{ status: "suspenso" }, "suspended", false, "Suspenso"],
    [{ status: "bloqueado" }, "suspended", false, "Suspenso"],
    [{ status: "cancelado" }, "suspended", false, "Suspenso"],
    [{ status: "inativo" }, "suspended", false, "Suspenso"],
    // Suspensão vence vencimento futuro (precedência do SQL).
    [{ status: "suspended", expires_at: FUTURE }, "suspended", false, "Suspenso"],
  ] as const)("%o => %s", (input, effective, canWrite, label) => {
    const state = resolveLicenseState(input, NOW);
    expect(state.effective).toBe(effective);
    expect(state.canWrite).toBe(canWrite);
    expect(state.label).toBe(label);
    expect(state.isVigente).toBe(
      effective === "active" || effective === "trialing" || effective === "grace_period",
    );
  });

  it("desconhecido/vazio/ausente não mascara: unknown, sem escrita, divergência explícita", () => {
    for (const raw of ["legado_x", "", null, undefined]) {
      const state = resolveLicenseState({ status: raw }, NOW);
      expect(state.effective).toBe("unknown");
      expect(state.canWrite).toBe(false);
      expect(state.isVigente).toBe(false);
      expect(state.label).toContain("Status desconhecido");
      expect(state.label).not.toBe("Pendente");
      expect(state.label).not.toBe("Ativo");
      expect(state.divergence).toContain("fora do conjunto canônico");
      expect(normalizeSubscriptionStatus(raw)).toBeNull();
    }
    expect(resolveLicenseState(null, NOW).effective).toBe("unknown");
  });

  it("caso do print: fora do enum antigo, badge e formulário derivam do mesmo estado", () => {
    // Empresa Pro sem vencimento, como no print. Qualquer status fora
    // dos 4 antigos produz UM rótulo canônico (nunca Ativo x Pendente).
    for (const raw of ["trialing", "legado_x", "ativo", "suspenso"]) {
      const state = resolveLicenseState({ status: raw, expires_at: null }, NOW);
      const formValue = state.normalizedStatus ?? state.rawStatus;
      // O valor do <select> sempre existe como opção (editável ou
      // preservada), então o navegador nunca exibe a 1ª opção.
      expect(formValue).not.toBe("");
      if (raw === "trialing") expect(state.label).toBe("Em avaliação");
      if (raw === "legado_x") expect(state.label).toContain("desconhecido");
    }
  });

  it("divergência bruto x efetivo é sinalizada, não escondida", () => {
    expect(
      resolveLicenseState({ status: "active", expires_at: PAST_BEYOND_GRACE }, NOW).divergence,
    ).toContain("expired");
    expect(resolveLicenseState({ status: "ativo" }, NOW).divergence).toContain("alias");
    expect(
      resolveLicenseState({ status: "active", expires_at: FUTURE }, NOW).divergence,
    ).toBeNull();
    expect(resolveLicenseState({ status: "pending_activation" }, NOW).divergence).toBeNull();
  });

  it("contadores exaustivos: soma dos baldes = total, nada some", () => {
    const rows = [
      { status: "active" },
      { status: "trialing", trial_ends_at: FUTURE },
      { status: "pending_activation" },
      { status: "past_due" },
      { status: "suspended" },
      { status: "active", expires_at: PAST_BEYOND_GRACE },
      { status: "legado_x" },
    ];
    const stats = summarizeLicenseStates(rows, NOW);
    expect(stats).toEqual({ total: 7, active: 2, pending: 1, suspendedOrPastDue: 4 });
    expect(stats.active + stats.pending + stats.suspendedOrPastDue).toBe(stats.total);
  });
});

describe("fatura/card derivam da mesma máquina", () => {
  it("trialing/tolerância vigente: fatura do mesmo plano é renovação, card não diz Ativo", () => {
    const trialing = { plan_code: "pro", status: "trialing", trial_ends_at: FUTURE };
    const invoice = { plan_code: "pro", status: "pending" };
    expect(resolveInvoiceDisplay({ subscription: trialing, invoice, now: NOW }).kind).toBe(
      "renewal",
    );
    expect(
      resolvePlanCardState({
        subscription: trialing,
        invoices: [invoice],
        planCode: "pro",
        now: NOW,
      }).label,
    ).toBe("Plano Atual — Em avaliação");

    const grace = { plan_code: "pro", status: "past_due", expires_at: FUTURE };
    expect(
      resolvePlanCardState({ subscription: grace, invoices: [invoice], planCode: "pro", now: NOW })
        .label,
    ).toBe("Plano Atual — Em tolerância");
  });

  it("status de fatura desconhecido não vira pago", () => {
    const display = resolveInvoiceDisplay({
      subscription: { plan_code: "pro", status: "active" },
      invoice: { plan_code: "pro", status: "legado_y" },
      now: NOW,
    });
    expect(display.kind).toBe("unknown");
    expect(display.showPix).toBe(false);
    expect(display.badgeLabel).toBe("legado_y");
  });

  it("alias suspenso: fatura pendente é reativação", () => {
    const display = resolveInvoiceDisplay({
      subscription: { plan_code: "pro", status: "suspenso" },
      invoice: { plan_code: "pro", status: "pending" },
      now: NOW,
    });
    expect(display.kind).toBe("activation");
    expect(display.pixTitle).toContain("reativar");
  });
});

describe("varredura das telas — sem derivação local de status", () => {
  const read = (f: string) => readFileSync(f, "utf8");

  it("superadmin: badge/filtro/contadores/formulário via resolveLicenseState", () => {
    const src = read("src/routes/_authenticated/superadmin.tsx");
    expect(src).toContain("resolveLicenseState(c)");
    expect(src).toContain("summarizeLicenseStates(companies.filter((c) => !c.is_demo))");
    expect(src).toContain("resolveLicenseState(c).effective !== statusFilter");
    expect(src).toContain("Alterações não salvas");
    expect(src).not.toContain("STATUS_BADGE");
    expect(src).not.toContain('c.status === "active"');
    expect(src).not.toContain('value="pending_activation">Pendente');
  });

  it("minha-assinatura: badge/banners via estado efetivo", () => {
    const src = read("src/routes/_authenticated/minha-assinatura.tsx");
    expect(src).toContain("resolveLicenseState(sub)");
    expect(src).toContain('license?.effective === "grace_period"');
    expect(src).not.toContain('sub.status === "past_due"');
    expect(src).not.toContain('sub.status === "active" ? "Ativa"');
  });

  it("service recusa gravar status fora do canônico", () => {
    const src = read("src/services/superadmin.service.ts");
    expect(src).toContain("normalizeSubscriptionStatus(params.status)");
    expect(src).toContain("trial_ends_at");
  });
});

// Banco: PGlite com TODAS as migrations (isolado, descartável).
const MIGRATIONS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../supabase/migrations",
);
type Row = Record<string, unknown>;
let db: PGlite;
const query = async (sql: string): Promise<Row[]> => (await db.query(sql)).rows as Row[];
const STAFF = "99999999-9999-4999-8999-222222222229";
const COMPANY = "11111111-1111-4111-8111-222222222229";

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
  expect(files).toContain("202612160003_license_status_canonical.sql");
  for (const file of files) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"));
  }
  await db.exec(`
    SELECT set_config('test.uid', '', false);
    SELECT set_config('test.role', 'service_role', false);
    INSERT INTO auth.users (id, email) VALUES ('${STAFF}', 'staff@nexa.local');
    INSERT INTO public.platform_staff (user_id, platform_role, active)
    VALUES ('${STAFF}', 'nexa_admin', true);
    INSERT INTO public.companies (id, name, timezone)
    VALUES ('${COMPANY}', 'Estabelecimento Homologacao E2E', 'America/Sao_Paulo');
    INSERT INTO public.saas_subscriptions (company_id, plan_code, status, trial_ends_at, grace_until)
    VALUES ('${COMPANY}', 'pro', 'trialing', now() + interval '7 days', now() + interval '12 days');
    SELECT set_config('test.uid', '${STAFF}', false);
    SELECT set_config('test.role', 'authenticated', false);
  `);
}, 180_000);

afterAll(async () => {
  await db.close();
});

describe("migration 202612160003 — banco", () => {
  it("overview devolve trial/grace para derivar o efetivo igual ao banco", async () => {
    const rows = await query(`SELECT public.superadmin_get_overview() AS r`);
    const overview = rows[0].r as { companies: Array<Record<string, unknown>> };
    const company = overview.companies.find((c) => c.id === COMPANY);
    expect(company?.status).toBe("trialing");
    expect(company?.trial_ends_at).toBeTruthy();
    expect(company?.grace_until).toBeTruthy();
    expect(company).toHaveProperty("grace_period_days");
  });

  it("CHECK recusa status desconhecido em escrita nova; trialing é canônico", async () => {
    await expect(
      db.exec(
        `UPDATE public.saas_subscriptions SET status = 'legado_x' WHERE company_id = '${COMPANY}'`,
      ),
    ).rejects.toThrow();
    const rows = await query(
      `SELECT status FROM public.saas_subscriptions WHERE company_id = '${COMPANY}'`,
    );
    expect(rows[0].status).toBe("trialing");
  });

  it("RPC de escrita recusa desconhecido e aceita canônico", async () => {
    await expect(
      query(
        `SELECT public.superadmin_update_subscription('${COMPANY}', 'legado_x', 'pro', NULL, '', 'justificativa de teste')`,
      ),
    ).rejects.toThrow(/canônico/);
    await query(
      `SELECT public.superadmin_update_subscription('${COMPANY}', 'pending_activation', 'pro', NULL, '', 'justificativa de teste')`,
    );
    const rows = await query(
      `SELECT status FROM public.saas_subscriptions WHERE company_id = '${COMPANY}'`,
    );
    expect(rows[0].status).toBe("pending_activation");
  });
});
