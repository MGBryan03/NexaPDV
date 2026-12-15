/**
 * Fase 40.19 — Indicadores comerciais da própria Nexa (começar simples).
 * Funções puras para alimentar o Super Admin; sem dados de cliente real
 * embutidos. Valores monetários em reais.
 */

export interface CommercialSnapshotInput {
  activeClients: number;
  /** Mensalidades contratadas vigentes (preço efetivo, não tabela). */
  monthlyRecurring: number[];
  clientsLostInPeriod: number;
  clientsAtPeriodStart: number;
  overdueAmount: number;
  overdueClients: number;
  supportTickets: number;
  avgFirstResponseHours: number | null;
  setupRevenue: number;
  customDevRevenue: number;
  operatingCosts: number;
}

export interface CommercialSnapshot {
  activeClients: number;
  mrr: number;
  arr: number;
  averageTicket: number;
  churnRate: number;
  overdueAmount: number;
  overdueClients: number;
  costPerClient: number;
  supportTickets: number;
  avgFirstResponseHours: number | null;
  setupRevenue: number;
  customDevRevenue: number;
  operatingMargin: number;
}

const round2 = (v: number) => Math.round(v * 100) / 100;

export function computeCommercialSnapshot(input: CommercialSnapshotInput): CommercialSnapshot {
  const mrr = round2(input.monthlyRecurring.reduce((sum, v) => sum + (Number(v) || 0), 0));
  const active = Math.max(0, input.activeClients);
  const revenue = mrr + input.setupRevenue + input.customDevRevenue;
  return {
    activeClients: active,
    mrr,
    arr: round2(mrr * 12),
    averageTicket: active > 0 ? round2(mrr / active) : 0,
    churnRate:
      input.clientsAtPeriodStart > 0
        ? round2((input.clientsLostInPeriod / input.clientsAtPeriodStart) * 100) / 100
        : 0,
    overdueAmount: round2(input.overdueAmount),
    overdueClients: input.overdueClients,
    costPerClient: active > 0 ? round2(input.operatingCosts / active) : 0,
    supportTickets: input.supportTickets,
    avgFirstResponseHours: input.avgFirstResponseHours,
    setupRevenue: round2(input.setupRevenue),
    customDevRevenue: round2(input.customDevRevenue),
    operatingMargin:
      revenue > 0 ? round2(((revenue - input.operatingCosts) / revenue) * 100) / 100 : 0,
  };
}
