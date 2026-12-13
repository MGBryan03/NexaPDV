import { supabase } from "@/integrations/supabase/client";

export interface DynamicPixCharge {
  id: string;
  company_id: string;
  sale_id: string | null;
  txid: string;
  provider: string;
  amount: number;
  copy_paste: string;
  status: "pending" | "paid" | "expired" | "cancelled";
  payer_name?: string | null;
  expires_at: string;
  paid_at?: string | null;
}

function tlv(id: string, value: string): string {
  return `${id}${String(value.length).padStart(2, "0")}${value}`;
}

function crc16Ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      crc = (crc & 0x8000) !== 0 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export function buildPixBrCode(params: {
  pixKey: string;
  merchantName: string;
  merchantCity: string;
  amount: number;
  txid: string;
}): string {
  const cleanKey = params.pixKey.trim();
  const cleanName = (params.merchantName || "NEXAPDV")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9 ]/g, "")
    .slice(0, 25)
    .toUpperCase();
  const cleanCity = (params.merchantCity || "SAO PAULO")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9 ]/g, "")
    .slice(0, 15)
    .toUpperCase();
  const amountStr = Number(params.amount || 0).toFixed(2);
  const txidClean = params.txid.replace(/[^a-zA-Z0-9]/g, "").slice(0, 25) || "NEXAPDV01";

  const merchantAccount = tlv("00", "br.gov.bcb.pix") + tlv("01", cleanKey);
  const additionalData = tlv("05", txidClean);

  const withoutCrc =
    tlv("00", "01") +
    tlv("01", "12") +
    tlv("26", merchantAccount) +
    tlv("52", "0000") +
    tlv("53", "986") +
    tlv("54", amountStr) +
    tlv("58", "BR") +
    tlv("59", cleanName || "LOJA") +
    tlv("60", cleanCity || "BRASIL") +
    tlv("62", additionalData) +
    "6304";

  return withoutCrc + crc16Ccitt(withoutCrc);
}

export async function createDynamicPixCharge(params: {
  companyId: string;
  pixKey: string;
  merchantName: string;
  merchantCity?: string;
  amount: number;
  saleId?: string;
  expiresInMinutes?: number;
}): Promise<DynamicPixCharge> {
  const txid = `NXP${Date.now().toString(36).toUpperCase()}${Math.random()
    .toString(36)
    .slice(2, 6)
    .toUpperCase()}`;

  const copyPaste = buildPixBrCode({
    pixKey: params.pixKey,
    merchantName: params.merchantName,
    merchantCity: params.merchantCity || "SAO PAULO",
    amount: params.amount,
    txid,
  });

  const expiresAt = new Date(
    Date.now() + (params.expiresInMinutes || 15) * 60 * 1000,
  ).toISOString();

  const { data, error } = await supabase
    .from("pix_charges")
    .insert({
      company_id: params.companyId,
      sale_id: params.saleId || null,
      txid,
      amount: Number(params.amount.toFixed(2)),
      copy_paste: copyPaste,
      status: "pending",
      expires_at: expiresAt,
    })
    .select("*")
    .single();

  if (error) throw error;
  return data as DynamicPixCharge;
}

export function subscribePixConfirmation(
  txid: string,
  onConfirmed: (charge: DynamicPixCharge) => void,
): () => void {
  const channel = supabase
    .channel(`pix-charge-${txid}`)
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "pix_charges",
        filter: `txid=eq.${txid}`,
      },
      (payload) => {
        const updated = payload.new as DynamicPixCharge;
        if (updated?.status === "paid") {
          onConfirmed(updated);
        }
      },
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

export async function confirmPixChargeManuallyOrWebhook(txid: string): Promise<void> {
  const { error } = await supabase
    .from("pix_charges")
    .update({ status: "paid", paid_at: new Date().toISOString() })
    .eq("txid", txid);
  if (error) throw error;
}
