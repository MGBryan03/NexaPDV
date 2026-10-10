import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const productsQuery = queryOptions({
  queryKey: ["products"],
  queryFn: async () => {
    const { data, error } = await supabase.from("products").select("*").order("name");
    if (error) throw error;
    return data;
  },
});

export const openSessionQuery = queryOptions({
  queryKey: ["open-session"],
  queryFn: async () => {
    const { data, error } = await supabase.from("cash_sessions").select("*").is("closed_at", null).maybeSingle();
    if (error) throw error;
    return data;
  },
});

export async function sessionSummary(sessionId: string, opening: number) {
  const [{ data: sales, error: e1 }, { data: movs, error: e2 }] = await Promise.all([
    supabase.from("sales").select("total,payment_method,status").eq("session_id", sessionId),
    supabase.from("cash_movements").select("*").eq("session_id", sessionId).order("created_at", { ascending: false }),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;
  const byMethod = { dinheiro: 0, pix: 0, debito: 0, credito: 0 } as Record<"dinheiro" | "pix" | "debito" | "credito", number>;
  let count = 0;
  for (const s of sales ?? []) {
    if (s.status !== "concluida") continue;
    byMethod[s.payment_method] += Number(s.total);
    count++;
  }
  const sup = (movs ?? []).filter((m) => m.kind === "suprimento").reduce((a, m) => a + Number(m.amount), 0);
  const san = (movs ?? []).filter((m) => m.kind === "sangria").reduce((a, m) => a + Number(m.amount), 0);
  const total = Object.values(byMethod).reduce((a, b) => a + b, 0);
  return { byMethod, count, total, sup, san, movs: movs ?? [], expectedCash: opening + byMethod.dinheiro + sup - san };
}
