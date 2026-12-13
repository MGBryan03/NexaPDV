import { describe, expect, it } from "vitest";
import { availableStock, canSellQuantity, evaluateStockMovement } from "@/lib/stock-rules";
import { addProductToCart, updateCartItemQty, type CartItem } from "@/services/pdv.service";
import type { Product } from "@/types/database";

describe("38.3 — significado das quantidades", () => {
  it("disponível = físico - reservado - avariado", () => {
    expect(availableStock({ physical: 10, reserved: 8, damaged: 1 })).toBe(1);
    expect(availableStock({ physical: 10 })).toBe(10);
    expect(availableStock({ physical: 5, reserved: 2, damaged: 3 })).toBe(0);
  });

  it("disponível negativo não é truncado: a divergência aparece", () => {
    expect(availableStock({ physical: 0, reserved: 8 })).toBe(-8);
  });

  it("reserva online impede a venda presencial da mesma unidade", () => {
    // Físico 10 com reserva online de 8: o PDV só pode vender 2.
    const quantities = { physical: 10, reserved: 8 };
    expect(canSellQuantity(quantities, 2)).toBe(true);
    expect(canSellQuantity(quantities, 3)).toBe(false);
    expect(canSellQuantity(quantities, 10)).toBe(false);
  });

  it("avariado sai do disponível sem sair do físico", () => {
    const result = evaluateStockMovement(
      { physical: 10, reserved: 0, damaged: 0 },
      { physicalDelta: 0, damagedDelta: 3 },
    );
    expect(result.allowed).toBe(true);
    expect(result.physicalAfter).toBe(10);
    expect(result.damagedAfter).toBe(3);
    expect(result.availableAfter).toBe(7);
  });

  it("devolução avariada volta ao físico como avariado, não ao disponível", () => {
    const result = evaluateStockMovement(
      { physical: 7, reserved: 0, damaged: 0 },
      { physicalDelta: 2, damagedDelta: 2 },
    );
    expect(result.allowed).toBe(true);
    expect(result.physicalAfter).toBe(9);
    expect(result.availableAfter).toBe(7);
  });
});

describe("38.4 — política de estoque negativo", () => {
  it("rejeita venda acima do disponível mesmo havendo físico", () => {
    const result = evaluateStockMovement(
      { physical: 10, reserved: 8, damaged: 0 },
      { physicalDelta: -3 },
    );
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain("Estoque insuficiente");
  });

  it("rejeita reserva acima do disponível", () => {
    const result = evaluateStockMovement(
      { physical: 5, reserved: 4, damaged: 0 },
      { physicalDelta: 0, reservedDelta: 2 },
    );
    expect(result.allowed).toBe(false);
  });

  it("confirmar reserva baixa o físico e libera o reservado sem mudar o disponível", () => {
    const result = evaluateStockMovement(
      { physical: 10, reserved: 8, damaged: 0 },
      { physicalDelta: -8, reservedDelta: -8 },
    );
    expect(result.allowed).toBe(true);
    expect(result.availableBefore).toBe(2);
    expect(result.availableAfter).toBe(2);
  });

  it("liberar reserva devolve a unidade ao disponível", () => {
    const result = evaluateStockMovement(
      { physical: 10, reserved: 8, damaged: 0 },
      { physicalDelta: 0, reservedDelta: -8 },
    );
    expect(result.allowed).toBe(true);
    expect(result.availableAfter).toBe(10);
  });

  it("offline: não rejeita nem trunca — registra a divergência quantificada", () => {
    const result = evaluateStockMovement(
      { physical: 3, reserved: 0, damaged: 0 },
      { physicalDelta: -10, allowNegative: true },
    );
    expect(result.allowed).toBe(true);
    expect(result.physicalAfter).toBe(-7);
    expect(result.divergenceQuantity).toBe(7);
  });

  it("offline sobre divergência antiga quantifica só o incremento", () => {
    const result = evaluateStockMovement(
      { physical: -2, reserved: 0, damaged: 0 },
      { physicalDelta: -3, allowNegative: true },
    );
    expect(result.allowed).toBe(true);
    expect(result.divergenceQuantity).toBe(3);
  });

  it("entrada que reduz divergência antiga é aceita sem exceção", () => {
    const result = evaluateStockMovement(
      { physical: -7, reserved: 0, damaged: 0 },
      { physicalDelta: 5 },
    );
    expect(result.allowed).toBe(true);
    expect(result.availableAfter).toBe(-2);
    expect(result.divergenceQuantity).toBe(0);
  });

  it("saída que piora divergência antiga continua rejeitada", () => {
    const result = evaluateStockMovement(
      { physical: -2, reserved: 0, damaged: 0 },
      { physicalDelta: -1 },
    );
    expect(result.allowed).toBe(false);
  });

  it("reservado/avariado nunca ficam negativos", () => {
    expect(
      evaluateStockMovement({ physical: 10, reserved: 1 }, { physicalDelta: 0, reservedDelta: -2 })
        .allowed,
    ).toBe(false);
    expect(
      evaluateStockMovement({ physical: 10, damaged: 1 }, { physicalDelta: 0, damagedDelta: -2 })
        .allowed,
    ).toBe(false);
  });
});

describe("38.3 — PDV valida contra o disponível, não contra o físico", () => {
  const product = {
    id: "p1",
    company_id: "c1",
    name: "Produto",
    category: "Geral",
    barcode: null,
    price: 10,
    cost: 5,
    stock: 10,
    reserved_stock: 8,
    damaged_stock: 0,
    min_stock: 0,
    active: true,
  } as Product;

  it("carrinho guarda o disponível e bloqueia além dele", () => {
    let cart: CartItem[] = [];
    cart = addProductToCart(cart, product);
    cart = addProductToCart(cart, product);
    expect(cart[0].stock).toBe(2);
    expect(cart[0].qty).toBe(2);
    expect(() => addProductToCart(cart, product)).toThrow(/Estoque insuficiente/);
    expect(() => updateCartItemQty(cart, "p1", 3)).toThrow(/Estoque insuficiente/);
  });
});
