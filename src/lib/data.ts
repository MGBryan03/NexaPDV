import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";

/**
 * Trava de Ativação / Segurança Anti-Pirataria
 * Verifica na tabela 'user_profiles' se o status do cliente é stritamente 'ativo'.
 */
export async function checkUserStatus() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.user) return "unauthenticated";

  const { data: profile } = await supabase
    .from("user_profiles")
    .select("status")
    .eq("id", session.user.id)
    .maybeSingle();

  return profile?.status || "pendente";
}

// Busca os produtos cadastrados APENAS se o cliente possuir licença ativa
export const productsQuery = {
  queryKey: ["products"],
  queryFn: async () => {
    const status = await checkUserStatus();
    if (status !== "ativo") {
      throw new Error("Sua conta está aguardando ativação ou pendente de pagamento. Entre em contato com o suporte.");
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

// Busca se existe uma sessão de caixa aberta APENAS se o cliente possuir licença ativa
export const openSessionQuery = {
  queryKey: ["open-session"],
  queryFn: async () => {
    const status = await checkUserStatus();
    if (status !== "ativo") return null;

    const companyId = await getCurrentCompanyId();
    if (!companyId) return null;

    const { data, error } = await supabase
      .from("cash_sessions")
      .select("*")
      .eq("status", "open")
      .eq("company_id", companyId)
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

  let movs: any[] = [];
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
  let totalSales = 0, supAmount = 0, sanAmount = 0;

  sales?.forEach((s) => {
    const amt = Number(s.total_amount) || 0;
    totalSales += amt;
    if (s.payment_method && s.payment_method in byMethod) byMethod[s.payment_method] += amt;
  });

  movs.forEach((m) => {
    const amt = Number(m.amount) || 0;
    if (m.kind === "suprimento") supAmount += amt;
    if (m.kind === "sangria") sanAmount += amt;
  });

  const expectedCash = openingAmount + byMethod.dinheiro + supAmount - sanAmount;

  return { count: sales?.length || 0, total: totalSales, sup: supAmount, san: sanAmount, expectedCash, byMethod, movs };
}

// Busca as vendas históricas trazendo APENAS as que pertencem à empresa logada!
export async function getSalesHistory() {
  const status = await checkUserStatus();
  if (status !== "ativo") return [];

  const companyId = await getCurrentCompanyId();
  if (!companyId) return [];

  const { data, error } = await supabase
    .from("sales")
    .select(`
      id,
      created_at,
      total_amount,
      payment_method,
      amount_paid,
      discount,
      customer_name,
      customer_address,
      customer_phone,
      sale_items (
        quantity,
        price,
        products (
          name
        )
      )
    `)
    .eq("company_id", companyId) // <-- ESSE FILTRO INDEPENDENTE FOI ADICIONADO AQUI!
    .order("created_at", { ascending: false });

  if (error) throw error;

  return (data || []).map((sale: any) => {
    const itemsDescription = sale.sale_items && sale.sale_items.length > 0
      ? sale.sale_items.map((si: any) => `${si.quantity}x ${si.products?.name || "Produto"}`).join(", ")
      : "Nenhum item";

    return {
      id: sale.id,
      created_at: sale.created_at,
      total_amount: sale.total_amount,
      payment_method: sale.payment_method,
      amount_paid: sale.amount_paid,
      discount: sale.discount,
      items_summary: itemsDescription,
      sale_items: sale.sale_items,
      customer_name: sale.customer_name,
      customer_address: sale.customer_address,
      customer_phone: sale.customer_phone
    };
  });
}