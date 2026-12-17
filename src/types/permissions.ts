export type CancelSaleMode = "all" | "auth_required" | "direct" | "pin" | "none";
export type RefundSaleMode = CancelSaleMode;
export type DiscountMode = "all" | "unlimited" | "limited" | "none";
export type CloseCashMode = "any" | "all" | "own" | "none";
export type ManageUsersMode = "all" | "limited" | "none";

export interface CompanyRole {
  id: string;
  company_id: string;
  slug: string;
  name: string;
  is_system: boolean;
  can_sell: boolean;
  can_manage_products: boolean;
  can_move_stock: boolean;
  can_view_costs: boolean;
  cancel_sale_mode: CancelSaleMode;
  refund_sale_mode?: RefundSaleMode;
  discount_mode: DiscountMode;
  max_discount_percent: number;
  close_cash_mode: CloseCashMode;
  can_view_profits: boolean;
  manage_users_mode: ManageUsersMode;
  can_configure_company: boolean;
  can_manage_suppliers?: boolean;
  can_pay_suppliers?: boolean;
  can_manage_subscription?: boolean;
}

export interface UserPermissions {
  user_id: string;
  company_id: string;
  full_name: string | null;
  email: string;
  status: string;
  role_id: string | null;
  role_slug: string;
  role_name: string;
  can_sell: boolean;
  can_manage_products: boolean;
  can_move_stock: boolean;
  can_view_costs: boolean;
  cancel_sale_mode: CancelSaleMode;
  refund_sale_mode?: RefundSaleMode;
  discount_mode: DiscountMode;
  max_discount_percent: number;
  close_cash_mode: CloseCashMode;
  can_view_profits: boolean;
  manage_users_mode: ManageUsersMode;
  can_configure_company: boolean;
  /**
   * Flags granulares da matriz (company_roles). get_my_permissions ainda
   * não as expõe: quando ausentes, resolvePermissions deriva da matriz
   * canônica (ver src/lib/permissions.ts) e o banco continua autoridade.
   */
  can_manage_suppliers?: boolean;
  can_pay_suppliers?: boolean;
  can_manage_subscription?: boolean;
}

export interface CompanyMember {
  id: string;
  full_name: string | null;
  email: string;
  status: "ativo" | "pendente" | "bloqueado";
  role_id: string | null;
  role_slug: string;
  role_name: string;
  last_sign_in_at: string | null;
  active_sessions: number;
}

export interface CompanyInvite {
  id: string;
  company_id: string;
  email: string;
  full_name: string | null;
  role_id: string;
  status: "pendente" | "aceito" | "cancelado";
  created_at: string;
  company_roles?: { name: string } | null;
}
