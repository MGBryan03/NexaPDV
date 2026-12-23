// @vitest-environment node
/**
 * Auditoria Revisão 11 §5.1–§5.6 — guardas estruturais.
 * Prova comportamental: scripts/billing-rev8-real-pg.mjs (PG real,
 * 232 checks) e supabase/implantacao-oficial/harness-copia.mjs
 * (primeira venda sobre a cópia do legado migrado).
 */
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (rel: string) => readFileSync(rel, "utf8");
const migration72 = read("supabase/migrations/202612180001_audit_rev11_caixa_sem_indicadores.sql");
const harness = read("supabase/implantacao-oficial/harness-copia.mjs");
const resposta = read("docs/AUDITORIA_REV11_RESPOSTA.md");

describe("Rev11 §5.4 Caixa sem indicadores gerenciais (migration 72)", () => {
  it("gate de indicadores/relatórios exige qa71_can_view_cost", () => {
    expect(migration72).toContain("qa71_reports_access");
    expect(migration72).toContain("get_commercial_indicators");
    expect(migration72).not.toContain(
      "qa71_actor_flag('can_sell')\n          OR public.qa71_can_view_cost()\n          OR public.qa71_actor_flag('close_cash')",
    );
    // CRM Business+ preservado p/ atendimento, custo mascarado.
    expect(migration72).toContain("qa71_crm_facts_access");
    expect(migration72).toContain("company_feature_enabled_mode(_company_id, 'crm', 'read')");
  });

  it("PG real prova caixa negado e cargos permitidos", () => {
    const pg = read("scripts/billing-rev8-real-pg.mjs");
    expect(pg).toContain("Rev11 5.4 dashboard Pro caixa negado");
    expect(pg).toContain("Rev11 5.4 view fatos Business caixa via CRM");
    expect(pg).toContain('!["estoquista", "caixa"].includes(role)');
  });
});

describe("Rev11 §5.2/§5.3 contagem derivada e harness decisivo", () => {
  it("74 arquivos e harness/PG/docs na mesma contagem", () => {
    const n = readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).length;
    expect(n).toBe(74);
    expect(harness).toContain(`const EXPECTED_MIGRATIONS = ${n};`);
  });

  it("harness exige contadores, líquido, categorias e primeira venda", () => {
    for (const label of [
      "Rev11 5.3 proximo numero de venda = maior historico + 1",
      "Rev11 5.3 proximo cupom inicializado",
      "Rev11 5.3 pagamentos historicos com liquido preservado",
      "Rev11 5.3 categorias formais correspondem aos produtos",
      "Rev11 5.3 primeira venda nova registrada com numero continuo",
      "Rev11 5.3 segundo envio da mesma venda sem duplicacao",
      "Rev11 5.3 baixa de estoque correta",
      "Rev11 5.3 comprovante gerado",
      "Rev11 5.3 cancelamento/reversao consistente",
    ]) {
      expect(harness).toContain(label);
    }
  });
});

describe("Rev11 §5.1/§5.5/§5.6 e checklist", () => {
  it("resposta registra dono/status, residuais e pós-virada", () => {
    for (const id of ["A1", "A8", "B1", "B6", "C1", "C10", "D1", "D6"]) {
      expect(resposta).toContain(`| ${id} |`);
    }
    expect(resposta).toContain("Cópia + CI + aprovação são do Miguel");
    expect(resposta).toContain("Não anunciar proteção integral");
    expect(resposta).toContain("confirm_purchase_receipt_payable");
    expect(resposta).toContain("hash do PIN");
    expect(resposta).toContain("Sem PITR");
    expect(resposta).toContain("legado não excluir");
  });
});
