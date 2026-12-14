import {
  fetchCompanyLicenseState,
  type CompanyLicenseState,
} from "@/services/subscription.service";
import { useQuery } from "@tanstack/react-query";
import { fetchMyPermissions } from "@/repositories/team.repository";
import { supabase } from "@/integrations/supabase/client";

export type PlanTier = "essencial" | "pro" | "business" | "enterprise";

const PLAN_WEIGHT: Record<PlanTier, number> = {
  essencial: 1,
  pro: 2,
  business: 3,
  enterprise: 4,
};

function normalizePlanTier(raw: unknown): PlanTier {
  const val = String(raw || "essencial")
    .trim()
    .toLowerCase();
  if (val.includes("enterprise") || val.includes("empresarial")) return "enterprise";
  if (val.includes("business")) return "business";
  if (val.includes("pro") || val.includes("profissional")) return "pro";
  return val in PLAN_WEIGHT ? (val as PlanTier) : "essencial";
}

export function usePermissions() {
  const {
    data: permissions,
    isLoading: loadingPerms,
    refetch,
  } = useQuery({
    queryKey: ["my-permissions"],
    queryFn: fetchMyPermissions,
    staleTime: 1000 * 30,
  });

  const { data: planContext, isLoading: loadingPlan } = useQuery({
    queryKey: ["my-company-plan-context"],
    queryFn: async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.user) {
        return {
          isSuperadmin: false,
          planCode: "essencial" as PlanTier,
          fiscalIncluded: false,
          enabledModules: [] as string[],
        };
      }

      const { data: profile } = await supabase
        .from("user_profiles")
        .select("company_id, is_superadmin")
        .eq("id", session.user.id)
        .maybeSingle();

      const isSuperadmin = Boolean(profile?.is_superadmin);
      if (!profile?.company_id) {
        return {
          isSuperadmin,
          planCode: "essencial" as PlanTier,
          fiscalIncluded: false,
          enabledModules: [] as string[],
        };
      }

      const [{ data: comp }, { data: sub }] = await Promise.all([
        supabase
          .from("companies")
          .select("plan_code, fiscal_enabled, enabled_modules")
          .eq("id", profile.company_id)
          .maybeSingle(),
        supabase
          .from("saas_subscriptions")
          .select("plan_code, status")
          .eq("company_id", profile.company_id)
          .maybeSingle(),
      ]);

      // plan_code/fiscal_enabled ainda nÃ£o constam nos tipos gerados de companies.
      const companyPlan = comp as unknown as {
        plan_code?: string | null;
        fiscal_enabled?: boolean | null;
        enabled_modules?: unknown;
      } | null;

      const rawPlan = sub?.plan_code || companyPlan?.plan_code || "essencial";
      const planCode = normalizePlanTier(rawPlan);

      const enabledModules = Array.isArray(companyPlan?.enabled_modules)
        ? (companyPlan.enabled_modules as string[])
        : [];

      const fiscalIncluded = Boolean(
        companyPlan?.fiscal_enabled || enabledModules.includes("fiscal"),
      );

      return {
        isSuperadmin,
        planCode,
        fiscalIncluded,
        enabledModules,
      };
    },
    staleTime: 1000 * 10,
    refetchOnWindowFocus: true,
  });

  const isSuperadmin = Boolean(planContext?.isSuperadmin);
  const planCode: PlanTier = planContext?.planCode ?? "essencial";
  const currentWeight = PLAN_WEIGHT[planCode] ?? 1;

  const hasMinPlan = (minPlan: PlanTier): boolean => {
    if (isSuperadmin) return true;
    return currentWeight >= (PLAN_WEIGHT[minPlan] ?? 1);
  };

  return {
    permissions,
    isLoading: loadingPerms || loadingPlan,
    refetch,
    // Contexto de Plano & SuperAdmin
    isSuperadmin,
    planCode,
    fiscalIncluded: isSuperadmin || hasMinPlan("business") || Boolean(planContext?.fiscalIncluded),
    hasMinPlan,
    hasPlanPro: hasMinPlan("pro"),
    hasPlanBusiness: hasMinPlan("business"),
    hasPlanEnterprise: hasMinPlan("enterprise"),
    // PermissÃµes do Cargo (SuperAdmin herda acesso total)
    isOwner: isSuperadmin || permissions?.role_slug === "proprietario",
    canSell:
      isSuperadmin || permissions?.role_slug === "proprietario" || Boolean(permissions?.can_sell),
    canManageProducts:
      isSuperadmin ||
      permissions?.role_slug === "proprietario" ||
      Boolean(permissions?.can_manage_products),
    canMoveStock:
      isSuperadmin ||
      permissions?.role_slug === "proprietario" ||
      Boolean(permissions?.can_move_stock),
    canViewCosts:
      isSuperadmin ||
      permissions?.role_slug === "proprietario" ||
      Boolean(permissions?.can_view_costs),
    cancelSaleMode: isSuperadmin ? "direct" : (permissions?.cancel_sale_mode ?? "none"),
    refundSaleMode: isSuperadmin ? "direct" : (permissions?.refund_sale_mode ?? "none"),
    discountMode: isSuperadmin ? "unlimited" : (permissions?.discount_mode ?? "none"),
    maxDiscountPercent: isSuperadmin ? 100 : Number(permissions?.max_discount_percent ?? 0),
    closeCashMode:
      isSuperadmin || permissions?.role_slug === "proprietario"
        ? "full"
        : (permissions?.close_cash_mode ?? "none"),
    canViewProfits:
      isSuperadmin ||
      permissions?.role_slug === "proprietario" ||
      Boolean(permissions?.can_view_profits),
    manageUsersMode:
      isSuperadmin || permissions?.role_slug === "proprietario"
        ? "all"
        : (permissions?.manage_users_mode ?? "none"),
    canConfigureCompany:
      isSuperadmin ||
      permissions?.role_slug === "proprietario" ||
      Boolean(permissions?.can_configure_company),
  };
}
