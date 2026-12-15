export interface NexaSaasInput {
  activeCustomers: number;
  monthlyRecurringRevenue: number;
  canceledCustomersInMonth: number;
  delinquentInvoicesCount: number;
  delinquentAmount: number;
  monthlyInfraAndSupportCost: number;
  ticketsOpenedInMonth: number;
  avgFirstResponseMinutes: number;
  setupRevenueInMonth: number;
  customServicesRevenueInMonth: number;
}

export interface NexaSaasKpiSummary {
  activeCustomers: number;
  mrr: number;
  arr: number;
  averageTicket: number;
  churnRatePercent: number;
  delinquentInvoicesCount: number;
  delinquentAmount: number;
  costPerCustomer: number;
  ticketsOpenedInMonth: number;
  avgFirstResponseMinutes: number;
  setupRevenueInMonth: number;
  customServicesRevenueInMonth: number;
  totalMonthlyRevenue: number;
  operatingMarginPercent: number;
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function computeNexaSaasKpis(input: NexaSaasInput): NexaSaasKpiSummary {
  const active = Math.max(0, input.activeCustomers);
  const mrr = round2(Math.max(0, input.monthlyRecurringRevenue));
  const arr = round2(mrr * 12);
  const averageTicket = active > 0 ? round2(mrr / active) : 0;

  const baseCustomers = active + Math.max(0, input.canceledCustomersInMonth);
  const churnRatePercent =
    baseCustomers > 0
      ? round2((Math.max(0, input.canceledCustomersInMonth) / baseCustomers) * 100)
      : 0;

  const costPerCustomer =
    active > 0 ? round2(Math.max(0, input.monthlyInfraAndSupportCost) / active) : 0;

  const setupRev = round2(Math.max(0, input.setupRevenueInMonth));
  const customRev = round2(Math.max(0, input.customServicesRevenueInMonth));
  const totalMonthlyRevenue = round2(mrr + setupRev + customRev);

  const operatingProfit = totalMonthlyRevenue - Math.max(0, input.monthlyInfraAndSupportCost);
  const operatingMarginPercent =
    totalMonthlyRevenue > 0 ? round2((operatingProfit / totalMonthlyRevenue) * 100) : 0;

  return {
    activeCustomers: active,
    mrr,
    arr,
    averageTicket,
    churnRatePercent,
    delinquentInvoicesCount: Math.max(0, input.delinquentInvoicesCount),
    delinquentAmount: round2(Math.max(0, input.delinquentAmount)),
    costPerCustomer,
    ticketsOpenedInMonth: Math.max(0, input.ticketsOpenedInMonth),
    avgFirstResponseMinutes: Math.max(0, input.avgFirstResponseMinutes),
    setupRevenueInMonth: setupRev,
    customServicesRevenueInMonth: customRev,
    totalMonthlyRevenue,
    operatingMarginPercent,
  };
}
