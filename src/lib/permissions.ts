import type { UserPermissions } from "@/types/permissions";

/**
 * Matriz oficial de permissões (aba Equipe e Permissões / Fase 37.4).
 * Proprietário (slug proprietario/owner ou superadmin) tem acesso total;
 * os demais cargos têm exatamente as flags/modos do cargo.
 * Vocabulário canônico do banco: cancel/refund direct|pin|none,
 * discount all|limited|none, close any|own|none, manage all|limited|none.
 * Valores legados do front (all/auth_required/unlimited/full) são normalizados.
 */
export type AuthorizationMode = "direct" | "pin" | "none";
export type DiscountMode = "all" | "limited" | "none";
export type CloseCashMode = "any" | "own" | "none";
export type ManageUsersMode = "all" | "limited" | "none";

export function normalizeAuthorizationMode(raw: unknown): AuthorizationMode {
  const mode = String(raw || "none").toLowerCase();
  if (mode === "direct" || mode === "all") return "direct";
  if (mode === "pin" || mode === "auth_required") return "pin";
  return "none";
}

export function normalizeDiscountMode(raw: unknown): DiscountMode {
  const mode = String(raw || "none").toLowerCase();
  if (mode === "all" || mode === "unlimited") return "all";
  if (mode === "limited") return "limited";
  return "none";
}

export function normalizeCloseCashMode(raw: unknown): CloseCashMode {
  const mode = String(raw || "none").toLowerCase();
  if (mode === "any" || mode === "all" || mode === "full") return "any";
  if (mode === "own") return "own";
  return "none";
}

export function normalizeManageUsersMode(raw: unknown): ManageUsersMode {
  const mode = String(raw || "none").toLowerCase();
  if (mode === "all") return "all";
  if (mode === "limited") return "limited";
  return "none";
}

export function isOwnerSlug(slug: unknown): boolean {
  return ["proprietario", "owner"].includes(String(slug || "").toLowerCase());
}

export interface ResolvedPermissions {
  isOwner: boolean;
  canSell: boolean;
  canManageProducts: boolean;
  canMoveStock: boolean;
  canViewCosts: boolean;
  canViewProfits: boolean;
  canConfigureCompany: boolean;
  canManageSuppliers: boolean;
  canPaySuppliers: boolean;
  canManageSubscription: boolean;
  cancelSaleMode: AuthorizationMode;
  refundSaleMode: AuthorizationMode;
  discountMode: DiscountMode;
  maxDiscountPercent: number;
  closeCashMode: CloseCashMode;
  manageUsersMode: ManageUsersMode;
}

export function resolvePermissions(
  permissions: UserPermissions | null | undefined,
  isSuperadmin: boolean,
): ResolvedPermissions {
  const isOwner = isSuperadmin || isOwnerSlug(permissions?.role_slug);
  if (isOwner) {
    return {
      isOwner: true,
      canSell: true,
      canManageProducts: true,
      canMoveStock: true,
      canViewCosts: true,
      canViewProfits: true,
      canConfigureCompany: true,
      canManageSuppliers: true,
      canPaySuppliers: true,
      canManageSubscription: true,
      cancelSaleMode: "direct",
      refundSaleMode: "direct",
      discountMode: "all",
      maxDiscountPercent: 100,
      closeCashMode: "any",
      manageUsersMode: "all",
    };
  }
  return {
    isOwner: false,
    canSell: Boolean(permissions?.can_sell),
    canManageProducts: Boolean(permissions?.can_manage_products),
    canMoveStock: Boolean(permissions?.can_move_stock),
    canViewCosts: Boolean(permissions?.can_view_costs),
    canViewProfits: Boolean(permissions?.can_view_profits),
    canConfigureCompany: Boolean(permissions?.can_configure_company),
    // Matriz canônica 37.4: fornecedores = proprietário/gerente (únicos
    // com can_configure_company); pagar fornecedores = proprietário/
    // gerente/financeiro (únicos com can_view_costs); assinatura =
    // só proprietário. Se o RPC passar a expor as flags, elas vencem.
    canManageSuppliers:
      permissions?.can_manage_suppliers ?? Boolean(permissions?.can_configure_company),
    canPaySuppliers: permissions?.can_pay_suppliers ?? Boolean(permissions?.can_view_costs),
    canManageSubscription: permissions?.can_manage_subscription ?? false,
    cancelSaleMode: normalizeAuthorizationMode(permissions?.cancel_sale_mode),
    refundSaleMode: normalizeAuthorizationMode(permissions?.refund_sale_mode),
    discountMode: normalizeDiscountMode(permissions?.discount_mode),
    maxDiscountPercent: Number(permissions?.max_discount_percent ?? 0),
    closeCashMode: normalizeCloseCashMode(permissions?.close_cash_mode),
    manageUsersMode: normalizeManageUsersMode(permissions?.manage_users_mode),
  };
}
