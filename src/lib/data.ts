import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

/**
 * Trava de Ativação / Segurança Anti-Pirataria
 * Verifica na tabela 'user_profiles' se o status do cliente é estritamente 'ativo'.
 */
export async function checkUserStatus() {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return "unauthenticated";

  const { data: profile } = await supabase
    .from("user_profiles")
    .select("status, company_id, is_superadmin")
    .eq("id", user.id)
    .maybeSingle();

  const status = String(profile?.status || "pendente").toLowerCase();
  if (status !== "ativo") return status;

  if (profile?.company_id && !profile?.is_superadmin) {
    const { data: sub } = await supabase
      .from("saas_subscriptions")
      .select("status")
      .eq("company_id", profile.company_id)
      .maybeSingle();

    const subStatus = String(sub?.status || "ativo").toLowerCase();
    if (
      ["suspenso", "bloqueado", "cancelado", "inativo", "suspended", "canceled"].includes(subStatus)
    ) {
      return "empresa_suspensa";
    }
  }

  return "ativo";
}

// Busca os produtos cadastrados APENAS se o cliente possuir licença ativa
export const productsQuery = {
  queryKey: ["products"],
  queryFn: async () => {
    const status = await checkUserStatus();
    if (status !== "ativo") {
      throw new Error(
        "Sua conta está aguardando ativação ou pendente de pagamento. Entre em contato com o suporte.",
      );
    }

    const companyId = await getCurrentCompanyId();
    if (!companyId) return [];

    const { data, error } = await supabase
      .from("products")
      .select("*")
      .eq("company_id", companyId)
      .order("name", { ascending: true });

    if (error) throw error;
    return data || [];
  },
};

export const openSessionQuery = {
  queryKey: ["open-session"],
  queryFn: async () => {
    const companyId = await getCurrentCompanyId();
    if (!companyId) return null;

    const {
      data: { session: authSession },
    } = await supabase.auth.getSession();
    const uid = authSession?.user?.id;

    if (uid) {
      const { data: ownSession } = await supabase
        .from("cash_sessions")
        .select("*")
        .eq("company_id", companyId)
        .eq("status", "open")
        .eq("user_id", uid)
        .order("opened_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (ownSession) return ownSession;
    }

    const { data, error } = await supabase
      .from("cash_sessions")
      .select("*")
      .eq("company_id", companyId)
      .eq("status", "open")
      .order("opened_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw error;
    return data;
  },
};

/**
 * Sessão de caixa DO OPERADOR (38.5): o PDV só vende na própria sessão;
 * a sessão de outro operador não é emprestada em silêncio.
 */
export const ownOpenSessionQuery = {
  queryKey: ["open-session-own"],
  queryFn: async () => {
    const companyId = await getCurrentCompanyId();
    if (!companyId) return null;
    const {
      data: { session: authSession },
    } = await supabase.auth.getSession();
    const uid = authSession?.user?.id;
    if (!uid) return null;
    const { data, error } = await supabase
      .from("cash_sessions")
      .select("*")
      .eq("company_id", companyId)
      .eq("status", "open")
      .eq("user_id", uid)
      .order("opened_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    return data;
  },
};

// Processa o resumo financeiro filtrando estritamente pela empresa e pelo turno ativo
export async function sessionSummary(sessionId: string, openingAmount: number) {
  const status = await checkUserStatus();
  if (status !== "ativo") throw new Error("Acesso bloqueado por falta de ativação da licença.");

  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const { data: sales, error: salesError } = await supabase
    .from("sales")
    .select("*")
    .eq("cash_session_id", sessionId)
    .eq("company_id", companyId);

  if (salesError) throw salesError;

  let movs: Tables<"cash_movements">[] = [];
  try {
    const { data } = await supabase
      .from("cash_movements")
      .select("*")
      .eq("session_id", sessionId)
      .order("created_at", { ascending: false });
    movs = data || [];
  } catch (e) {
    console.log("Tabela cash_movements sem registros.");
  }

  const byMethod: Record<string, number> = { dinheiro: 0, pix: 0, debito: 0, credito: 0 };
  let totalSales = 0,
    supAmount = 0,
    sanAmount = 0;

  for (const s of sales || []) {
    if (s.status === "cancelled") continue;
    const amt = Number(s.total_amount ?? s.total ?? 0);
    totalSales += amt;
    if (s.payment_method && s.payment_method in byMethod) {
      byMethod[s.payment_method] = (byMethod[s.payment_method] ?? 0) + amt;
    }
  }

  for (const m of movs) {
    const val = Number(m.amount || 0);
    if (m.kind === "suprimento") supAmount += val;
    if (m.kind === "sangria") sanAmount += val;
  }

  const expectedCash = openingAmount + (byMethod["dinheiro"] ?? 0) + supAmount - sanAmount;
  const validCount = (sales || []).filter((s) => s.status !== "cancelled").length;

  return {
    totalSales,
    byMethod,
    supAmount,
    sanAmount,
    sup: supAmount,
    san: sanAmount,
    expectedCash,
    movs,
    salesCount: validCount,
    count: validCount,
  };
}
