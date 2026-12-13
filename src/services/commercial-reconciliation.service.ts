import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";
import { roundMoney, subMoney } from "@/lib/money";

export type StockMovementType =
  | "opening"
  | "purchase"
  | "purchase_return"
  | "sale"
  | "return"
  | "cancellation"
  | "adjustment"
  | "loss"
  | "damage"
  | "transfer"
  | "reserve"
  | "reserve_release";

export interface CommercialAuditReport {
  audited_at: string;
  company_id: string;
  sales_without_items: number;
  orphan_items: number;
  mismatched_payments: number;
  negative_stock_products: number;
  duplicate_external_orders: number;
  cancelled_without_reversal_record: number;
  items_sold_below_cost: number;
  healthy: boolean;
}

export interface ManagerialDreSummary {
  company_id: string;
  competence_month: string;
  gross_revenue: number;
  sales_discounts: number;
  refunds_deduction: number;
  cancelled_sales_amount: number;
  net_revenue: number;
  cmv_cost: number;
  gross_profit: number;
  gross_margin_percent: number;
  completed_sales_count: number;
  has_uncosted_items_warning: boolean;
}

/**
 * Registra movimentação auditável no ledger de estoque (único caminho autorizado para alterar saldo)
 */
export async function recordAuditStockMovement(params: {
  productId: string;
  movementType: StockMovementType;
  quantityDelta: number;
  unitCost?: number;
  referenceType: string;
  referenceId: string;
  idempotencyKey?: string;
  reason?: string;
  updateAvgCost?: boolean;
  /** Reserva/liberação sem tocar o físico (38.3). */
  reservedDelta?: number;
  /** Avaria sem baixar o físico (38.3). */
  damagedDelta?: number;
}) {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const { data: userRes } = await supabase.auth.getUser();
  const { data, error } = await supabase.rpc("apply_stock_movement_tx", {
    p_company_id: companyId,
    p_product_id: params.productId,
    p_movement_type: params.movementType,
    p_quantity_delta: params.quantityDelta,
    p_unit_cost: params.unitCost ?? undefined,
    p_reference_type: params.referenceType,
    p_reference_id: params.referenceId,
    p_idempotency_key: params.idempotencyKey ?? undefined,
    p_reason: params.reason ?? undefined,
    p_actor_user_id: userRes?.user?.id ?? undefined,
    p_update_avg_cost: Boolean(params.updateAvgCost),
    p_reserved_delta: Number(params.reservedDelta || 0),
    p_damaged_delta: Number(params.damagedDelta || 0),
  });

  if (error) throw new Error(error.message);
  return data;
}

/**
 * Executa a auditoria técnica de 10 pontos de integridade comercial (somente leitura)
 */
export async function runCommercialIntegrityAudit(): Promise<CommercialAuditReport> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const { data, error } = await supabase.rpc("run_commercial_integrity_audit", {
    p_company_id: companyId,
  });

  if (error) throw new Error(error.message);
  return data as unknown as CommercialAuditReport;
}

/**
 * Consulta a DRE Gerencial padronizada por competência
 */
export async function getManagerialDreSummary(): Promise<ManagerialDreSummary[]> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) return [];

  const { data, error } = await supabase
    .from("vw_managerial_dre_summary")
    .select("*")
    .eq("company_id", companyId)
    .order("competence_month", { ascending: false });

  if (error) throw new Error(error.message);

  return (data || []).map((row) => {
    const netRev = roundMoney(row.net_revenue);
    const cmv = roundMoney(row.cmv_cost);
    const grossProfit =
      row.gross_profit === null || row.gross_profit === undefined
        ? subMoney(netRev, cmv)
        : roundMoney(row.gross_profit);
    const grossMarginPercent =
      netRev > 0 ? Math.round(((grossProfit / netRev) * 100 + Number.EPSILON) * 100) / 100 : 0;

    return {
      company_id: row.company_id as string,
      competence_month: row.competence_month as string,
      gross_revenue: roundMoney(row.gross_revenue),
      sales_discounts: roundMoney(row.sales_discounts),
      refunds_deduction: roundMoney(row.refunds_deduction),
      cancelled_sales_amount: roundMoney(row.cancelled_sales_amount),
      net_revenue: netRev,
      cmv_cost: cmv,
      gross_profit: grossProfit,
      gross_margin_percent: grossMarginPercent,
      completed_sales_count: Number(row.completed_sales_count || 0),
      has_uncosted_items_warning: netRev > 0 && cmv === 0,
    };
  });
}
