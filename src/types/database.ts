import type { Database } from "@/integrations/supabase/types";

export type Tables<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Row"];

export type PaymentMethod =
  | "dinheiro"
  | "pix"
  | "debito"
  | "credito"
  | "fiado"
  | "vale_alimentacao"
  | "vale_refeicao"
  | "transferencia"
  | "multiplo";

export type SaleStatus =
  | "concluida"
  | "completed"
  | "cancelada"
  | "cancelled"
  | "parcialmente_cancelada"
  | "partially_refunded";

export type UserAccountStatus = "ativo" | "pendente" | "bloqueado";
export type UserRole = "admin" | "operador";
export type RefundType = "integral" | "parcial";
export type CashMovementKind = "suprimento" | "sangria" | "estorno_venda";
export type HistoricalCostSource = "historical" | "estimated_current" | "unavailable";

export type Company = Partial<Tables<"companies">> & {
  id: string;
  name: string;
  manager_pin: string | null;
};

export type Product = Partial<Tables<"products">> & {
  id: string;
  company_id: string;
  name: string;
  category: string | null;
  barcode: string | null;
  price: number;
  cost: number;
  stock: number;
  min_stock: number;
  active: boolean;
};

export type CashSession = Partial<Tables<"cash_sessions">> & {
  id: string;
  company_id: string;
  status: string;
  opening_amount: number;
  closing_amount: number | null;
  opened_at: string;
  closed_at: string | null;
};

export interface SaleItem {
  id: string;
  sale_id: string;
  product_id: string;
  product_name?: string;
  product_name_snapshot?: string | null;
  unit_snapshot?: string | null;
  quantity: number;
  refunded_qty: number;
  price: number;
  unit_price?: number;
  variant_id?: string | null;
  variant_name_snapshot?: string | null;
  total?: number;
  cost_price?: number | null;
  cost_source?: HistoricalCostSource | string;
  cost_is_estimated?: boolean;
  tax_snapshot?: Record<string, unknown>;
  products?: { name: string } | null;
}

export interface SaleRefundItem {
  id?: string;
  refund_id?: string;
  sale_item_id: string;
  product_id: string;
  variant_id?: string | null;
  quantity: number;
  unit_price: number;
  effective_unit_price?: number | null;
  subtotal: number;
  returned_to_stock: boolean;
  condition?: "revendavel" | "danificado" | "sem_retorno" | null;
  products?: { name: string } | null;
}

export interface SaleRefundAllocation {
  id?: string;
  method: string;
  amount: number;
  status: "completed" | "pending_provider" | "pending_cash";
  cash_movement_id?: string | null;
  financial_entry_id?: string | null;
  card_receivable_reduction_amount?: number;
}

export interface SaleRefund {
  id: string;
  company_id?: string;
  sale_id?: string;
  operator_id?: string;
  refund_type: RefundType;
  refunded_amount: number;
  refund_reason: string;
  created_at: string;
  reversal_kind?: "cancelamento" | "devolucao" | "estorno_financeiro" | null;
  gross_amount?: number | null;
  receivable_reduction_amount?: number;
  refund_method?: string | null;
  refund_status?: string;
  fiscal_status?: string | null;
  sale_refund_items?: SaleRefundItem[];
  sale_refund_allocations?: SaleRefundAllocation[];
}

export interface SalePaymentSummary {
  id?: string;
  payment_method?: string | null;
  method?: string | null;
  amount: number;
  status?: string | null;
  verified_by_provider?: boolean | null;
}

export interface Sale {
  id: string;
  company_id?: string;
  number: number;
  status: SaleStatus;
  created_at: string;
  subtotal?: number;
  discount: number;
  total?: number;
  total_amount: number;
  remaining_amount?: number;
  customer_id?: string | null;
  amount_paid: number;
  change_amount?: number;
  payment_method: PaymentMethod;
  customer_name: string | null;
  customer_address: string | null;
  customer_phone: string | null;
  operator_name_snapshot?: string | null;
  payment_methods_snapshot?: unknown[];
  sale_items?: SaleItem[];
  sale_refunds?: SaleRefund[];
  sale_payments?: SalePaymentSummary[];
}

export interface SaleWithSummary extends Sale {
  total_refunded: number;
  total_reversed_gross: number;
  net_total: number;
  items_summary: string;
}

export interface FinalizeSaleItemInput {
  product_id: string;
  quantity: number;
  price?: number;
}

export interface FinalizeSaleResult {
  id: string;
  number: number;
  created_at: string;
}

export type RefundItemInput = {
  sale_item_id: string;
  quantity: number;
  condition?: "revendavel" | "danificado" | "sem_retorno";
  [key: string]: string | number | boolean | null | undefined;
};

export interface SaleReversalResult {
  refund_id: string;
  sale_id: string;
  kind: "cancelamento" | "devolucao" | "estorno_financeiro";
  type: RefundType;
  gross_amount: number;
  refunded_amount: number;
  receivable_reduction_amount: number;
  refund_method: string;
  refund_status: string;
  fiscal_status: string | null;
  cash_session_id: string | null;
  cash_movement_id: string | null;
  loyalty_points_reversed: number;
  cashback_reversed: number;
  warnings: string[];
  allocations: SaleRefundAllocation[];
  idempotent_replay: boolean;
}
