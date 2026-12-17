import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

/**
 * Trava de Ativação / Segurança Anti-Pirataria
 * Verifica na tabela 'user_profiles' se o status do cliente é estritamente 'ativo'.
 */
export async function checkUserStatus() {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  let user = session?.user ?? null;
  if (!user) {
    const {
      data: { user: fetchedUser },
      error,
    } = await supabase.auth.getUser();
    if (error && !fetchedUser) {
      const msg = String(error.message || "").toLowerCase();
      if (msg.includes("fetch") || msg.includes("network") || msg.includes("abort")) {
        return "ativo";
      }
      return "unauthenticated";
    }
    user = fetchedUser;
  }
  if (!user) return "unauthenticated";

  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("status, company_id")
    .eq("id", user.id)
    .maybeSingle();

  // Erro transitório de rede/aborto na navegação não deve derrubar sessão válida
  if (profileError && !profile) return "ativo";
  // Superadmin Nexa (platform_staff, Revisão 3 §6.1) nunca fica preso
  // na trava de ativação; flag/e-mail do perfil não concedem nada.
  const { data: nexaAdmin } = await supabase.rpc("is_nexa_admin");
  if (nexaAdmin) return "ativo";

  const status = String(profile?.status || "pendente").toLowerCase();
  if (status !== "ativo") return status;

  // Assinatura suspensa/vencida entra em modo consulta (§5.3), sem expulsar o usuário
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

/** Sessões abertas de outros operadores (só para explicar o bloqueio no PDV). */
export const otherOpenSessionsQuery = {
  queryKey: ["open-sessions-others"],
  queryFn: async () => {
    const companyId = await getCurrentCompanyId();
    if (!companyId) return [];
    const {
      data: { session: authSession },
    } = await supabase.auth.getSession();
    const uid = authSession?.user?.id;
    const { data, error } = await supabase
      .from("cash_sessions")
      .select("id,user_id,terminal_name,shift_label,opened_at")
      .eq("company_id", companyId)
      .eq("status", "open")
      .order("opened_at", { ascending: false });
    if (error) throw error;
    return (data || []).filter((row) => row.user_id !== uid);
  },
};

// Resumo da sessão pela definição oficial do banco (38.14):
// esperado = abertura + dinheiro líquido das vendas (sale_payments) +
// suprimentos - sangrias - estornos em dinheiro + títulos em dinheiro.
// Pix/cartão/online fora da gaveta; venda dividida conta só o dinheiro.
// Fechamento cego: o banco mascara o esperado de quem não é gerencial.
export interface CashSessionSummary {
  totalSales: number | null;
  grossSales: number | null;
  refundsGross: number;
  byMethod: Record<string, number>;
  cashSales: number | null;
  supAmount: number;
  sanAmount: number;
  sup: number;
  san: number;
  cashRefunds: number;
  expectedCash: number | null;
  blind: boolean;
  movs: Tables<"cash_movements">[];
  salesCount: number;
  count: number;
}

export async function sessionSummary(
  sessionId: string,
  // Mantido por compatibilidade com chamadores; a abertura oficial vem do banco.
  _openingAmount?: number,
): Promise<CashSessionSummary> {
  const status = await checkUserStatus();
  if (status !== "ativo") throw new Error("Acesso bloqueado por falta de ativação da licença.");

  const { data, error } = await supabase.rpc("get_cash_session_summary", {
    _session_id: sessionId,
  });
  if (error) throw error;

  const summary = (data || {}) as Record<string, unknown>;
  const numOrNull = (value: unknown) =>
    value === null || value === undefined ? null : Number(value || 0);
  const byMethodRaw = (summary["by_method"] || {}) as Record<string, number>;
  const byMethod: Record<string, number> = { dinheiro: 0, pix: 0, debito: 0, credito: 0 };
  for (const [method, total] of Object.entries(byMethodRaw)) {
    byMethod[method] = Number(total || 0);
  }
  const supAmount = Number(summary["suprimento"] || 0);
  const sanAmount = Number(summary["sangria"] || 0);
  const salesCount = Number(summary["sales_count"] || 0);

  return {
    totalSales: numOrNull(summary["net_sales"]),
    grossSales: numOrNull(summary["gross_sales"]),
    refundsGross: Number(summary["refunds_gross"] || 0),
    byMethod,
    cashSales: numOrNull(summary["cash_sales"]),
    supAmount,
    sanAmount,
    sup: supAmount,
    san: sanAmount,
    cashRefunds: Number(summary["cash_refunds"] || 0),
    expectedCash: numOrNull(summary["expected_cash"]),
    blind: Boolean(summary["blind"]),
    movs: (summary["movements"] || []) as Tables<"cash_movements">[],
    salesCount,
    count: salesCount,
  };
}
