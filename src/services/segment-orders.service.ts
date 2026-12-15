import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";
import { assertFeatureAccess } from "@/lib/feature-guard";
import {
  BusinessSegmentId,
  SystemModuleId,
  getSegmentDefinition,
} from "@/config/business-segments";
import { evaluateSegmentOrderTransition } from "@/lib/omnichannel-rules";

export type SegmentOrderStatus =
  "pending" | "preparing" | "ready" | "out_for_delivery" | "completed" | "cancelled";

export interface SegmentOrderRecord {
  id: string;
  company_id: string;
  segment: string;
  order_type: "marmita" | "comanda" | "cozinha" | "producao";
  reference_label: string;
  customer_name: string | null;
  customer_phone: string | null;
  delivery_address: string | null;
  delivery_mode: "pickup" | "delivery" | "table";
  size_or_variant: string | null;
  items_summary: string;
  total_amount: number;
  status: SegmentOrderStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export async function getCompanySegmentConfig(): Promise<{
  business_segment: BusinessSegmentId;
  enabled_modules: SystemModuleId[];
}> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) {
    const def = getSegmentDefinition("general_retail");
    return { business_segment: def.id, enabled_modules: def.defaultModules };
  }

  const { data } = await supabase
    .from("companies")
    .select("business_segment, enabled_modules")
    .eq("id", companyId)
    .maybeSingle();

  const def = getSegmentDefinition(data?.business_segment);
  const rawModules = data?.enabled_modules;
  const enabledModules: SystemModuleId[] =
    Array.isArray(rawModules) && rawModules.length > 0
      ? (rawModules as SystemModuleId[])
      : def.defaultModules;

  return {
    business_segment: def.id,
    enabled_modules: enabledModules,
  };
}

export async function updateCompanySegmentConfig(
  segment: BusinessSegmentId,
  enabledModules: SystemModuleId[],
) {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  // enabled_modules é do plano (banco); segmento só mexe em segment_ops.
  const { data: current } = await supabase
    .from("companies")
    .select("enabled_modules")
    .eq("id", companyId)
    .maybeSingle();
  const currentModules = Array.isArray(current?.enabled_modules)
    ? (current.enabled_modules as string[])
    : [];
  const nextModules = enabledModules.includes("segment_ops")
    ? Array.from(new Set([...currentModules, "segment_ops"]))
    : currentModules.filter((m) => m !== "segment_ops" && m !== "operacoes");
  const { error } = await supabase
    .from("companies")
    .update({
      business_segment: segment,
      enabled_modules: nextModules,
    })
    .eq("id", companyId);

  if (error) throw error;
}

export async function listSegmentOrders(): Promise<SegmentOrderRecord[]> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const { data, error } = await supabase
    .from("segment_orders")
    .select("*")
    .eq("company_id", companyId)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return ((data || []) as unknown as SegmentOrderRecord[]).map((item) => ({
    ...item,
    total_amount: Number(item.total_amount || 0),
  }));
}

export async function createSegmentOrder(params: {
  segment: BusinessSegmentId;
  order_type: "marmita" | "comanda" | "cozinha" | "producao";
  reference_label: string;
  customer_name?: string;
  customer_phone?: string;
  delivery_address?: string;
  delivery_mode: "pickup" | "delivery" | "table";
  size_or_variant?: string;
  items_summary: string;
  total_amount: number;
  notes?: string;
}) {
  await assertFeatureAccess("operacoes");
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const { error } = await supabase.from("segment_orders").insert({
    company_id: companyId,
    segment: params.segment,
    order_type: params.order_type,
    reference_label: params.reference_label.trim(),
    customer_name: params.customer_name?.trim() || null,
    customer_phone: params.customer_phone?.trim() || null,
    delivery_address: params.delivery_address?.trim() || null,
    delivery_mode: params.delivery_mode,
    size_or_variant: params.size_or_variant?.trim() || null,
    items_summary: params.items_summary.trim(),
    total_amount: Number(params.total_amount || 0),
    status: "pending",
    notes: params.notes?.trim() || null,
  });

  if (error) throw error;
}

/**
 * Comanda operacional fora do motor comercial (38.11): status único com
 * máquina mínima validada aqui e no banco (trigger), sempre com filtro de
 * tenant — não movimenta estoque nem pagamento do núcleo.
 */
export async function updateSegmentOrderStatus(
  id: string,
  status: SegmentOrderStatus,
  currentStatus?: SegmentOrderStatus,
) {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  let current = currentStatus;
  if (!current) {
    const { data, error } = await supabase
      .from("segment_orders")
      .select("status")
      .eq("id", id)
      .eq("company_id", companyId)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("Comanda não encontrada neste estabelecimento.");
    current = data.status as SegmentOrderStatus;
  }

  const evaluation = evaluateSegmentOrderTransition(current, status);
  if (!evaluation.allowed) throw new Error(evaluation.reason);

  const { error } = await supabase
    .from("segment_orders")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("company_id", companyId)
    .eq("status", current);

  if (error) throw error;
}
