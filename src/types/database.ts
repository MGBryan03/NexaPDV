export type PaymentMethod = "dinheiro" | "pix" | "debito" | "credito";
export type SaleStatus = "concluida" | "cancelada" | "parcialmente_cancelada";
export type UserAccountStatus = "ativo" | "pendente" | "bloqueado";
export type UserRole = "admin" | "operador";
export type RefundType = "integral" | "parcial";
export type CashMovementKind = "suprimento" | "sangria";

export interface Company {
  id: string;
  name: string;
  manager_pin: string | null;
  created_at?: string;
}

export interface Product {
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
  created_at?: string;
  updated_at?: string;
}

export interface CashSession {
  id: string;
  company_id: string;
  status: string;
  opening_amount: number;
  closing_amount: number | null;
  opened_at: string;
  closed_at: string | null;
}

export interface SaleItem {
  id: string;
  sale_id: string;
  product_id: string;
  product_name?: string;
  quantity: number;
  refunded_qty: number;
  price: number;
  unit_price?: number;
  total?: number;
  products?: { name: string } | null;
}

export interface SaleRefundItem {
  id?: string;
  refund_id?: string;
  sale_item_id: string;
  product_id: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
  returned_to_stock: boolean;
  products?: { name: string } | null;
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
  sale_refund_items?: SaleRefundItem[];
}

export interface Sale {
  id: string;
  company_id?: string;
  number: number;
  status: SaleStatus;
  created_at: string;
  subtotal?: number;
  discount: number;
  total_amount: number;
  amount_paid: number;
  change_amount?: number;
  payment_method: PaymentMethod;
  customer_name: string | null;
  customer_address: string | null;
  customer_phone: string | null;
  sale_items?: SaleItem[];
  sale_refunds?: SaleRefund[];
}

export interface SaleWithSummary extends Sale {
  total_refunded: number;
  net_total: number;
  items_summary: string;
}

export interface FinalizeSaleItemInput {
  product_id: string;
  quantity: number;
}

export interface FinalizeSaleResult {
  id: string;
  number: number;
  created_at: string;
}

export interface RefundItemInput {
  sale_item_id: string;
  quantity: number;
}