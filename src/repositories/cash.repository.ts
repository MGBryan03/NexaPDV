import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";

export interface CashRegister {
  id: string;
  company_id: string;
  name: string;
  terminal_code: string;
  active: boolean;
  created_at: string;
}

export interface ProfessionalCashSession {
  id: string;
  company_id: string;
  user_id: string | null;
  register_id: string | null;
  terminal_name: string | null;
  shift_label: string;
  blind_closing: boolean;
  status: "open" | "closed";
  opening_amount: number;
  expected_amount: number | null;
  counted_amount: number | null;
  difference_amount: number | null;
  difference_justification: string | null;
  manager_reviewed_by: string | null;
  manager_reviewed_at: string | null;
  manager_review_notes: string | null;
  opened_at: string;
  closed_at: string | null;
}

export interface CashMovementItem {
  id: string;
  session_id: string;
  user_id: string | null;
  kind: "sangria" | "suprimento";
  amount: number;
  reason: string | null;
  created_at: string;
}

export async function fetchCashRegisters(): Promise<CashRegister[]> {
  const { data, error } = await supabase.rpc("get_company_cash_registers");
  if (error) throw error;
  return (data || []) as unknown as CashRegister[];
}

export async function createCashRegister(params: {
  name: string;
  terminal_code: string;
}): Promise<void> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");
  const { error } = await supabase.from("cash_registers").insert({
    company_id: companyId,
    name: params.name.trim(),
    terminal_code: params.terminal_code.trim().toUpperCase(),
    active: true,
  });
  if (error) throw error;
}

export async function fetchAllOpenSessions(): Promise<ProfessionalCashSession[]> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) return [];
  const { data, error } = await supabase
    .from("cash_sessions")
    .select("*")
    .eq("company_id", companyId)
    .eq("status", "open")
    .order("opened_at", { ascending: false });
  if (error) throw error;
  return (data || []) as unknown as ProfessionalCashSession[];
}

export async function fetchSessionHistory(limit = 80): Promise<ProfessionalCashSession[]> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) return [];
  const { data, error } = await supabase
    .from("cash_sessions")
    .select("*")
    .eq("company_id", companyId)
    .order("opened_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data || []) as unknown as ProfessionalCashSession[];
}

export async function openCashSessionPro(params: {
  opening_amount: number;
  register_id: string | null;
  terminal_name: string;
  shift_label: string;
  blind_closing: boolean;
  user_id: string;
}): Promise<void> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  // Garante que o mesmo terminal físico não esteja aberto em duplicidade
  if (params.register_id) {
    const { data: inUse } = await supabase
      .from("cash_sessions")
      .select("id")
      .eq("company_id", companyId)
      .eq("register_id", params.register_id)
      .eq("status", "open")
      .maybeSingle();

    if (inUse) {
      throw new Error(`O terminal "${params.terminal_name}" já possui um caixa aberto.`);
    }
  }

  const { error } = await supabase.from("cash_sessions").insert({
    company_id: companyId,
    user_id: params.user_id,
    register_id: params.register_id,
    terminal_name: params.terminal_name,
    shift_label: params.shift_label,
    blind_closing: params.blind_closing,
    opening_amount: params.opening_amount,
    status: "open",
  });
  if (error) throw error;
}

export async function closeCashSessionPro(params: {
  session_id: string;
  counted_amount: number;
  expected_amount: number;
  difference_amount: number;
  difference_justification: string | null;
}): Promise<void> {
  const { error } = await supabase
    .from("cash_sessions")
    .update({
      closed_at: new Date().toISOString(),
      status: "closed",
      counted_amount: params.counted_amount,
      expected_amount: params.expected_amount,
      difference_amount: params.difference_amount,
      difference_justification: params.difference_justification,
    })
    .eq("id", params.session_id);
  if (error) throw error;
}

export async function reviewCashSessionByManager(
  session_id: string,
  notes?: string,
): Promise<void> {
  const { error } = await supabase.rpc("review_cash_session", {
    _session_id: session_id,
    _notes: notes || "",
  });
  if (error) throw error;
}

export async function fetchAllCompanyMovements(limit = 100): Promise<CashMovementItem[]> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) return [];
  const { data, error } = await supabase
    .from("cash_movements")
    .select("*, cash_sessions!inner(company_id)")
    .eq("cash_sessions.company_id", companyId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data || []) as unknown as CashMovementItem[];
}
