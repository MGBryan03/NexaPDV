import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";

export interface ReceiptSettings {
  company_id: string;
  store_name: string;
  cnpj: string | null;
  address: string | null;
  city: string | null;
  phone: string | null;
  pix_key: string | null;
  logo_url: string | null;
  paper_width: "58mm" | "80mm";
  footer_message: string;
  show_barcode: boolean;
  printer_name: string | null;
  silent_print: boolean;
  auto_print_on_sale: boolean;
  next_receipt_number: number;
}

export const DEFAULT_RECEIPT_SETTINGS: Omit<ReceiptSettings, "company_id"> = {
  store_name: "SUA EMPRESA",
  cnpj: "",
  address: "",
  city: "",
  phone: "",
  pix_key: "",
  logo_url: "",
  paper_width: "58mm",
  footer_message: "Obrigado e volte sempre!",
  show_barcode: true,
  printer_name: "",
  silent_print: false,
  auto_print_on_sale: true,
  next_receipt_number: 1,
};

export async function fetchReceiptSettings(): Promise<ReceiptSettings> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) {
    return { company_id: "", ...DEFAULT_RECEIPT_SETTINGS };
  }

  const { data } = await supabase
    .from("receipt_settings")
    .select("*")
    .eq("company_id", companyId)
    .maybeSingle();

  const merged: ReceiptSettings = {
    ...DEFAULT_RECEIPT_SETTINGS,
    ...((data as Partial<ReceiptSettings>) || {}),
    company_id: companyId,
  };
  if (typeof window !== "undefined") {
    try {
      const localWidth = localStorage.getItem("nexapdv:paper-width");
      if (localWidth === "58mm" || localWidth === "80mm") {
        merged.paper_width = localWidth;
      }
      if (merged.printer_name && /(pos[-_ ]?58|58mm|mtp[-_ ]?(ii|2)|mini)/i.test(merged.printer_name)) {
        merged.paper_width = "58mm";
      }
    } catch {
      // ignora restricao de storage
    }
  }
  return merged;
}

export async function saveReceiptSettings(input: Partial<ReceiptSettings>): Promise<void> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const { error } = await supabase.from("receipt_settings").upsert(
    {
      company_id: companyId,
      ...input,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "company_id" },
  );

  if (error) throw error;
}

export async function allocateReceiptNumber(saleId?: string): Promise<number> {
  const { data, error } = await supabase.rpc("allocate_next_receipt_number", {
    _sale_id: saleId || undefined,
  });
  if (error) throw error;
  return Number(data || 1);
}

export async function registerReceiptPrint(saleId: string): Promise<number> {
  const { data, error } = await supabase.rpc("register_receipt_print", {
    _sale_id: saleId,
  });
  if (error) throw error;
  return Number(data || 1);
}
