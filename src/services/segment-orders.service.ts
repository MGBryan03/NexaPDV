import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";
import {
  BusinessSegmentId,
  SystemModuleId,
  getSegmentDefinition,
} from "@/config/business-segments";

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

  const def = getSegmentDefinition((data as any)?.business_segment);
  const rawModules = (data as any)?.enabled_modules;
  const enabledModules: SystemModuleId[] =
    Array.isArray(rawModules) && rawModules.length > 0 ? rawModules : def.defaultModules;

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

  const { error } = await supabase
    .from("companies")
    .update({
      business_segment: segment,
      enabled_modules: enabledModules,
    } as any)
    .eq("id", companyId);

  if (error) throw error;
}

export async function listSegmentOrders(): Promise<SegmentOrderRecord[]> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const { data, error } = await supabase
    .from("segment_orders" as any)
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
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const { error } = await supabase.from("segment_orders" as any).insert({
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

export async function updateSegmentOrderStatus(id: string, status: SegmentOrderStatus) {
  const { error } = await supabase
    .from("segment_orders" as any)
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", id);

  if (error) throw error;
}
