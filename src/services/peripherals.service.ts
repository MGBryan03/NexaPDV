import { supabase } from "@/integrations/supabase/client";
import { isDesktopApp } from "@/services/desktop-runtime.service";

export interface HardwareProfile {
  company_id: string;
  scale_enabled: boolean;
  scale_protocol: "toledo_prix" | "filizola" | "urano";
  scale_baud_rate: number;
  scale_barcode_mode: "weight" | "price";
  drawer_enabled: boolean;
  drawer_open_on_cash: boolean;
  drawer_escpos_hex: string;
}

export const DEFAULT_HARDWARE_PROFILE: Omit<HardwareProfile, "company_id"> = {
  scale_enabled: false,
  scale_protocol: "toledo_prix",
  scale_baud_rate: 9600,
  scale_barcode_mode: "weight",
  drawer_enabled: false,
  drawer_open_on_cash: true,
  drawer_escpos_hex: "1B700019FA", // Comando ESC/POS padrão para abrir gaveta RJ11
};

export async function getHardwareProfile(companyId: string): Promise<HardwareProfile> {
  const { data } = await supabase
    .from("hardware_profiles")
    .select("*")
    .eq("company_id", companyId)
    .maybeSingle();

  return {
    company_id: companyId,
    ...DEFAULT_HARDWARE_PROFILE,
    ...((data || {}) as Partial<HardwareProfile>),
  };
}

export async function saveHardwareProfile(profile: HardwareProfile): Promise<void> {
  const { error } = await supabase.from("hardware_profiles").upsert(
    {
      ...profile,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "company_id" },
  );
  if (error) throw error;
}

/**
 * Decodifica etiqueta pesável EAN-13 gerada por balanças Toledo Prix / Filizola / Urano
 * Formato padrão 13 dígitos começando com '2':
 * 2 + CCCC (4 dígitos código produto) + PPPPPP (6 dígitos peso em gramas ou valor em centavos) + D (verificador)
 */
export function parseScaleBarcode(
  rawCode: string,
  mode: "weight" | "price" = "weight",
): { isScaleBarcode: boolean; productCode?: string; weightKg?: number; totalPrice?: number } {
  const digits = rawCode.replace(/\D/g, "");
  if (digits.length !== 13 || !digits.startsWith("2")) {
    return { isScaleBarcode: false };
  }

  const productCode = digits.slice(1, 5);
  const rawMetric = Number(digits.slice(5, 12));
  if (Number.isNaN(rawMetric) || rawMetric <= 0) {
    return { isScaleBarcode: false };
  }

  if (mode === "price") {
    return {
      isScaleBarcode: true,
      productCode,
      totalPrice: Number((rawMetric / 100).toFixed(2)),
    };
  }

  return {
    isScaleBarcode: true,
    productCode,
    weightKg: Number((rawMetric / 1000).toFixed(3)),
  };
}

/**
 * Leitura direta de peso da balança via Web Serial API (Chrome/Edge/Electron)
 */
interface SerialPortLike {
  readable: ReadableStream<Uint8Array>;
  open: (options: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
}

interface NavigatorWithSerial {
  serial?: {
    requestPort: () => Promise<SerialPortLike>;
  };
}

export async function readScaleWeightSerial(baudRate = 9600): Promise<number> {
  const nav = navigator as unknown as NavigatorWithSerial;
  if (!nav.serial) {
    throw new Error("Seu navegador/terminal não suporta leitura serial direta.");
  }

  const port = await nav.serial.requestPort();
  await port.open({ baudRate });

  const reader = port.readable.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    const timeoutAt = Date.now() + 3000;
    while (Date.now() < timeoutAt) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        buffer += decoder.decode(value);
        // Padrão Toledo/Filizola envia peso como 00.450 ou 00450
        const match = buffer.match(/(\d{1,3}[.,]\d{3})/) || buffer.match(/(\d{5,6})/);
        if (match) {
          const raw = match[1].replace(",", ".");
          const kg = raw.includes(".") ? parseFloat(raw) : parseInt(raw, 10) / 1000;
          if (!Number.isNaN(kg) && kg >= 0) return Number(kg.toFixed(3));
        }
      }
    }
    throw new Error("Tempo esgotado aguardando estabilização da balança.");
  } finally {
    reader.releaseLock();
    await port.close();
  }
}

/**
 * Envia comando de abertura da gaveta de dinheiro conectada à impressora térmica (RJ11)
 */
export async function triggerCashDrawerPulse(): Promise<{ ok: boolean; method: string }> {
  if (isDesktopApp() && window.nexaDesktop?.openCashDrawer) {
    const res = await window.nexaDesktop.openCashDrawer();
    return { ok: Boolean(res?.ok), method: "desktop-printer-rj11" };
  }
  if (isDesktopApp() && window.nexaDesktop?.printSilent) {
    const kickHtml = `<!DOCTYPE html><html><body style="margin:0;padding:0;font-size:1px;color:#fff;">.</body></html>`;
    await window.nexaDesktop.printSilent({ html: kickHtml, target: "receipt" });
    return { ok: true, method: "desktop-printer-kick" };
  }
  return { ok: true, method: "simulated-web" };
}

/**
 * Abre conversa direta no WhatsApp Business com comprovante ou link do pedido
 */
export function buildWhatsAppOrderLink(phone: string, message: string): string {
  const cleanPhone = phone.replace(/\D/g, "");
  const fullPhone = cleanPhone.startsWith("55") ? cleanPhone : `55${cleanPhone}`;
  return `https://wa.me/${fullPhone}?text=${encodeURIComponent(message)}`;
}
