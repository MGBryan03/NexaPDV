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
    expect(html).toContain("width: min(44mm, calc(100% - 4mm))");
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
    expect(html).toContain("width: min(68mm, calc(100% - 4mm))");
  });

  it("comprovante de caixa imprime só o cupom, forte e em 44mm", () => {
    const receipt = src("src/components/Receipt.tsx");
    const styles = src("src/styles.css");
    expect(receipt).toContain('width: "min(44mm, calc(100% - 4mm))"');
    expect(receipt).toContain("fontWeight: 700");
    expect(receipt).not.toContain("#333");
    expect(receipt).not.toContain("#444");
    expect(styles).toContain("body:has(.receipt-print)");
    expect(styles).toContain("size: 58mm auto");
  });

  it("DANFE térmico e impressão silenciosa sem margem/escala do driver", () => {
    const fiscal = src("src/services/fiscal.service.ts");
    const electron = src("electron/main.cjs");
    expect(fiscal).toContain("min(44mm, calc(100% - 4mm))");
    expect(fiscal).toContain("print-color-adjust: exact");
    expect(electron).toContain('margins: { marginType: "none" }');
    expect(electron).toContain("scaleFactor: 100");
  });
});

describe("Auto-ajuste POS58 — nunca come o lado esquerdo (foto Naldo 21/12 #000704)", () => {
  it("página em 100% e cupom centralizado com respiro dos dois lados", () => {
    const html = buildThermalReceiptHtml(payload, settings58);
    // Causa do corte: html/body em 44mm anulavam o margin:auto e o
    // cupom nascia na borda esquerda, fora da cabeça térmica.
    expect(html).toContain("html, body { width: 100%");
    expect(html).not.toContain("html, body { width: 44mm");
    expect(html).toContain("justify-content: center");
    expect(html).toContain('<main class="receipt">');
    expect(html).toContain("margin: 0 auto");
    // Fonte escala com a largura real da página em vez de cortar.
    expect(html).toContain("clamp(8.5px, 5vw, 11px)");
    expect(html).toContain("Subtotal");
    expect(html).toContain("TOTAL");
    expect(html).toContain("Pagamento");
  });

  it("80mm centraliza igual, teto 68mm, sem regressão", () => {
    const html = buildThermalReceiptHtml(payload, settings80);
    expect(html).toContain("html, body { width: 100%");
    expect(html).toContain("width: min(68mm, calc(100% - 4mm))");
    expect(html).toContain("clamp(9.5px, 4.2vw, 12.5px)");
  });

  it("iframe de impressão nasce na largura do papel, nunca 0", () => {
    const svc = src("src/services/receipt.service.ts");
    expect(svc).toContain('iframe.style.width = settings.paper_width === "58mm" ? "58mm" : "80mm"');
    expect(svc).not.toContain('iframe.style.width = "0"');
  });

  it("caixa/sangria centraliza sem transform que desloca", () => {
    const styles = src("src/styles.css");
    expect(styles).not.toContain("translateX(-50%)");
    expect(styles).toContain("width: min(44mm, calc(100% - 4mm)) !important");
  });
});
