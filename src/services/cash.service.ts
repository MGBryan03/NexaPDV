import type { ReceiptData } from "@/components/Receipt";
import type { ProfessionalCashSession } from "@/repositories/cash.repository";

export function buildMovementReceipt(params: {
  kind: "sangria" | "suprimento";
  amount: number;
  reason: string;
  operatorName: string;
  terminalName: string;
  shiftLabel: string;
}): ReceiptData {
  const label = params.kind === "sangria" ? "COMPROVANTE DE SANGRIA" : "COMPROVANTE DE SUPRIMENTO";
  return {
    title: label,
    number: Date.now() % 100000,
    date: new Date().toLocaleString("pt-BR"),
    items: [
      {
        name: `${params.kind === "sangria" ? "Retirada de Caixa" : "Reforço de Gaveta"} (${params.terminalName} · ${params.shiftLabel})`,
        qty: 1,
        price: params.amount,
      },
    ],
    subtotal: params.amount,
    discount: 0,
    total: params.amount,
    payment: "Dinheiro",
    amountPaid: params.amount,
    change: 0,
    customerName: `Operador: ${params.operatorName}`,
    customerAddress: params.reason ? `Motivo: ${params.reason}` : "Sem observação",
  };
}

export function buildDailyClosureSummary(sessions: ProfessionalCashSession[], targetDateISO: string) {
  const daySessions = sessions.filter((s) => s.opened_at.slice(0, 10) === targetDateISO);
  const closed = daySessions.filter((s) => s.status === "closed");
  const totalOpening = daySessions.reduce((a, b) => a + Number(b.opening_amount || 0), 0);
  const totalExpected = closed.reduce((a, b) => a + Number(b.expected_amount || 0), 0);
  const totalCounted = closed.reduce((a, b) => a + Number(b.counted_amount || 0), 0);
  const totalDiff = closed.reduce((a, b) => a + Number(b.difference_amount || 0), 0);

  return {
    totalSessions: daySessions.length,
    openSessions: daySessions.filter((s) => s.status === "open").length,
    closedSessions: closed.length,
    totalOpening,
    totalExpected,
    totalCounted,
    totalDiff,
  };
}
