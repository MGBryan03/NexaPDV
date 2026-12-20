import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildThermalReceiptHtml } from "@/services/receipt.service";
import { DEFAULT_RECEIPT_SETTINGS } from "@/repositories/receipt.repository";

const src = (path: string) => readFileSync(path, "utf8");
const settings = { company_id: "company-1", ...DEFAULT_RECEIPT_SETTINGS };
const basePayload = {
  receiptNumber: 701,
  items: [{ name: "Produto", qty: 1, price: 12 }],
  subtotal: 12,
  total: 12,
  method: "dinheiro",
  amountPaid: 12,
  change: 0,
};

describe("Cliente opcional no fechamento (todos os planos)", () => {
  it("campos de nome, contato e endereço ficam no PaymentModal sem gate de CRM", () => {
    const modal = src("src/features/pdv/PaymentModal.tsx");
    expect(modal).toContain("Cliente (opcional)");
    expect(modal).toContain('placeholder="Nome do cliente"');
    expect(modal).toContain('placeholder="Contato / WhatsApp"');
    expect(modal).toContain('placeholder="Endereço"');
    // O bloco do cliente não pode voltar a ficar atrás do CRM
    // (Business+): o Essencial do Naldo precisa identificar o cliente.
    const customerBlock = modal.slice(modal.indexOf("Cliente (opcional)"));
    expect(customerBlock.slice(0, 400)).not.toContain("crmAccess &&");
  });

  it("tela de passar produtos não pede mais o nome do cliente", () => {
    const pdv = src("src/routes/_authenticated/pdv.tsx");
    expect(pdv).not.toContain('placeholder="Nome do cliente (opcional)"');
    expect(pdv).not.toContain("customerRef");
    // F10 abre o fechamento focando o cliente.
    expect(pdv).toContain("openPaymentModal(true)");
  });

  it("comprovante mostra só os campos preenchidos, alinhados", () => {
    const html = buildThermalReceiptHtml(
      {
        ...basePayload,
        customerName: "  Maria Silva ",
        customerPhone: " (11) 99999-0000 ",
        customerAddress: " Rua A, 10 ",
      },
      settings,
    );
    expect(html).toContain("Cliente: <strong>MARIA SILVA</strong>");
    expect(html).toContain("Tel: (11) 99999-0000");
    expect(html).toContain("Endereço: RUA A, 10");
  });

  it("campo vazio ou só espaços não aparece na impressão", () => {
    const html = buildThermalReceiptHtml(
      { ...basePayload, customerName: "   ", customerPhone: "", customerAddress: undefined },
      settings,
    );
    expect(html).not.toContain("Cliente:");
    expect(html).not.toContain("Endereço:");

    const onlyName = buildThermalReceiptHtml(
      { ...basePayload, customerName: "João", customerPhone: "  ", customerAddress: "" },
      settings,
    );
    expect(onlyName).toContain("Cliente: <strong>JOÃO</strong>");
    expect(onlyName).not.toContain("Tel:");
    expect(onlyName).not.toContain("Endereço:");
  });
});
