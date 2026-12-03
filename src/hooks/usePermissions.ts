import { useQuery } from "@tanstack/react-query";
import { fetchMyPermissions } from "@/repositories/team.repository";

export function usePermissions() {
  const { data: permissions, isLoading, refetch } = useQuery({
    queryKey: ["my-permissions"],
    queryFn: fetchMyPermissions,
    staleTime: 1000 * 60 * 2,
  });

  return {
    permissions,
    isLoading,
    refetch,
    isOwner: permissions?.role_slug === "proprietario",
    canSell: Boolean(permissions?.can_sell),
    canManageProducts: Boolean(permissions?.can_manage_products),
    canMoveStock: Boolean(permissions?.can_move_stock),
    canViewCosts: Boolean(permissions?.can_view_costs),
    cancelSaleMode: permissions?.cancel_sale_mode ?? "none",
    discountMode: permissions?.discount_mode ?? "none",
    maxDiscountPercent: Number(permissions?.max_discount_percent ?? 0),
    closeCashMode: permissions?.close_cash_mode ?? "none",
    canViewProfits: Boolean(permissions?.can_view_profits),
    manageUsersMode: permissions?.manage_users_mode ?? "none",
    canConfigureCompany: Boolean(permissions?.can_configure_company),
  };
}