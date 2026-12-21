import type { ReceiptSettings } from "@/repositories/receipt.repository";
import { brl, dateTime, PAYMENT_LABEL } from "@/utils/format";
import { isDesktopApp } from "@/services/desktop-runtime.service";

export interface ReceiptLineItem {
  name: string;
  qty: number;
  price: number;
}

export interface PrintableReceiptPayload {
  saleId?: string;
  receiptNumber: number;
  /**
   * Venda offline (38.18): comprovante provisório identificado pela
   * operação, sem número de venda fictício.
   */
  offlineOperationId?: string;
  createdAt?: string;
  items: ReceiptLineItem[];
  subtotal: number;
  discount?: number;
  surcharge?: number;
  deliveryFee?: number;
  serviceFee?: number;
  total: number;
  method: string;
  amountPaid?: number;
  change?: number;
  customerName?: string;
  customerAddress?: string;
  customerPhone?: string;
  operatorName?: string;
  isSecondCopy?: boolean;
  copyNumber?: number;
  target?: "receipt" | "kitchen";
}

export function formatReceiptNumber(num: number): string {
  return String(Math.max(1, Math.floor(Number(num) || 1))).padStart(6, "0");
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildBarcodeSvg(codeText: string): string {
  const digits = codeText.replace(/\D/g, "") || "000001";
  let bars = "";
  let x = 2;
  for (let i = 0; i < 36; i++) {
    const ch = digits.charCodeAt(i % digits.length);
    const w = (ch + i) % 3 === 0 ? 3 : 1.5;
    if (i % 2 === 0) {
      bars += `<rect x="${x}" y="0" width="${w}" height="34" fill="#000" />`;
    }
    x += w + 1.5;
  }
  return `<svg width="${Math.ceil(x)}" height="36" viewBox="0 0 ${Math.ceil(x)} 36" xmlns="http://w3.org">${bars}</svg>`;
}

export type Pos58Profile = "standard" | "compact" | "left0";

export function getPos58Profile(): Pos58Profile {
  if (typeof window !== "undefined") {
    try {
      const p = localStorage.getItem("nexapdv:pos58-profile");
      if (p === "compact" || p === "left0" || p === "standard") return p;
    } catch {
      // ignora
    }
  }
  return "standard";
}

export function resolvePaperWidth(settings: Pick<ReceiptSettings, "paper_width" | "printer_name">): "58mm" | "80mm" {
  if (settings.printer_name && /(pos[-_ ]?58|58mm|mtp[-_ ]?(ii|2)|mini)/i.test(settings.printer_name)) {
    return "58mm";
  }
  if (settings.paper_width === "58mm" || settings.paper_width === "80mm") {
    return settings.paper_width;
  }
  if (typeof window !== "undefined") {
    try {
      const saved = localStorage.getItem("nexapdv:paper-width");
      if (saved === "58mm" || saved === "80mm") return saved;
    } catch {
      // ignora
    }
  }
  return "58mm";
}

export function buildThermalReceiptHtml(
  payload: PrintableReceiptPayload,
  settings: ReceiptSettings,
): string {
  const effectiveWidth = resolvePaperWidth(settings);
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem("nexapdv:paper-width", effectiveWidth);
    } catch {
      // ignora restrição de storage
    }
  }
  const is58 = effectiveWidth === "58mm";
  const pageMm = is58 ? "58mm" : "80mm";
  // Documento deliberadamente simples: texto puro, medidas fixas e
  // deslocamento esquerdo seguro. Sem unidades de viewport/container,
  // script de medição ou centralização em viewport desconhecida.
  // No POS58, logo e código de barras também ficam fora: o driver do
  // cliente imprimiu dados gráficos como caracteres de lixo/NVLogo.
  const profile58 = is58 ? getPos58Profile() : "standard";
  const contentMm = !is58 ? "62mm" : profile58 === "compact" ? "32mm" : profile58 === "left0" ? "42mm" : "38mm";
  const leftMm = !is58 ? "6mm" : profile58 === "compact" ? "2mm" : profile58 === "left0" ? "1mm" : "7mm";
  const fontBase = !is58 ? "11px" : profile58 === "compact" ? "8.5px" : "10px";
  const fontMeta = !is58 ? "10px" : profile58 === "compact" ? "8px" : "9px";
  const fontBig = !is58 ? "15px" : profile58 === "compact" ? "10.5px" : "12px";
  const formattedNum = formatReceiptNumber(payload.receiptNumber);
  const methodLabel =
    (PAYMENT_LABEL as Record<string, string>)[payload.method] || payload.method.toUpperCase();

  const itemsRows = payload.items
    .map((it) => {
      const lineTotal = brl(it.qty * it.price);
      const unitFormatted = brl(it.price);
      return `
        <div class="item-block">
          <div class="item-name">${escapeHtml(it.name.toUpperCase())}</div>
          <table class="row"><tr><td class="label">${it.qty} x ${unitFormatted}</td><td class="value">${lineTotal}</td></tr></table>
        </div>
      `;
    })
    .join("");

  const secondCopyBanner =
    payload.isSecondCopy || (payload.copyNumber && payload.copyNumber > 1)
      ? `<div class="copy-badge">*** SEGUNDA VIA ***</div>`
      : "";

  const barcodeBlock =
    !is58 && settings.show_barcode && !payload.offlineOperationId
      ? `<div class="barcode-wrap">${buildBarcodeSvg(formattedNum)}</div>`
      : "";
  const saleLabel = payload.offlineOperationId
    ? `Comprovante provisório offline<br />Operação ${escapeHtml(payload.offlineOperationId)}`
    : `Venda #${formattedNum}`;

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8" />
<title>${payload.offlineOperationId ? "Comprovante provisório offline" : `Cupom #${formattedNum}`}</title>
<style>
  @page { size: ${pageMm} auto; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: ${pageMm}; margin: 0; padding: 0; background: #fff; -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
  .receipt {
    width: ${contentMm};
    max-width: ${contentMm};
    margin: 0 0 0 ${leftMm};
    padding: 2.5mm 1mm;
    font-family: Arial, Helvetica, sans-serif;
    font-size: ${fontBase};
    font-weight: 700;
    line-height: 1.35;
    letter-spacing: 0;
    color: #000;
    background: #fff;
    opacity: 1;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  table.row { width: 100%; border-collapse: collapse; table-layout: fixed; }
  table.row td { vertical-align: top; padding: 0; overflow-wrap: break-word; }
  table.row td.label { width: 58%; text-align: left; }
  table.row td.value { width: 42%; text-align: right; white-space: nowrap; }
  img { max-width: 100%; }
  svg { max-width: 100%; height: auto; }
  .center { text-align: center; }
  .bold { font-weight: 700; }
  .store-title {
    font-size: ${fontBig};
    overflow-wrap: break-word;
    font-weight: 800;
    text-transform: uppercase;
    margin-bottom: 2px;
  }
  .meta { font-size: ${fontMeta}; overflow-wrap: break-word; }
  .dash { border-top: 2px dashed #000; margin: 5px 0; }
  .item-block { margin-bottom: 4px; }
  .item-name { font-weight: 800; overflow-wrap: break-word; }
  .total-row { font-size: ${fontBig}; font-weight: 800; margin: 3px 0; }
  .copy-badge {
    text-align: center;
    font-weight: 700;
    border: 2px solid #000;
    padding: 2px 4px;
    margin: 5px 0;
    font-size: 9.5px;
    overflow-wrap: break-word;
  }
  .barcode-wrap { text-align: center; margin: 6px 0 3px; }
  .footer { text-align: center; margin-top: 6px; font-weight: 700; overflow-wrap: break-word; }
  .legal { text-align: center; font-size: ${fontMeta}; margin-top: 2px; overflow-wrap: break-word; }
</style>
</head>
<body>
<main class="receipt">
  <div class="center">
    ${!is58 && settings.logo_url ? `<img src="${escapeHtml(settings.logo_url)}" style="max-height:36px;margin-bottom:3px;" />` : ""}
    <div class="store-title">${escapeHtml(settings.store_name || "SUA EMPRESA")}</div>
    ${settings.phone ? `<div class="meta">Tel: ${escapeHtml(settings.phone)}</div>` : ""}
    ${settings.pix_key ? `<div class="meta bold">Pix: ${escapeHtml(settings.pix_key)}</div>` : ""}
    ${settings.address ? `<div class="meta">${escapeHtml(settings.address)}</div>` : ""}
    ${settings.city ? `<div class="meta">${escapeHtml(settings.city.toUpperCase())}</div>` : ""}
    ${settings.cnpj ? `<div class="meta">CNPJ: ${escapeHtml(settings.cnpj)}</div>` : ""}
    <div class="meta" style="margin-top:3px;">Cupom não fiscal</div>
    ${payload.createdAt ? `<div class="meta">${escapeHtml(dateTime(payload.createdAt))}</div>` : ""}
    <div class="bold">${saleLabel}</div>
  </div>

  ${secondCopyBanner}

  ${
    payload.customerName?.trim() || payload.customerAddress?.trim() || payload.customerPhone?.trim()
      ? `<div class="dash"></div>
         <div class="meta">
           ${payload.customerName?.trim() ? `<div>Cliente: <strong>${escapeHtml(payload.customerName.trim().toUpperCase())}</strong></div>` : ""}
           ${payload.customerPhone?.trim() ? `<div>Tel: ${escapeHtml(payload.customerPhone.trim())}</div>` : ""}
           ${payload.customerAddress?.trim() ? `<div>Endereço: ${escapeHtml(payload.customerAddress.trim().toUpperCase())}</div>` : ""}
         </div>`
      : ""
  }

  <div class="dash"></div>
  ${itemsRows}
  <div class="dash"></div>

  <table class="row"><tr><td class="label">Subtotal</td><td class="value">${brl(payload.subtotal)}</td></tr></table>
  ${(payload.discount || 0) > 0 ? `<table class="row"><tr><td class="label">Desconto</td><td class="value">- ${brl(payload.discount!)}</td></tr></table>` : ""}
  ${(payload.surcharge || 0) > 0 ? `<table class="row"><tr><td class="label">Acréscimo</td><td class="value">+ ${brl(payload.surcharge!)}</td></tr></table>` : ""}
  ${(payload.deliveryFee || 0) > 0 ? `<table class="row"><tr><td class="label">Taxa Entrega</td><td class="value">+ ${brl(payload.deliveryFee!)}</td></tr></table>` : ""}
  ${(payload.serviceFee || 0) > 0 ? `<table class="row"><tr><td class="label">Taxa Serviço</td><td class="value">+ ${brl(payload.serviceFee!)}</td></tr></table>` : ""}

  <table class="row total-row"><tr><td class="label">TOTAL</td><td class="value">${brl(payload.total)}</td></tr></table>

  <div class="dash"></div>
  <table class="row"><tr><td class="label">Pagamento</td><td class="value">${escapeHtml(methodLabel.toUpperCase())}</td></tr></table>
  ${payload.amountPaid !== undefined ? `<table class="row"><tr><td class="label">Valor pago</td><td class="value">${brl(payload.amountPaid)}</td></tr></table>` : ""}
  ${payload.change !== undefined ? `<table class="row"><tr><td class="label">Troco</td><td class="value">${brl(payload.change)}</td></tr></table>` : ""}
  <div class="dash"></div>

  <div class="footer">${escapeHtml(settings.footer_message || "Obrigado e volte sempre!")}</div>
  ${barcodeBlock}
  ${payload.offlineOperationId ? '<div class="legal">Pagamento registrado manualmente, pendente de conferência. Documento fiscal pendente de emissão online.</div>' : ""}
  <div class="legal">Documento sem valor fiscal</div>
</main>

</body>
</html>`;
}

export function isElectronPrintAvailable(): boolean {
  return isDesktopApp() && Boolean(window.nexaDesktop?.printSilent);
}

export async function listSystemPrinters(): Promise<string[]> {
  if (!isDesktopApp() || !window.nexaDesktop?.listPrinters) return [];
  try {
    const list = await window.nexaDesktop.listPrinters();
    return Array.isArray(list) ? list.map((p) => p.name) : [];
  } catch {
    return [];
  }
}

export async function executeReceiptPrint(
  payload: PrintableReceiptPayload,
  settings: ReceiptSettings,
): Promise<{ ok: boolean; mode: "electron" | "browser"; error?: string }> {
  const html = buildThermalReceiptHtml(payload, settings);

  // Impressão silenciosa nativa no NexaPDV Desktop Windows
  if (isDesktopApp() && window.nexaDesktop?.printSilent) {
    try {
      const station = await window.nexaDesktop.getStationInfo();
      const useSilent =
        settings.silent_print !== false && station?.printerPrefs?.silentPrint !== false;

      if (useSilent) {
        const res = await window.nexaDesktop.printSilent({
          html,
          target: payload.target || "receipt",
          printerName: settings.printer_name || undefined,
        });
        if (!res?.ok) {
          return {
            ok: false,
            mode: "electron",
            error: "Falha na impressora térmica configurada na estação.",
          };
        }
        return { ok: true, mode: "electron" };
      }
    } catch (err) {
      return {
        ok: false,
        mode: "electron",
        error: err instanceof Error ? err.message : "Erro ao comunicar com a impressora.",
      };
    }
  }

  // Fallback padrão para navegador web (ou quando impressão silenciosa está desmarcada)
  return new Promise((resolve) => {
    try {
      const iframe = document.createElement("iframe");
      // Iframe na largura do papel, sem script de medição/ajuste.
      iframe.style.position = "fixed";
      iframe.style.left = "0";
      iframe.style.top = "0";
      iframe.style.width = resolvePaperWidth(settings) === "58mm" ? "58mm" : "80mm";
      iframe.style.maxWidth = iframe.style.width;
      iframe.style.height = "120mm";
      iframe.style.border = "0";
      iframe.style.opacity = "0";
      iframe.style.pointerEvents = "none";
      iframe.setAttribute("aria-hidden", "true");
      document.body.appendChild(iframe);

      const doc = iframe.contentWindow?.document;
      if (!doc || !iframe.contentWindow) {
        document.body.removeChild(iframe);
        resolve({
          ok: false,
          mode: "browser",
          error: "Não foi possível abrir a janela de impressão.",
        });
        return;
      }

      doc.open();
      doc.write(html);
      doc.close();

      setTimeout(() => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
          setTimeout(() => {
            if (document.body.contains(iframe)) document.body.removeChild(iframe);
          }, 1500);
          resolve({ ok: true, mode: "browser" });
        } catch {
          if (document.body.contains(iframe)) document.body.removeChild(iframe);
          resolve({ ok: false, mode: "browser", error: "Impressão cancelada ou indisponível." });
        }
      }, 250);
    } catch {
      resolve({ ok: false, mode: "browser", error: "Erro inesperado ao preparar impressão." });
    }
  });
}

export function downloadReceiptPdf(
  payload: PrintableReceiptPayload,
  settings: ReceiptSettings,
): void {
  const html = buildThermalReceiptHtml(payload, settings);
  const win = window.open("", "_blank", "width=420,height=720");
  if (!win) return;
  win.document.open();
  win.document.write(html);
  win.document.close();
  setTimeout(() => {
    win.focus();
    win.print();
  }, 300);
}
