import { supabase } from "@/integrations/supabase/client";

// Busca os produtos cadastrados para o catálogo e gerenciamento
export const productsQuery = {
  queryKey: ["products"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("products")
      .select("*")
      .order("name", { ascending: true });
    if (error) throw error;
    return data || [];
  },
};

// Busca se existe uma sessão de caixa aberta no momento
export const openSessionQuery = {
  queryKey: ["open-session"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("cash_sessions")
      .select("*")
      .eq("status", "open")
      .maybeSingle();
    if (error) throw error;
    return data;
  },
};

// Processa todo o resumo financeiro filtrando APENAS o turno atual
export async function sessionSummary(sessionId: string, openingAmount: number) {
  // 1. Busca APENAS as vendas vinculadas a este caixa específico
  const { data: sales, error: salesError } = await supabase
    .from("sales")
    .select("*")
    .eq("cash_session_id", sessionId); // <-- Filtro adicionado aqui!
  if (salesError) throw salesError;

  // 2. Busca suprimentos e sangrias desta sessão
  let movs: any[] = [];
  try {
    const { data } = await supabase
      .from("cash_movements")
      .select("*")
      .eq("session_id", sessionId)
      .order("created_at", { ascending: false });
    movs = data || [];
  } catch (e) {
    console.log("Tabela cash_movements ainda não implementada.");
  }

  // 3. Inicializa os contadores por método de pagamento
  const byMethod: Record<string, number> = {
    dinheiro: 0,
    pix: 0,
    debito: 0,
    credito: 0,
  };

  let totalSales = 0;
  let supAmount = 0;
  let sanAmount = 0;

  // Soma os valores das vendas reais deste turno
  sales?.forEach((s) => {
    const amt = Number(s.total_amount) || 0;
    totalSales += amt;
    if (s.payment_method && s.payment_method in byMethod) {
      byMethod[s.payment_method] += amt;
    }
  });

  // Soma as movimentações manuais de caixa
  movs.forEach((m) => {
    const amt = Number(m.amount) || 0;
    if (m.kind === "suprimento") supAmount += amt;
    if (m.kind === "sangria") sanAmount += amt;
  });

  // O cálculo do dinheiro esperado agora começa estritamente a partir do troco inicial deste turno!
  const expectedCash = openingAmount + byMethod.dinheiro + supAmount - sanAmount;

  return {
    count: sales?.length || 0,
    total: totalSales,
    sup: supAmount,
    san: sanAmount,
    expectedCash,
    byMethod,
    movs,
  };
}

// Busca as vendas históricas trazendo os nomes dos produtos vinculados!
export async function getSalesHistory() {
  const { data, error } = await supabase
    .from("sales")
    .select(`
      id,
      created_at,
      total_amount,
      payment_method,
      sale_items (
        quantity,
        price,
        products (
          name
        )
      )
    `)
    .order("created_at", { ascending: false });

  if (error) throw error;

  // Formata os registros para o formato exato que a tela de Vendas espera ler
  return (data || []).map((sale: any) => {
    const itemsDescription = sale.sale_items && sale.sale_items.length > 0
      ? sale.sale_items.map((si: any) => `${si.quantity}x ${si.products?.name || "Produto"}`).join(", ")
      : "Nenhum item";

    return {
      id: sale.id,
      created_at: sale.created_at,
      total_amount: sale.total_amount,
      payment_method: sale.payment_method,
      items_summary: itemsDescription
    };
  });
}
