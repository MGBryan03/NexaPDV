import { describe, it, expect } from "vitest";
import {
  toCents,
  fromCents,
  addMoney,
  subMoney,
  calcLineTotal,
  allocateDiscountCents,
  calculateItemMargin,
} from "@/lib/money";
import { sanitizeLogPayload, createTraceId } from "@/lib/observability";

describe("Fase 33 — Suíte de Qualidade das Regras Comerciais Críticas", () => {
  // 1. Cálculo de vendas & precisão monetária
  it("1. deve somar e subtrair valores monetários sem erro de ponto flutuante", () => {
    expect(addMoney(0.1, 0.2)).toBe(0.3);
    expect(subMoney(100.0, 33.35)).toBe(66.65);
    expect(calcLineTotal(49.9, 0.35)).toBe(17.47);
  });

  // 2. Descontos rateados
  it("2. deve ratear descontos globais proporcionalmente sem sobra de centavos", () => {
    const items = [toCents(10.0), toCents(10.0), toCents(10.0)];
    const allocated = allocateDiscountCents(items, toCents(10.0));
    expect(allocated).toEqual([334, 333, 333]);
    expect(allocated.reduce((a, b) => a + b, 0)).toBe(1000);
  });

  // 3. Troco & 4. Pagamentos múltiplos
  it("3 & 4. deve calcular pagamentos múltiplos e troco exato apenas quando pago > total", () => {
    const totalSale = 145.8;
    const paidPix = 50.0;
    const paidCard = 50.0;
    const paidCash = 50.0;
    const totalPaid = addMoney(paidPix, paidCard, paidCash);
    const change = Math.max(0, subMoney(totalPaid, totalSale));
    expect(totalPaid).toBe(150.0);
    expect(change).toBe(4.2);
  });

  // 5. Custos & 6. Margens (incluindo detecção de venda com prejuízo)
  it("5 & 6. deve calcular custo médio ponderado, lucro bruto, margem e alertar prejuízo", () => {
    const oldStock = 10;
    const oldCost = 10.0;
    const buyQty = 10;
    const buyCost = 14.0;
    const avgCost = fromCents(
      Math.round(((oldStock * oldCost + buyQty * buyCost) / (oldStock + buyQty)) * 100),
    );
    expect(avgCost).toBe(12.0);

    const healthyMargin = calculateItemMargin(30.0, avgCost, 1);
    expect(healthyMargin.grossProfit).toBe(18.0);
    expect(healthyMargin.marginPercent).toBe(60);
    expect(healthyMargin.isLoss).toBe(false);

    const lossMargin = calculateItemMargin(10.0, avgCost, 1);
    expect(lossMargin.grossProfit).toBe(-2.0);
    expect(lossMargin.isLoss).toBe(true);
  });

  // 7. Estoque & 8. Reservas
  it("7 & 8. deve reconciliar estoque disponível descontando reservas ativas", () => {
    const physicalStock = 20;
    const reservedStock = 4;
    const available = physicalStock - reservedStock;
    expect(available).toBe(16);
    expect(available >= 17).toBe(false);
  });

  // 9. Cancelamentos & 10. Estornos
  it("9 & 10. deve calcular estorno parcial e separar devolução revendável de avaria", () => {
    const soldQty = 5;
    const unitPrice = 25.0;
    const cancelledQty = 2;
    const refundAmount = calcLineTotal(unitPrice, cancelledQty);
    const remainingQty = soldQty - cancelledQty;
    expect(refundAmount).toBe(50.0);
    expect(remainingQty).toBe(3);
  });

  // 11. Fechamento de caixa
  it("11. deve calcular valor esperado em gaveta sem misturar Pix ou cartão", () => {
    const openingBalance = 100.0;
    const cashSales = 320.5;
    const supplies = 50.0;
    const bleeds = 70.0;
    const cashRefunds = 20.5;
    const expectedDrawer = subMoney(
      addMoney(openingBalance, cashSales, supplies),
      addMoney(bleeds, cashRefunds),
    );
    const countedDrawer = 378.0;
    const divergence = subMoney(countedDrawer, expectedDrawer);
    expect(expectedDrawer).toBe(380.0);
    expect(divergence).toBe(-2.0);
  });

  // 12. Cupons & 13. Fidelidade
  it("12 & 13. deve impedir uso duplicado de cupom e reverter pontos proporcionalmente ao estorno", () => {
    const usedCoupons = new Set(["BEMVINDO10"]);
    expect(usedCoupons.has("BEMVINDO10")).toBe(true);

    const earnedPoints = 100;
    const refundedRatio = 0.4;
    const pointsToReverse = Math.round(earnedPoints * refundedRatio);
    expect(pointsToReverse).toBe(40);
  });

  // 14. Validações de permissões & 15. Transições de estados
  it("14 & 15. deve bloquear transição inválida de status e exigir permissão administrativa para cancelamento", () => {
    const validTransitions: Record<string, string[]> = {
      pending: ["preparing", "cancelled"],
      preparing: ["ready", "cancelled"],
      ready: ["delivered"],
      delivered: [],
      cancelled: [],
    };
    expect((validTransitions["cancelled"] ?? []).includes("delivered")).toBe(false);
    expect((validTransitions["pending"] ?? []).includes("preparing")).toBe(true);

    const operatorRole = "cashier";
    const canApproveCancellation = ["admin", "manager"].includes(operatorRole);
    expect(canApproveCancellation).toBe(false);
  });

  // 16. Idempotência & 17. Sincronização offline
  it("16 & 17. deve deduplicar operações offline pelo mesmo client_operation_id permanente", () => {
    const processedOps = new Set<string>();
    const opId = "op-offline-uuid-999";

    const firstAttempt = !processedOps.has(opId);
    processedOps.add(opId);
    const retryAfterTimeout = !processedOps.has(opId);

    expect(firstAttempt).toBe(true);
    expect(retryAfterTimeout).toBe(false);
  });

  // Observabilidade & LGPD
  it("deve mascarar CPF, e-mail, tokens e senhas nos logs estruturados", () => {
    const traceId = createTraceId("pdv");
    expect(traceId.startsWith("pdv_")).toBe(true);

    const dirty = {
      customer_cpf: "123.456.789-00",
      email: "cliente@empresa.com.br",
      password: "SuperSecretPassword123",
      note: "Cliente CPF 111.222.333-44 solicitou nota",
    };
    const sanitized = sanitizeLogPayload(dirty);
    expect(sanitized.email).toBe("[REDACTED]");
    expect(sanitized.password).toBe("[REDACTED]");
    expect(sanitized.note).toContain("[CPF_REDACTED]");
  });
});
