import { describe, expect, it } from "vitest";
import { parseImportMoney, parseProductCsv } from "@/lib/import-validation";

describe("Fase 40.11 — importação validada com prévia", () => {
  it("preserva zeros iniciais do código de barras e preço pt-BR", () => {
    const preview = parseProductCsv(
      "nome;sku;codigo_barras;preco_venda;preco_custo;estoque\n" +
        "Café 500g;CAF-1;007891000001011;1.234,56;700,00;10",
    );
    expect(preview.hasErrors).toBe(false);
    expect(preview.rows[0].barcode).toBe("007891000001011");
    expect(preview.rows[0].price).toBe(1234.56);
    expect(parseImportMoney("1234.56")).toBe(1234.56);
    expect(parseImportMoney("abc")).toBeNaN();
  });

  it("duplicidade e conflito com cadastro bloqueiam sem sobrescrever", () => {
    const preview = parseProductCsv(
      "nome;sku;codigo_barras;preco_venda\n" +
        "Produto A;SKU-1;7891000001011;10,00\n" +
        "Produto B;sku-1;7891000001011;12,00",
      { skus: ["SKU-9"], barcodes: [] },
    );
    expect(preview.hasErrors).toBe(true);
    expect(preview.issues.filter((i) => i.severity === "erro").length).toBeGreaterThanOrEqual(2);

    const conflict = parseProductCsv("nome;sku;preco_venda\nProduto C;SKU-9;9,90", {
      skus: ["sku-9"],
    });
    expect(conflict.hasErrors).toBe(true);
  });

  it("custo ausente é aviso identificado, não inventado", () => {
    const preview = parseProductCsv("nome;preco_venda;estoque\nProduto Sem Custo;5,50;3");
    expect(preview.hasErrors).toBe(false);
    expect(preview.rows[0].cost).toBeNull();
    expect(preview.issues.some((i) => i.field === "custo" && i.severity === "aviso")).toBe(true);
  });

  it("preço inválido e estoque negativo são erros de prévia", () => {
    const preview = parseProductCsv("nome;preco_venda;estoque\nProduto X;grátis;-2");
    expect(preview.hasErrors).toBe(true);
  });
});
