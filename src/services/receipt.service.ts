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

export function buildThermalReceiptHtml(
  payload: PrintableReceiptPayload,
  settings: ReceiptSettings,
): string {
  if (typeof window !== "undefined" && settings.paper_width) {
    try {
      localStorage.setItem("nexapdv:paper-width", settings.paper_width);
    } catch {
      // ignora restrição de storage
    }
  }
  const is58 = settings.paper_width === "58mm";
  const pageMm = is58 ? "58mm" : "80mm";
  // Auto-ajuste POS58/POS80: a PÁGINA ocupa 100% da largura que o
  // driver entregar (58mm, área imprimível ~48mm ou outra) e o cupom
  // fica CENTRALIZADO nela com no máximo 44mm/68mm e respiro mínimo
  // de 2mm de cada lado. Antes html+body tinham 44mm: o margin:auto
  // não centralizava nada, o cupom nascia colado na borda esquerda do
  // papel — fora da área da cabeça térmica — e comia o lado esquerdo
  // inteiro (foto do Naldo 21/12, venda #000704).
  const contentMm = is58 ? "44mm" : "68mm";
  const contentWidth = `min(${contentMm}, calc(100% - 4mm))`;
  // Fonte acompanha a largura real da página (vw na impressão = papel):
  // página menor que o esperado reduz a fonte em vez de cortar.
  const fontBase = is58 ? "clamp(8.5px, 5vw, 11px)" : "clamp(9.5px, 4.2vw, 12.5px)";
  const fontMeta = is58 ? "clamp(8px, 4.6vw, 10px)" : "clamp(8.5px, 3.7vw, 11px)";
  const fontBig = is58 ? "clamp(11px, 6.4vw, 14px)" : "clamp(12px, 5.3vw, 16px)";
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
          <div class="row">
            <span>${it.qty} x ${unitFormatted}</span>
            <span>${lineTotal}</span>
          </div>
        </div>
      `;
    })
    .join("");

  const secondCopyBanner =
    payload.isSecondCopy || (payload.copyNumber && payload.copyNumber > 1)
      ? `<div class="copy-badge">*** SEGUNDA VIA ***</div>`
      : "";

  const barcodeBlock =
    settings.show_barcode && !payload.offlineOperationId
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
  html, body { width: 100%; max-width: 100%; margin: 0; padding: 0; overflow: hidden; }
  body { display: flex; justify-content: center; }
  .receipt {
    width: ${contentWidth};
    max-width: ${contentWidth};
    margin: 0 auto;
    padding: 2.5mm 1mm;
    overflow: hidden;
    /* Sans negrito rasteriza muito mais forte na térmica que Courier
       regular, que saía apagado/cinza nas fotos do cliente. */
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
    -webkit-font-smoothing: none;
    text-rendering: optimizeLegibility;
  }
  .row > span:last-child, .total-row > span:last-child {
    flex: 0 0 auto;
    white-space: nowrap;
    text-align: right;
  }
  .row > span:first-child, .total-row > span:first-child {
    min-width: 0;
    overflow-wrap: break-word;
  }
  img { max-width: 100%; filter: grayscale(1) contrast(2); }
  svg { max-width: 100%; height: auto; }
  .center { text-align: center; }
  .bold { font-weight: 700; }
  .store-title {
    font-size: ${fontBig};
    overflow-wrap: anywhere;
    font-weight: 800;
    text-transform: uppercase;
    margin-bottom: 2px;
  }
  .meta { font-size: ${fontMeta}; overflow-wrap: anywhere; }
  .dash { border-top: 2px dashed #000; margin: 5px 0; }
  .row { display: flex; justify-content: space-between; align-items: baseline; gap: 4px; }
  .item-block { margin-bottom: 4px; }
  .item-name { font-weight: 800; overflow-wrap: anywhere; }
  .total-row {
    display: flex;
    justify-content: space-between;
    gap: 4px;
    font-size: ${fontBig};
    font-weight: 800;
    margin: 3px 0;
  }
  .copy-badge {
    text-align: center;
    font-weight: 700;
    border: 2px solid #000;
    padding: 2px 4px;
    margin: 5px 0;
    font-size: 10px;
  }
  .barcode-wrap { display: flex; justify-content: center; margin: 6px 0 3px; }
  .footer { text-align: center; margin-top: 6px; font-weight: 700; overflow-wrap: anywhere; }
  .legal { text-align: center; font-size: ${fontMeta}; margin-top: 2px; overflow-wrap: anywhere; }
</style>
</head>
<body>
<main class="receipt">
  <div class="center">
    ${settings.logo_url ? `<img src="${escapeHtml(settings.logo_url)}" style="max-height:36px;margin-bottom:3px;" />` : ""}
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

  <div class="row"><span>Subtotal</span><span>${brl(payload.subtotal)}</span></div>
  ${(payload.discount || 0) > 0 ? `<div class="row"><span>Desconto</span><span>- ${brl(payload.discount!)}</span></div>` : ""}
  ${(payload.surcharge || 0) > 0 ? `<div class="row"><span>Acréscimo</span><span>+ ${brl(payload.surcharge!)}</span></div>` : ""}
  ${(payload.deliveryFee || 0) > 0 ? `<div class="row"><span>Taxa Entrega</span><span>+ ${brl(payload.deliveryFee!)}</span></div>` : ""}
  ${(payload.serviceFee || 0) > 0 ? `<div class="row"><span>Taxa Serviço</span><span>+ ${brl(payload.serviceFee!)}</span></div>` : ""}

  <div class="total-row">
    <span>TOTAL</span>
    <span>${brl(payload.total)}</span>
  </div>

  <div class="dash"></div>
  <div class="row"><span>Pagamento</span><span class="bold">${escapeHtml(methodLabel.toUpperCase())}</span></div>
  ${payload.amountPaid !== undefined ? `<div class="row"><span>Valor pago</span><span>${brl(payload.amountPaid)}</span></div>` : ""}
  ${payload.change !== undefined ? `<div class="row"><span>Troco</span><span>${brl(payload.change)}</span></div>` : ""}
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
      // Iframe com a largura real do papel (nunca 0): o layout de
      // impressão nasce na medida da bobina e o auto-ajuste centraliza.
      iframe.style.position = "fixed";
      iframe.style.left = "-10000px";
      iframe.style.top = "0";
      iframe.style.width = settings.paper_width === "58mm" ? "58mm" : "80mm";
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
