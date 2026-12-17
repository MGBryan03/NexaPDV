// @vitest-environment node
/**
 * QA70 (migration 70, decisão Miguel 17/12 antes da virada): travas de
 * backend do QA visual. Prova comportamental por cargo roda em
 * scripts/billing-rev8-real-pg.mjs (PG real, sessões authenticated);
 * aqui ficam as guardas estáticas contra regressão silenciosa.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const migration = readFileSync(
  path.join(ROOT, "supabase/migrations/202612170002_audit_qa_backend_locks.sql"),
  "utf8",
);
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

describe("QA70 migration 70 — travas de backend", () => {
  it("70 migrations e harness/contagens alinhados", () => {
    const files = readdirSync(path.join(ROOT, "supabase/migrations")).filter((f) =>
      f.endsWith(".sql"),
    );
    expect(files).toHaveLength(70);
    expect(read("supabase/implantacao-oficial/harness-copia.mjs")).toContain(
      "const EXPECTED_MIGRATIONS = 70;",
    );
    expect(read("scripts/billing-rev8-real-pg.mjs")).toContain("QA70 cego aberto");
  });

  it("cego aberto mascara para todos; gaveta alheia sem can_view_profits", () => {
    expect(migration).toContain("cash_summary_mask_blind");
    expect(migration).toContain("'movements', '[]'::jsonb");
    expect(migration).not.toContain(
      "_can_see_expected := NOT COALESCE(_session.blind_closing, false)\n    OR _session.status <> 'open'\n    OR public.has_company_permission('can_view_profits')",
    );
    expect(migration).toContain(
      "AND public.cash_close_mode() <> 'any' THEN\n    RAISE EXCEPTION 'Sem permissão para movimentar o caixa de outro operador.'",
    );
  });

  it("reversão: sessão própria, rate-limit antes do PIN, retorno commitável", () => {
    expect(migration).toContain("check_rate_limit('reverse_sale_pin', 5, 60)");
    expect(migration).toContain("'code', 'INVALID_MANAGER_PIN'");
    expect(migration).toContain("Sessão de caixa pertence a outro operador.");
    expect(migration).toContain("company_manager_pins");
    expect(read("src/repositories/sales.repository.ts")).toContain("result?.ok === false");
    expect(read("src/routes/_authenticated/route.tsx")).not.toContain(
      'select("id, name, manager_pin,',
    );
  });

  it("fiscal só superadmin Nexa e justificativa significativa no banco", () => {
    expect(migration).toContain("módulo fiscal é exclusivo do Administrador Nexa");
    expect(migration).toContain("is_meaningful_justification(v_just, 10)");
    expect(migration).toContain("is_meaningful_justification(_justification, 15)");
    expect(read("src/services/superadmin.service.ts")).toContain(
      "isMeaningfulJustification(params.justification, 10)",
    );
  });
});
