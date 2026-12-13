export interface PixPayloadParams {
  pixKey: string;
  merchantName: string;
  merchantCity: string;
  amount?: number;
  txid?: string;
}

function formatEMVField(id: string, value: string): string {
  const len = String(value.length).padStart(2, "0");
  return `${id}${len}${value}`;
}

function sanitizePixText(text: string, maxLength: number): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9 ]/g, "")
    .trim()
    .toUpperCase()
    .slice(0, maxLength);
}

function sanitizePixKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  // Se for e-mail ou chave aleatória (EVP), mantém como está
  if (
    trimmed.includes("@") ||
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed)
  ) {
    return trimmed;
  }
  // Remove máscaras de CPF/CNPJ/telefone; se parecer telefone BR sem +55, adiciona +55
  const digitsOnly = trimmed.replace(/\D/g, "");
  if (trimmed.startsWith("+")) {
    return `+${digitsOnly}`;
  }
  if (
    (digitsOnly.length === 10 || digitsOnly.length === 11) &&
    !trimmed.includes(".") &&
    !trimmed.includes("-")
  ) {
    return `+55${digitsOnly}`;
  }
  return digitsOnly || trimmed;
}

function computeCRC16CCITT(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export function buildPixCopyPastePayload({
  pixKey,
  merchantName,
  merchantCity,
  amount,
  txid = "***",
}: PixPayloadParams): string {
  const cleanKey = sanitizePixKey(pixKey);
  if (!cleanKey) return "";

  const cleanName = sanitizePixText(merchantName || "NEXAPDV", 25) || "NEXAPDV";
  const cleanCity = sanitizePixText(merchantCity || "SAO PAULO", 15) || "SAO PAULO";
  const cleanTxid =
    txid === "***" ? "***" : txid.replace(/[^a-zA-Z0-9]/g, "").slice(0, 25) || "***";

  const merchantAccountInfo =
    formatEMVField("00", "br.gov.bcb.pix") + formatEMVField("01", cleanKey);

  let payload = "";
  payload += formatEMVField("00", "01"); // Payload Format Indicator
  payload += formatEMVField("26", merchantAccountInfo); // Merchant Account Information
  payload += formatEMVField("52", "0000"); // Merchant Category Code
  payload += formatEMVField("53", "986"); // Currency (986 = BRL)

  if (amount && Number(amount) > 0) {
    payload += formatEMVField("54", Number(amount).toFixed(2));
  }

  payload += formatEMVField("58", "BR"); // Country Code
  payload += formatEMVField("59", cleanName); // Merchant Name
  payload += formatEMVField("60", cleanCity); // Merchant City
  payload += formatEMVField("62", formatEMVField("05", cleanTxid)); // Additional Data Field (TXID)
  payload += "6304"; // CRC16 header

  const crc = computeCRC16CCITT(payload);
  return `${payload}${crc}`;
}
