import { describe, expect, it } from "vitest";
import { addProductToCart, calculateCartTotals, updateCartItemQty } from "@/services/pdv.service";
import { formatSaleSummary } from "@/services/sales.service";
import { finalizeSaleSchema, processRefundSchema } from "@/schemas/pdv.schema";
import { formatAppError } from "@/utils/errors";
import type { Product, Sale } from "@/types/database";

const mockBeer: Product = {
  id: "11111111-1111-4111-8111-111111111111",
  company_id: "22222222-2222-4222-8222-222222222222",
  name: "Cerveja Lata 350ml",
  category: "Bebidas",
  barcode: "7891234567890",
  price: 6.0,
  cost: 3.5,
  stock: 2,
  min_stock: 5,
  active: true,
};

describe("Regras Comerciais do PDV", () => {
  it("adiciona produtos ao carrinho e bloqueia quando ultrapassa o estoque", () => {
    let cart = addProductToCart([], mockBeer);
    cart = addProductToCart(cart, mockBeer);
    expect(cart[0]?.qty).toBe(2);

    expect(() => addProductToCart(cart, mockBeer)).toThrow(/Estoque insuficiente/i);
  });

  it("atualiza quantidade e remove item quando quantidade chega a zero", () => {
    let cart = addProductToCart([], mockBeer);
    expect(() => updateCartItemQty(cart, mockBeer.id, 5)).toThrow(/Estoque insuficiente/i);

    cart = updateCartItemQty(cart, mockBeer.id, 0);
    expect(cart).toHaveLength(0);
  });

  it("calcula subtotal, desconto limitado ao subtotal, total e troco em dinheiro", () => {
    const cart = [{ id: mockBeer.id, name: mockBeer.name, price: 6.0, qty: 3, stock: 10 }];
    const totals = calculateCartTotals(cart, "3,00", "dinheiro", "20,00");

    expect(totals.subtotal).toBe(18);
    expect(totals.discount).toBe(3);
    expect(totals.total).toBe(15);
    expect(totals.amountPaid).toBe(20);
    expect(totals.change).toBe(5);
  });

  it("não permite desconto maior que o subtotal da venda", () => {
    const cart = [{ id: mockBeer.id, name: mockBeer.name, price: 10.0, qty: 1, stock: 5 }];
    const totals = calculateCartTotals(cart, "50,00", "pix", "");

    expect(totals.discount).toBe(10);
    expect(totals.total).toBe(0);
    expect(totals.change).toBe(0);
  });
});

describe("Validações de Venda e Estorno (Schemas)", () => {
  it("bloqueia venda em dinheiro com valor pago menor que o total", () => {
    const result = finalizeSaleSchema.safeParse({
      items: [{ product_id: mockBeer.id, quantity: 2 }],
      payment: "dinheiro",
      amountPaid: 10,
      discount: 0,
      total: 12,
    });

    expect(result.success).toBe(false);
  });

  it("exige motivo e PIN numérico válido para autorizar estorno", () => {
    const invalidPin = processRefundSchema.safeParse({
      saleId: "33333333-3333-4333-8333-333333333333",
      mode: "integral",
      reason: "Cliente desistiu",
      managerPin: "abc",
      returnToStock: true,
      items: null,
    });
    expect(invalidPin.success).toBe(false);

    const validRefund = processRefundSchema.safeParse({
      saleId: "33333333-3333-4333-8333-333333333333",
      mode: "integral",
      reason: "Cliente desistiu",
      managerPin: "5588",
      returnToStock: true,
      items: null,
    });
    expect(validRefund.success).toBe(true);
  });
});

describe("Resumo Líquido de Vendas e Padronização de Erros", () => {
  it("calcula corretamente o valor devolvido e o saldo líquido de uma venda parcialmente estornada", () => {
    const mockSale: Sale = {
      id: "33333333-3333-4333-8333-333333333333",
      number: 1,
      status: "parcialmente_cancelada",
      created_at: new Date().toISOString(),
      discount: 0,
      total_amount: 12,
      amount_paid: 12,
      payment_method: "dinheiro",
      customer_name: null,
      customer_address: null,
      customer_phone: null,
      sale_items: [
        {
          id: "44444444-4444-4444-8444-444444444444",
          sale_id: "33333333-3333-4333-8333-333333333333",
          product_id: mockBeer.id,
          quantity: 2,
          refunded_qty: 1,
          price: 6,
          products: { name: "Cerveja Lata 350ml" },
        },
      ],
      sale_refunds: [
        {
          id: "55555555-5555-4555-8555-555555555555",
          refund_type: "parcial",
          refunded_amount: 6,
          refund_reason: "Cliente desistiu",
          created_at: new Date().toISOString(),
        },
      ],
    };

    const summary = formatSaleSummary(mockSale);
    expect(summary.total_refunded).toBe(6);
    expect(summary.net_total).toBe(6);
    expect(summary.items_summary).toBe("2x Cerveja Lata 350ml");
  });

  it("padroniza mensagens técnicas de erro para o operador", () => {
    expect(formatAppError({ message: "Failed to fetch" })).toContain("Falha de conexão");
    expect(formatAppError({ message: "permission denied for table x" })).toContain(
      "Permissão negada",
    );
  });
});
