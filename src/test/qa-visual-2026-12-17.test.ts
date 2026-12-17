import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { APP_VERSION } from "@/lib/app-version";
import { isMeaningfulJustification } from "@/lib/justification";
import { dashboardCoreFromIndicators, type CommercialIndicators } from "@/lib/reporting-rules";
import { decimalBR, formatCnpjBR, formatCpfBR, formatPhoneBR } from "@/utils/format";

describe("QA visual 17/12/2026", () => {
  it("versão exibida é a do package.json", () => {
    const pkg = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
    expect(APP_VERSION).toBe(pkg.version);
  });

  it("justificativa repetida/sem palavras é recusada", () => {
    expect(isMeaningfulJustification("1111111111")).toBe(false);
    expect(isMeaningfulJustification("0000000000")).toBe(false);
    expect(isMeaningfulJustification("ok")).toBe(false);
    expect(isMeaningfulJustification("Pagamento conferido no extrato")).toBe(true);
  });

  it("máscaras PT-BR", () => {
    expect(formatPhoneBR("5511960292454")).toBe("(11) 96029-2454");
    expect(formatPhoneBR("1133334444")).toBe("(11) 3333-4444");
    expect(formatCpfBR("12345678901")).toBe("123.456.789-01");
    expect(formatCnpjBR("12345678000199")).toBe("12.345.678/0001-99");
    expect(decimalBR(159.9)).toBe("159,90");
  });

  it("delta com anterior zero não vira +100%", () => {
    const base = {
      net_revenue: 120,
      gross_profit: 40,
      margin_pct: 0,
      markup_pct: 0,
      sales_count: 3,
      avg_ticket: 40,
      previous: { net_revenue: 0, gross_profit: 0, sales_count: 0, avg_ticket: 0 },
    } as unknown as CommercialIndicators;
    const core = dashboardCoreFromIndicators(base);
    expect(core.revenueDeltaPct).toBeNull();
    expect(core.grossProfitDeltaPct).toBeNull();
    expect(core.avgTicketDeltaPct).toBeNull();
  });

  it("fechamento cego não revela esperado na tela e movimento de outro caixa é bloqueado", () => {
    const caixa = readFileSync("src/routes/_authenticated/caixa.tsx", "utf8");
    expect(caixa).toContain("session.blind_closing ? (");
    expect(caixa).not.toContain("session.blind_closing && !canViewProfits");
    expect(caixa).toContain("disabled={!canOperateMovement}");
    const pdv = readFileSync("src/routes/_authenticated/pdv.tsx", "utf8");
    expect(pdv).toContain("Caixa aberto por outro operador");
  });
});

describe("QA 17/12 — P0 da virada (implantação)", () => {
  it("script 20 semeia contadores, cupom, categorias e líquido", () => {
    const sql = readFileSync("supabase/implantacao-oficial/20-dados-bar-do-naldo.sql", "utf8");
    expect(sql).toContain("insert into public.company_sale_counters");
    expect(sql).toContain("next_receipt_number");
    expect(sql).toContain("insert into public.product_categories");
    expect(sql).toContain("card_fee_amount, net_amount");
    const rec = readFileSync("supabase/implantacao-oficial/40-reconciliacao.sql", "utf8");
    expect(rec).toContain("proximo_numero_venda");
    expect(rec).toContain("pagamentos_sem_liquido");
  });
});
