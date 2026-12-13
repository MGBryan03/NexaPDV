import { supabase } from "@/integrations/supabase/client";

/**
 * Pix ESTÁTICO (38.13): BR Code montado localmente a partir da chave da loja
 * e do valor. Não é cobrança dinâmica de PSP e não comprova recebimento.
 * A cobrança nasce `pending` (cobrança gerada); a confirmação é manual do
 * operador, registrada na venda como `manual_registered`. Só um webhook
 * assinado de provedor pode marcar `paid` (fase 29/37.15) — nenhum caminho
 * do frontend confirma Pix.
 */
export interface StaticPixCharge {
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

export async function createStaticPixCharge(params: {
  companyId: string;
  pixKey: string;
  merchantName: string;
  merchantCity?: string;
  amount: number;
  saleId?: string;
  expiresInMinutes?: number;
}): Promise<StaticPixCharge> {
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
  return data as StaticPixCharge;
}

/**
 * Observa confirmação vinda do provedor (webhook assinado atualiza
 * `pix_charges` no servidor). Sem provedor integrado, nada aqui confirma:
 * o operador confirma manualmente no fechamento da venda.
 */
export function subscribeStaticPixProviderConfirmation(
  txid: string,
  onConfirmed: (charge: StaticPixCharge) => void,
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
        const updated = payload.new as StaticPixCharge;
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
