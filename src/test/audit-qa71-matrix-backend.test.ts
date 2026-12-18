// @vitest-environment node
/**
 * QA71 (migration 71): matriz QA backend 4 planos x 5 cargos +
 * superadmin. Prova comportamental em scripts/billing-rev8-real-pg.mjs
 * (PG real, sessões authenticated, 232 checks); aqui guardas estáticas.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const migration = readFileSync(
  path.join(ROOT, "supabase/migrations/202612170003_qa_matrix_backend_locks.sql"),
  "utf8",
);
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

describe("QA71 migration 71 — matriz backend", () => {
  it("contagem derivada dos arquivos = harness/PG (Rev11 5.2)", () => {
    const files = readdirSync(path.join(ROOT, "supabase/migrations")).filter((f) =>
      f.endsWith(".sql"),
    );
    const n = files.length;
    expect(read("supabase/implantacao-oficial/harness-copia.mjs")).toContain(
      `const EXPECTED_MIGRATIONS = ${n};`,
    );
    expect(read("scripts/billing-rev8-real-pg.mjs")).toContain("QA71 C1");
    expect(read("scripts/billing-rev8-real-pg.mjs")).toContain(`migrations = ${n} arquivos`);
  });

  it("C1/C2: cargos/convites sem escalação e caixa sem UPDATE direto", () => {
    expect(migration).toContain("guard_company_role_escalation");
    expect(migration).toContain("Slug, empresa e marca de sistema do cargo são imutáveis");
    expect(migration).toContain("Gerentes só podem convidar operadores");
    expect(migration).toContain(
      "REVOKE INSERT, UPDATE, DELETE ON public.cash_sessions FROM authenticated, anon",
    );
    expect(migration).toContain("guard_cash_session_structural");
  });

  it("A1/A2/A3: plano+cargo em indicadores, terminais e compras", () => {
    expect(migration).toContain("company_feature_enabled_mode(_comp, 'relatorios', 'read')");
    expect(migration).toContain("company_feature_enabled_mode(_comp, 'financeiro', 'read')");
    expect(migration).toContain("qa71_can_view_cost()");
    expect(migration).not.toContain(
      "OR public.has_company_permission('close_cash');\n  RETURN public.commercial_indicators_json",
    );
    expect(migration).toContain('DROP POLICY IF EXISTS "tenant_manage_cash_registers"');
    expect(migration).toContain("confirm_purchase_receipt_payable");
    expect(migration).toContain("ARRAY['can_manage_suppliers']");
  });

  it("A4/M1/M3/M5: escrita direta fechada, segredos server-only, front via RPC", () => {
    expect(migration).toContain("add_customer_credit_tx");
    expect(migration).toContain("add_customer_ledger_entry_tx");
    expect(migration).toContain("guard_customer_balances");
    expect(migration).toContain("guard_integration_plan_update");
    expect(migration).toContain("list_integration_connections_tx");
    expect(migration).toContain(
      "company_feature_enabled_mode(d.company_id, 'nexa_connect', 'operate')",
    );
    expect(read("src/repositories/payments.repository.ts")).toContain(
      'supabase.rpc("add_customer_credit_tx"',
    );
    expect(read("src/services/crm.service.ts")).toContain(
      'supabase.rpc("add_customer_ledger_entry_tx"',
    );
    expect(read("src/services/integrations.service.ts")).toContain(
      'supabase.rpc("save_integration_connection_tx"',
    );
    expect(read("src/services/integrations.service.ts")).not.toContain(
      '.from("integration_connections")\n    .select("*")',
    );
  });
});
