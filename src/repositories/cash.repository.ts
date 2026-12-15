import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";

export interface CashRegister {
  id: string;
  company_id: string | null;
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
  kind:
    | "sangria"
    | "suprimento"
    | "estorno_venda"
    | "recebimento_titulo"
    | "pagamento_titulo"
    | (string & {});
  amount: number;
  reason: string | null;
  created_at: string;
}

export interface OpenCashSessionResult {
  pendingCashSettledTotal: number;
  pendingCashRemaining: number;
}

export interface CloseCashSessionResult {
  expectedAmount: number;
  countedAmount: number;
  differenceAmount: number;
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
  if (!companyId) throw new Error("Empresa nÃ£o identificada.");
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
  return (data || []).map((row) => ({
    ...row,
    company_id: row.company_id ?? "",
    status: row.status === "closed" ? "closed" : "open",
  }));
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
  return (data || []).map((row) => ({
    ...row,
    company_id: row.company_id ?? "",
    status: row.status === "closed" ? "closed" : "open",
  }));
}

export async function openCashSessionPro(params: {
  opening_amount: number;
  register_id: string | null;
  terminal_name: string;
  shift_label: string;
  blind_closing: boolean;
  user_id: string;
}): Promise<OpenCashSessionResult> {
  // Abertura transacional no banco (38.14): valida terminal/operador e baixa
  // pendÃªncias pending_cash (reembolso em dinheiro sem caixa) nesta gaveta.
  const { data, error } = await supabase.rpc("open_cash_session_tx", {
    _opening_amount: params.opening_amount,
    _register_id: params.register_id ?? undefined,
    _terminal_name: params.terminal_name,
    _shift_label: params.shift_label,
    _blind_closing: params.blind_closing,
  });
  if (error) throw error;
  const result = (data || {}) as Record<string, unknown>;
  return {
    pendingCashSettledTotal: Number(result["pending_cash_settled_total"] || 0),
    pendingCashRemaining: Number(result["pending_cash_remaining"] || 0),
  };
}

export async function registerCashMovement(params: {
  session_id: string;
  kind: "sangria" | "suprimento";
  amount: number;
  reason?: string;
  bank_account_id?: string | null;
}): Promise<void> {
  const { error } = await supabase.rpc("register_cash_movement_tx", {
    _session_id: params.session_id,
    _kind: params.kind,
    _amount: params.amount,
    _reason: params.reason || undefined,
    _bank_account_id: params.bank_account_id ?? undefined,
  });
  if (error) throw error;
}

export async function closeCashSessionPro(params: {
  session_id: string;
  counted_amount: number;
  difference_justification: string | null;
}): Promise<CloseCashSessionResult> {
  // Fechamento no banco: esperado/diferenÃ§a sÃ£o recalculados e gravados
  // pela RPC, nunca pelo frontend.
  const { data, error } = await supabase.rpc("close_cash_session_tx", {
    _session_id: params.session_id,
    _counted_amount: params.counted_amount,
    _justification: params.difference_justification ?? undefined,
  });
  if (error) throw error;
  const result = (data || {}) as Record<string, unknown>;
  return {
    expectedAmount: Number(result["expected_amount"] || 0),
    countedAmount: Number(result["counted_amount"] || 0),
    differenceAmount: Number(result["difference_amount"] || 0),
  };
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
  return data || [];
}
