import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";

// Busca APENAS os produtos pertencentes à empresa do usuário logado
export const productsQuery = {
  queryKey: ["products"],
  queryFn: async () => {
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

// Busca se existe uma sessão de caixa aberta para esta empresa específica
export const openSessionQuery = {
  queryKey: ["open-session"],
  queryFn: async () => {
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