import { useQuery } from "@tanstack/react-query";
import { fetchMyPermissions } from "@/repositories/team.repository";
import { supabase } from "@/integrations/supabase/client";
import { resolvePermissions } from "@/lib/permissions";
import {
  evaluateFeatureAccess,
  resolveFeatureAccess,
  resolveFeatureReadAccess,
  type ReleaseChannel,
} from "@/lib/commercial-catalog";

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
          concededFeatures: [] as string[],
          releaseChannel: "stable" as ReleaseChannel,
          planModules: [] as string[],
          licenseCanWrite: false,
          offlineAuthorized: false,
          userAuthorized: false,
          companyActive: false,
          planContextError: null as string | null,
        };
      }

      const [{ data: profile }, { data: nexaAdmin }] = await Promise.all([
        supabase
          .from("user_profiles")
          .select("company_id, status")
          .eq("id", session.user.id)
          .maybeSingle(),
        // Autoridade única é o banco: platform_staff nexa_admin ativo
        // (Revisão 3 §6.1); flag/e-mail do perfil não concedem nada.
        supabase.rpc("is_nexa_admin"),
      ]);

      const isSuperadmin = Boolean(nexaAdmin);
      const userAuthorized =
        String((profile as { status?: string } | null)?.status || "ativo").toLowerCase() ===
        "ativo";
      if (!profile?.company_id) {
        return {
          isSuperadmin,
          planCode: "essencial" as PlanTier,
          fiscalIncluded: isSuperadmin,
          enabledModules: [] as string[],
          concededFeatures: [] as string[],
          releaseChannel: "stable" as ReleaseChannel,
          planModules: [] as string[],
          licenseCanWrite: false,
          offlineAuthorized: false,
          userAuthorized,
          companyActive: false,
          planContextError: null as string | null,
        };
      }

      // companies NÃO tem plan_code nem fiscal_enabled (plano vive em
      // saas_subscriptions/saas_plans; fiscal é bloqueado pela política
      // única). Selecionar coluna inexistente fazia o PostgREST errar,
      // comp vir null e a política negar tudo para não-superadmin com
      // "Empresa inativa" (bug 15/12/2026, Bar do Naldo enterprise).
      // Concessões individuais documentadas (ex.: personalização de
      // comprovantes do Bar do Naldo no Essencial). Tabela nova
      // (202612160002): erro de leitura = sem concessão, nunca
      // concessão presumida, e não vira erro de contexto de plano.
      const concessionsQuery = (
        supabase as unknown as {
          from: (table: string) => {
            select: (cols: string) => {
              eq: (
                col: string,
                val: string,
              ) => {
                is: (
                  col: string,
                  val: null,
                ) => Promise<{ data: { feature: string }[] | null; error: unknown }>;
              };
            };
          };
        }
      )
        .from("company_feature_concessions")
        .select("feature")
        .eq("company_id", profile.company_id)
        .is("revoked_at", null)
        .then((r) => r)
        .catch(() => ({ data: null, error: null }));
      const [
        { data: comp, error: compError },
        { data: sub, error: subError },
        { data: licState, error: licError },
        { data: concessions },
      ] = await Promise.all([
        supabase
          .from("companies")
          .select("enabled_modules, release_channel, offline_authorized")
          .eq("id", profile.company_id)
          .maybeSingle(),
        supabase
          .from("saas_subscriptions")
          .select("plan_code, status")
          .eq("company_id", profile.company_id)
          .maybeSingle(),
        supabase.rpc("get_company_license_state", { _company_id: profile.company_id }),
        concessionsQuery,
      ]);

      const companyPlan = comp as unknown as {
        enabled_modules?: unknown;
        release_channel?: string | null;
        offline_authorized?: boolean | null;
      } | null;

      // Erro de query NÃO vira "empresa inativa" silencioso: a empresa
      // está identificada pelo perfil e o estado da licença é consultado
      // por RPC independente. O erro é exposto em planContextError para
      // a tela avisar, e os módulos caem para o allowed_modules da
      // licença enquanto a leitura de companies falha.
      const planContextError = compError?.message || subError?.message || licError?.message || null;
      if (planContextError) {
        console.error("Falha ao carregar contexto de plano da empresa:", planContextError);
      }

      const licPlanCode = (licState as { plan_code?: unknown } | null)?.plan_code;
      const rawPlan = sub?.plan_code || licPlanCode || "essencial";
      const planCode = normalizePlanTier(rawPlan);

      const rawEnabledModules = Array.isArray(companyPlan?.enabled_modules)
        ? (companyPlan.enabled_modules as string[])
        : [];
      const licAllowed = Array.isArray(
        (licState as { allowed_modules?: unknown } | null)?.allowed_modules,
      )
        ? ((licState as { allowed_modules?: unknown }).allowed_modules as string[]) || []
        : [];
      const enabledModules =
        rawEnabledModules.length > 0
          ? rawEnabledModules
          : licAllowed.filter(
              (m) => !["nexa_fiscal", "fiscal", "offline"].includes(String(m).toLowerCase()),
            );

      // Auditoria v1.20.0 4.1: fiscal negado para todos os canais/empresas
      // pela política única, mesmo com fiscal_enabled/plano declarando.
      // Exceção: superadmin Nexa acessa/testa (emissão real continua
      // bloqueada no backend sem provedor/certificado homologados).
      const fiscalIncluded = isSuperadmin;
      const lic = licState as unknown as {
        allowed_modules?: unknown;
        can_write_operations?: boolean;
      } | null;

      return {
        isSuperadmin,
        planCode,
        fiscalIncluded,
        enabledModules,
        concededFeatures: Array.isArray(concessions)
          ? concessions.map((c) => String(c.feature))
          : [],
        releaseChannel: (companyPlan?.release_channel === "pilot"
          ? "pilot"
          : "stable") as ReleaseChannel,
        planModules: Array.isArray(lic?.allowed_modules) ? (lic.allowed_modules as string[]) : [],
        licenseCanWrite: Boolean(lic?.can_write_operations),
        offlineAuthorized: Boolean(companyPlan?.offline_authorized),
        // Cadeia pré-piloto §4.2: usuário ativo + empresa identificada.
        // comp null SEM erro = empresa inexistente; comp null COM erro de
        // leitura não inativa a empresa do perfil (ver planContextError).
        userAuthorized,
        companyActive: Boolean(comp) || Boolean(compError),
        planContextError,
      };
    },
    staleTime: 1000 * 10,
    refetchOnWindowFocus: true,
    // Rede de segurança do realtime: troca de plano em outra sessão
    // reflete em no máximo 30s mesmo se o canal cair.
    refetchInterval: 1000 * 30,
  });

  const isSuperadmin = Boolean(planContext?.isSuperadmin);
  const planCode: PlanTier = planContext?.planCode ?? "essencial";
  const currentWeight = PLAN_WEIGHT[planCode] ?? 1;

  const hasMinPlan = (minPlan: PlanTier): boolean => {
    if (isSuperadmin) return true;
    return currentWeight >= (PLAN_WEIGHT[minPlan] ?? 1);
  };

  const featureContext = () => ({
    channel: planContext?.releaseChannel ?? ("stable" as ReleaseChannel),
    enabledModules: planContext?.enabledModules ?? [],
    concededFeatures: planContext?.concededFeatures ?? [],
    planModules: planContext?.planModules ?? [],
    licenseCanWrite: Boolean(planContext?.licenseCanWrite),
    offlineAuthorized: Boolean(planContext?.offlineAuthorized),
    isSuperadmin,
    userAuthorized: Boolean(planContext?.userAuthorized),
    companyActive: Boolean(planContext?.companyActive),
  });

  return {
    permissions,
    isLoading: loadingPerms || loadingPlan,
    refetch,
    // Contexto de Plano & SuperAdmin
    isSuperadmin,
    planCode,
    // Fase 40.3: fiscal não homologado não é liberado por plano/empresa.
    // Superadmin Nexa acessa/testa a tela; a emissão real segue bloqueada
    // no backend sem provedor/certificado homologados.
    fiscalIncluded: isSuperadmin,
    // Auditoria v1.20.0 4.1 — política única de feature flags no front,
    // espelhada no banco por company_feature_enabled.
    releaseChannel: planContext?.releaseChannel ?? ("stable" as ReleaseChannel),
    enabledModules: planContext?.enabledModules ?? [],
    concededFeatures: planContext?.concededFeatures ?? [],
    planModules: planContext?.planModules ?? [],
    // Escrita na UI: licença suspensa/vencida desabilita botões de
    // escrita (consulta/exportação seguem). Superadmin Nexa mantém
    // escrita para teste/suporte, como na política única.
    licenseCanWrite: isSuperadmin || Boolean(planContext?.licenseCanWrite),
    offlineAuthorized: Boolean(planContext?.offlineAuthorized),
    userAuthorized: Boolean(planContext?.userAuthorized),
    companyActive: Boolean(planContext?.companyActive),
    planContextError: planContext?.planContextError ?? null,
    featureAccess: (feature: string) => resolveFeatureAccess(feature, featureContext()),
    featureReadAccess: (feature: string) => resolveFeatureReadAccess(feature, featureContext()),
    featureAccessDetail: (feature: string) => evaluateFeatureAccess(feature, featureContext()),
    hasMinPlan,
    hasPlanPro: hasMinPlan("pro"),
    hasPlanBusiness: hasMinPlan("business"),
    hasPlanEnterprise: hasMinPlan("enterprise"),
    // Permissões do Cargo: proprietário total; demais cargos pela matriz
    ...resolvePermissions(permissions, isSuperadmin),
  };
}
