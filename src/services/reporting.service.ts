import { supabase } from "@/integrations/supabase/client";
import type { CommercialIndicators, DashboardPeriod } from "@/lib/reporting-rules";

// Fonte oficial única dos indicadores comerciais (38.17): dashboard e
// relatórios consomem estas RPCs do banco — nenhuma página calcula
// faturamento/lucro por conta própria, e a agregação no banco elimina o
// truncamento silencioso de 1.000 linhas do PostgREST.

export async function fetchCommercialIndicators(
  fromDate: string,
  toDate: string,
): Promise<CommercialIndicators> {
  const { data, error } = await supabase.rpc("get_commercial_indicators", {
    _from: fromDate,
    _to: toDate,
  });
  if (error) throw error;
  return data as unknown as CommercialIndicators;
}

export async function fetchDashboardIndicators(
  period: DashboardPeriod,
): Promise<CommercialIndicators> {
  const { data, error } = await supabase.rpc("get_dashboard_indicators", {
    _period: period,
  });
  if (error) throw error;
  return data as unknown as CommercialIndicators;
}

export interface PageResult<T> {
  data: T[] | null;
  count: number | null;
  error: { message: string } | null;
}

const PAGE_SIZE = 1000;

/**
 * Paginação explícita com total para listagens: busca todas as páginas
 * (nunca corta em 1.000 linhas em silêncio) e confere o total recebido.
 */
export async function fetchAllPages<T>(
  fetchPage: (from: number, to: number) => PromiseLike<PageResult<T>>,
): Promise<{ rows: T[]; total: number }> {
  const rows: T[] = [];
  let total: number | null = null;
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, count, error } = await fetchPage(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    if (count === null) {
      throw new Error("Listagem sem total: paginação explícita exige count exato.");
    }
    total = count;
    rows.push(...(data ?? []));
    if (rows.length >= total || (data ?? []).length === 0) break;
  }
  if (total === null || rows.length !== total) {
    throw new Error(`Listagem incompleta: recebidas ${rows.length} de ${total ?? "?"} linhas.`);
  }
  return { rows, total };
}
