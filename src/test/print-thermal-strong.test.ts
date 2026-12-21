import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildThermalReceiptHtml } from "@/services/receipt.service";
import { DEFAULT_RECEIPT_SETTINGS } from "@/repositories/receipt.repository";

const src = (path: string) => readFileSync(path, "utf8");
const settings58 = {
  company_id: "company-1",
  ...DEFAULT_RECEIPT_SETTINGS,
  paper_width: "58mm" as const,
};
const settings80 = { ...settings58, paper_width: "80mm" as const };
const payload = {
  receiptNumber: 703,
  items: [
    { name: "CAIXA DE SKOL 600ML RETORNAVEL", qty: 2, price: 165 },
    { name: "51", qty: 1, price: 120 },
  ],
  subtotal: 1327.5,
  total: 1327.5,
  method: "pix",
  amountPaid: 1327.5,
  change: 0,
  customerName: "Jailson",
  customerPhone: "(11) 99999-0000",
  customerAddress: "Rua Exemplo, 123",
};

describe("Impressão térmica forte e sem corte (reclamação Naldo 21/12)", () => {
  it("58mm usa área segura de 44mm, negrito preto puro e valores sem quebra", () => {
    const html = buildThermalReceiptHtml(payload, settings58);
    expect(html).toContain("@page { size: 58mm auto; margin: 0; }");
    expect(html).toContain("width: 44mm");
    expect(html).toContain("font-weight: 700");
    expect(html).toContain("color: #000");
    expect(html).toContain("print-color-adjust: exact");
    expect(html).toContain("white-space: nowrap");
    expect(html).not.toContain("Courier New");
    expect(html).toContain("R$");
    expect(html).toContain("1.327,50");
  });

  it("80mm usa área segura de 68mm", () => {
    const html = buildThermalReceiptHtml(payload, settings80);
    expect(html).toContain("@page { size: 80mm auto; margin: 0; }");
    expect(html).toContain("width: 68mm");
  });

  it("comprovante de caixa imprime só o cupom, forte e em 44mm", () => {
    const receipt = src("src/components/Receipt.tsx");
    const styles = src("src/styles.css");
    expect(receipt).toContain('width: "44mm"');
    expect(receipt).toContain("fontWeight: 700");
    expect(receipt).not.toContain("#333");
    expect(receipt).not.toContain("#444");
    expect(styles).toContain("body:has(.receipt-print)");
    expect(styles).toContain("size: 58mm auto");
  });

  it("DANFE térmico e impressão silenciosa sem margem/escala do driver", () => {
    const fiscal = src("src/services/fiscal.service.ts");
    const electron = src("electron/main.cjs");
    expect(fiscal).toContain('"44mm"');
    expect(fiscal).toContain("print-color-adjust: exact");
    expect(electron).toContain('margins: { marginType: "none" }');
    expect(electron).toContain("scaleFactor: 100");
  });
});
