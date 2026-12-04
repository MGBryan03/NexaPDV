import { i as supabase } from "./client-CXoBwr5G.mjs";
import { a as fetchMyPermissions } from "./team.repository-uJN1J16B.mjs";
import { n as useQuery } from "../_libs/tanstack__react-query.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/usePermissions-DnnZZPza.mjs
var PLAN_WEIGHT = {
	essencial: 1,
	pro: 2,
	business: 3,
	enterprise: 4
};
function normalizePlanTier(raw) {
	const val = String(raw || "essencial").trim().toLowerCase();
	if (val.includes("enterprise") || val.includes("empresarial")) return "enterprise";
	if (val.includes("business")) return "business";
	if (val.includes("pro") || val.includes("profissional")) return "pro";
	return val in PLAN_WEIGHT ? val : "essencial";
}
function usePermissions() {
	const { data: permissions, isLoading: loadingPerms, refetch } = useQuery({
		queryKey: ["my-permissions"],
		queryFn: fetchMyPermissions,
		staleTime: 3e4
	});
	const { data: planContext, isLoading: loadingPlan } = useQuery({
		queryKey: ["my-company-plan-context"],
		queryFn: async () => {
			const { data: { session } } = await supabase.auth.getSession();
			if (!session?.user) return {
				isSuperadmin: false,
				planCode: "essencial",
				fiscalIncluded: false,
				enabledModules: []
			};
			const { data: profile } = await supabase.from("user_profiles").select("company_id, is_superadmin").eq("id", session.user.id).maybeSingle();
			const isSuperadmin = Boolean(profile?.is_superadmin);
			if (!profile?.company_id) return {
				isSuperadmin,
				planCode: "essencial",
				fiscalIncluded: false,
				enabledModules: []
			};
			const [{ data: comp }, { data: sub }] = await Promise.all([supabase.from("companies").select("plan_code, fiscal_enabled, enabled_modules").eq("id", profile.company_id).maybeSingle(), supabase.from("saas_subscriptions").select("plan_code, status").eq("company_id", profile.company_id).maybeSingle()]);
			const planCode = normalizePlanTier(sub?.plan_code || comp?.plan_code || "essencial");
			const enabledModules = Array.isArray(comp?.enabled_modules) ? comp.enabled_modules : [];
			return {
				isSuperadmin,
				planCode,
				fiscalIncluded: Boolean(comp?.fiscal_enabled || enabledModules.includes("fiscal")),
				enabledModules
			};
		},
		staleTime: 1e4,
		refetchOnWindowFocus: true
	});
	const isSuperadmin = Boolean(planContext?.isSuperadmin);
	const planCode = planContext?.planCode ?? "essencial";
	const currentWeight = PLAN_WEIGHT[planCode] ?? 1;
	const hasMinPlan = (minPlan) => {
		if (isSuperadmin) return true;
		return currentWeight >= (PLAN_WEIGHT[minPlan] ?? 1);
	};
	return {
		permissions,
		isLoading: loadingPerms || loadingPlan,
		refetch,
		isSuperadmin,
		planCode,
		fiscalIncluded: isSuperadmin || hasMinPlan("business") || Boolean(planContext?.fiscalIncluded),
		hasMinPlan,
		hasPlanPro: hasMinPlan("pro"),
		hasPlanBusiness: hasMinPlan("business"),
		hasPlanEnterprise: hasMinPlan("enterprise"),
		isOwner: isSuperadmin || permissions?.role_slug === "proprietario",
		canSell: isSuperadmin || Boolean(permissions?.can_sell),
		canManageProducts: isSuperadmin || Boolean(permissions?.can_manage_products),
		canMoveStock: isSuperadmin || Boolean(permissions?.can_move_stock),
		canViewCosts: isSuperadmin || Boolean(permissions?.can_view_costs),
		cancelSaleMode: isSuperadmin ? "direct" : permissions?.cancel_sale_mode ?? "none",
		discountMode: isSuperadmin ? "unlimited" : permissions?.discount_mode ?? "none",
		maxDiscountPercent: isSuperadmin ? 100 : Number(permissions?.max_discount_percent ?? 0),
		closeCashMode: isSuperadmin ? "full" : permissions?.close_cash_mode ?? "none",
		canViewProfits: isSuperadmin || Boolean(permissions?.can_view_profits),
		manageUsersMode: isSuperadmin ? "all" : permissions?.manage_users_mode ?? "none",
		canConfigureCompany: isSuperadmin || Boolean(permissions?.can_configure_company)
	};
}
//#endregion
export { usePermissions as t };
