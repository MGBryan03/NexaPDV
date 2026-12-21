import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildThermalReceiptHtml } from "@/services/receipt.service";
import { DEFAULT_RECEIPT_SETTINGS } from "@/repositories/receipt.repository";

const src = (path: string) => readFileSync(path, "utf8");
const settings58 = {
  company_id: "company-1",
  ...DEFAULT_RECEIPT_SETTINGS,
  paper_width: "58mm" as const,
  logo_url: "https://example.com/logo.png",
  show_barcode: true,
};
const settings80 = { ...settings58, paper_width: "80mm" as const };
const payload = {
  receiptNumber: 704,
  isSecondCopy: true,
  items: [
    { name: "CAIXA DE SKOL 600ML RETORNAVEL", qty: 2, price: 165 },
    { name: "51", qty: 1, price: 120 },
  ],
  subtotal: 450,
  total: 450,
  method: "cash",
  amountPaid: 450,
  change: 0,
  customerName: "Jailson",
  customerPhone: "(11) 99999-0000",
  customerAddress: "Rua Exemplo, 123",
};

describe("Impressão POS58 simples após lixo gráfico (Naldo 21/12 12:44)", () => {
  it("58mm é texto puro: sem logo, barcode, script ou unidades de container/viewport", () => {
    const html = buildThermalReceiptHtml(payload, settings58);
    expect(html).toContain('<meta charset="UTF-8" />');
    expect(html).toContain("@page { size: 58mm auto; margin: 0; }");
    expect(html).toContain("width: 38mm");
    expect(html).toContain("margin: 0 0 0 7mm");
    expect(html).toContain("font-size: 10px");
    expect(html).toContain("font-weight: 700");
    expect(html).toContain("color: #000");
    expect(html).toContain('<table class="row"><tr><td class="label">Subtotal</td>');
    expect(html).toContain('<td class="label">TOTAL</td>');
    expect(html).toContain('<td class="label">Pagamento</td>');
    expect(html).toContain('<td class="label">Valor pago</td>');
    expect(html).toContain('<td class="label">Troco</td>');
    expect(html).toContain("CAIXA DE SKOL 600ML RETORNAVEL");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<svg");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("cqw");
    expect(html).not.toContain("container-type");
    expect(html).not.toContain("print-stage");
    expect(html).not.toContain("Courier New");
  });

  it("80mm mantém 62mm deslocados 6mm e pode usar logo/barcode", () => {
    const html = buildThermalReceiptHtml(payload, settings80);
    expect(html).toContain("@page { size: 80mm auto; margin: 0; }");
    expect(html).toContain("width: 62mm");
    expect(html).toContain("margin: 0 0 0 6mm");
    expect(html).toContain("<img");
    expect(html).toContain("<svg");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("cqw");
  });

  it("caixa/sangria usa tabela simples, 38mm e left 7mm sem transform", () => {
    const receipt = src("src/components/Receipt.tsx");
    const styles = src("src/styles.css");
    expect(receipt).toContain('width: "38mm"');
    expect(receipt).toContain('tableLayout: "fixed"');
    expect(receipt).not.toContain("gridTemplateColumns");
    expect(styles).toContain("left: 7mm");
    expect(styles).toContain("width: 38mm !important");
    expect(styles).not.toContain("translateX(-50%)");
  });

  it("DANFE e teste da estação sem ajuste por script/container; QR fora do POS58", () => {
    const fiscal = src("src/services/fiscal.service.ts");
    const panel = src("src/components/DesktopStationPanel.tsx");
    const electron = src("electron/main.cjs");
    expect(fiscal).toContain('is58mm ? "38mm" : "62mm"');
    expect(fiscal).toContain('is58mm ? "7mm" : "6mm"');
    expect(fiscal).toContain('is58mm ? "" : `<div class="qr-box">');
    expect(fiscal).not.toContain("cqw");
    expect(fiscal).not.toContain("container-type");
    expect(fiscal).not.toContain("fitDanfe");
    expect(panel).toContain('width:${is58 ? "38mm" : "62mm"}');
    expect(panel).toContain('margin:0 0 0 ${is58 ? "7mm" : "6mm"}');
    expect(panel).not.toContain("cqw");
    expect(panel).not.toContain("container-type");
    expect(electron).toContain('margins: { marginType: "none" }');
    expect(electron).toContain("scaleFactor: 100");
  });

  it("serviço de impressão não chama script de medição no iframe/PDF", () => {
    const svc = src("src/services/receipt.service.ts");
    expect(svc).not.toContain("__nexaFitReceipt");
    expect(svc).not.toContain("beforeprint");
    expect(svc).toContain('iframe.style.width = resolvePaperWidth(settings) === "58mm" ? "58mm" : "80mm"');
  });
});
