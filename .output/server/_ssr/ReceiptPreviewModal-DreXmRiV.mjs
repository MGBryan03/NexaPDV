import { r as __toESM } from "../_runtime.mjs";
import { n as brl, r as dateTime, t as PAYMENT_LABEL } from "./format-DnxzoqY8.mjs";
import { u as require_react } from "../_libs/@floating-ui/react-dom+[...].mjs";
import { o as require_jsx_runtime } from "../_libs/@radix-ui/react-collection+[...].mjs";
import { t as Button } from "./button-DRsC1qZi.mjs";
import { n as toast } from "../_libs/sonner.mjs";
import { H as Printer, Jt as CircleCheck, L as RotateCcw, kt as FileDown, m as TriangleAlert } from "../_libs/lucide-react.mjs";
import { t as Badge } from "./badge-D38b0D5K.mjs";
import { a as DialogHeader, i as DialogFooter, n as DialogContent, o as DialogTitle, t as Dialog } from "./dialog-BPffzP9G.mjs";
import { t as isDesktopApp } from "./desktop-runtime.service-DjACy8LG.mjs";
import { i as registerReceiptPrint } from "./receipt.repository-DDZuFJQ5.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/ReceiptPreviewModal-DreXmRiV.mjs
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
function formatReceiptNumber(num) {
	return String(Math.max(1, Math.floor(Number(num) || 1))).padStart(6, "0");
}
function escapeHtml(str) {
	return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function buildBarcodeSvg(codeText) {
	const digits = codeText.replace(/\D/g, "") || "000001";
	let bars = "";
	let x = 2;
	for (let i = 0; i < 36; i++) {
		const w = (digits.charCodeAt(i % digits.length) + i) % 3 === 0 ? 3 : 1.5;
		if (i % 2 === 0) bars += `<rect x="${x}" y="0" width="${w}" height="34" fill="#000" />`;
		x += w + 1.5;
	}
	return `<svg width="${Math.ceil(x)}" height="36" viewBox="0 0 ${Math.ceil(x)} 36" xmlns="http://w3.org">${bars}</svg>`;
}
function buildThermalReceiptHtml(payload, settings) {
	const is58 = settings.paper_width === "58mm";
	const pageMm = is58 ? "58mm" : "80mm";
	const contentMm = is58 ? "48mm" : "72mm";
	const formattedNum = formatReceiptNumber(payload.receiptNumber);
	const methodLabel = PAYMENT_LABEL[payload.method] || payload.method.toUpperCase();
	const itemsRows = payload.items.map((it) => {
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
	}).join("");
	const secondCopyBanner = payload.isSecondCopy || payload.copyNumber && payload.copyNumber > 1 ? `<div class="copy-badge">*** SEGUNDA VIA ***</div>` : "";
	const barcodeBlock = settings.show_barcode ? `<div class="barcode-wrap">${buildBarcodeSvg(formattedNum)}</div>` : "";
	return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8" />
<title>Cupom #${formattedNum}</title>
<style>
  @page { size: ${pageMm} auto; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: ${contentMm};
    max-width: ${contentMm};
    margin: 0 auto;
    padding: 2.5mm 1.5mm;
    font-family: "Courier New", Courier, monospace;
    font-size: ${is58 ? "10.5px" : "12px"};
    line-height: 1.3;
    color: #000;
    background: #fff;
  }
  .center { text-align: center; }
  .bold { font-weight: 700; }
  .store-title {
    font-size: ${is58 ? "13px" : "15px"};
    font-weight: 700;
    text-transform: uppercase;
    margin-bottom: 2px;
  }
  .meta { font-size: ${is58 ? "9.5px" : "10.5px"}; word-break: break-word; }
  .dash { border-top: 1px dashed #000; margin: 5px 0; }
  .row { display: flex; justify-content: space-between; align-items: baseline; gap: 4px; }
  .item-block { margin-bottom: 4px; }
  .item-name { font-weight: 700; word-break: break-word; }
  .total-row {
    display: flex;
    justify-content: space-between;
    font-size: ${is58 ? "13px" : "15px"};
    font-weight: 700;
    margin: 3px 0;
  }
  .copy-badge {
    text-align: center;
    font-weight: 700;
    border: 1px solid #000;
    padding: 2px 4px;
    margin: 5px 0;
    font-size: 10px;
  }
  .barcode-wrap { display: flex; justify-content: center; margin: 6px 0 3px; }
  .footer { text-align: center; margin-top: 6px; font-weight: 700; }
  .legal { text-align: center; font-size: 9px; margin-top: 2px; }
</style>
</head>
<body>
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
    <div class="bold">Venda #${formattedNum}</div>
  </div>

  ${secondCopyBanner}

  ${payload.customerName || payload.customerAddress || payload.customerPhone ? `<div class="dash"></div>
         <div class="meta">
           ${payload.customerName ? `<div>Cliente: <strong>${escapeHtml(payload.customerName.toUpperCase())}</strong></div>` : ""}
           ${payload.customerPhone ? `<div>Tel: ${escapeHtml(payload.customerPhone)}</div>` : ""}
           ${payload.customerAddress ? `<div>Endereço: ${escapeHtml(payload.customerAddress.toUpperCase())}</div>` : ""}
         </div>` : ""}

  <div class="dash"></div>
  ${itemsRows}
  <div class="dash"></div>

  <div class="row"><span>Subtotal</span><span>${brl(payload.subtotal)}</span></div>
  ${(payload.discount || 0) > 0 ? `<div class="row"><span>Desconto</span><span>- ${brl(payload.discount)}</span></div>` : ""}
  ${(payload.surcharge || 0) > 0 ? `<div class="row"><span>Acréscimo</span><span>+ ${brl(payload.surcharge)}</span></div>` : ""}
  ${(payload.deliveryFee || 0) > 0 ? `<div class="row"><span>Taxa Entrega</span><span>+ ${brl(payload.deliveryFee)}</span></div>` : ""}
  ${(payload.serviceFee || 0) > 0 ? `<div class="row"><span>Taxa Serviço</span><span>+ ${brl(payload.serviceFee)}</span></div>` : ""}

  <div class="total-row">
    <span>TOTAL</span>
    <span>${brl(payload.total)}</span>
  </div>

  <div class="dash"></div>
  <div class="row"><span>Pagamento</span><span class="bold">${escapeHtml(methodLabel.toUpperCase())}</span></div>
  ${payload.amountPaid !== void 0 ? `<div class="row"><span>Valor pago</span><span>${brl(payload.amountPaid)}</span></div>` : ""}
  ${payload.change !== void 0 ? `<div class="row"><span>Troco</span><span>${brl(payload.change)}</span></div>` : ""}
  <div class="dash"></div>

  <div class="footer">${escapeHtml(settings.footer_message || "Obrigado e volte sempre!")}</div>
  ${barcodeBlock}
  <div class="legal">Documento sem valor fiscal</div>
</body>
</html>`;
}
function isElectronPrintAvailable() {
	return isDesktopApp() && Boolean(window.nexaDesktop?.printSilent);
}
async function listSystemPrinters() {
	if (!isDesktopApp() || !window.nexaDesktop?.listPrinters) return [];
	try {
		const list = await window.nexaDesktop.listPrinters();
		return Array.isArray(list) ? list.map((p) => p.name) : [];
	} catch {
		return [];
	}
}
async function executeReceiptPrint(payload, settings) {
	const html = buildThermalReceiptHtml(payload, settings);
	if (isDesktopApp() && window.nexaDesktop?.printSilent) try {
		const station = await window.nexaDesktop.getStationInfo();
		if (settings.silent_print !== false && station?.printerPrefs?.silentPrint !== false) {
			if (!(await window.nexaDesktop.printSilent({
				html,
				target: payload.target || "receipt",
				printerName: settings.printer_name || void 0
			}))?.ok) return {
				ok: false,
				mode: "electron",
				error: "Falha na impressora térmica configurada na estação."
			};
			return {
				ok: true,
				mode: "electron"
			};
		}
	} catch (err) {
		return {
			ok: false,
			mode: "electron",
			error: err instanceof Error ? err.message : "Erro ao comunicar com a impressora."
		};
	}
	return new Promise((resolve) => {
		try {
			const iframe = document.createElement("iframe");
			iframe.style.position = "fixed";
			iframe.style.right = "0";
			iframe.style.bottom = "0";
			iframe.style.width = "0";
			iframe.style.height = "0";
			iframe.style.border = "0";
			document.body.appendChild(iframe);
			const doc = iframe.contentWindow?.document;
			if (!doc || !iframe.contentWindow) {
				document.body.removeChild(iframe);
				resolve({
					ok: false,
					mode: "browser",
					error: "Não foi possível abrir a janela de impressão."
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
					resolve({
						ok: true,
						mode: "browser"
					});
				} catch {
					if (document.body.contains(iframe)) document.body.removeChild(iframe);
					resolve({
						ok: false,
						mode: "browser",
						error: "Impressão cancelada ou indisponível."
					});
				}
			}, 250);
		} catch {
			resolve({
				ok: false,
				mode: "browser",
				error: "Erro inesperado ao preparar impressão."
			});
		}
	});
}
function downloadReceiptPdf(payload, settings) {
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
function ReceiptPreviewModal({ open, onOpenChange, data, settings, printError, onPrinted }) {
	const [printing, setPrinting] = (0, import_react.useState)(false);
	if (!data) return null;
	const is58 = settings.paper_width === "58mm";
	const formattedNum = formatReceiptNumber(data.receiptNumber);
	const methodLabel = PAYMENT_LABEL[data.method] || data.method.toUpperCase();
	async function handlePrint(forceSecondCopy = false) {
		if (!data) return;
		setPrinting(true);
		try {
			let copyCount = data.copyNumber || 1;
			if (data.saleId) try {
				copyCount = await registerReceiptPrint(data.saleId);
			} catch {
				copyCount = forceSecondCopy ? copyCount + 1 : copyCount;
			}
			else if (forceSecondCopy) copyCount = 2;
			const payloadToPrint = {
				...data,
				isSecondCopy: forceSecondCopy || data.isSecondCopy || copyCount > 1,
				copyNumber: copyCount
			};
			const res = await executeReceiptPrint(payloadToPrint, settings);
			if (!res.ok) {
				toast.error(res.error || "Não foi possível imprimir o cupom.");
				return;
			}
			toast.success(payloadToPrint.isSecondCopy ? `2ª via do cupom #${formattedNum} enviada para impressão!` : `Cupom #${formattedNum} enviado para impressão!`);
			onPrinted?.(copyCount);
		} finally {
			setPrinting(false);
		}
	}
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Dialog, {
		open,
		onOpenChange,
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogContent, {
			className: "max-w-lg max-h-[92vh] overflow-y-auto",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogHeader, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center justify-between gap-2 pr-6",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogTitle, {
						className: "uppercase",
						children: ["Cupom #", formattedNum]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Badge, {
						variant: "outline",
						className: "font-mono text-[11px]",
						children: ["Impressão Térmica ", settings.paper_width]
					})]
				}) }),
				printError ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(TriangleAlert, { className: "h-4 w-4 shrink-0 text-amber-400 mt-0.5" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "font-bold",
						children: "Venda salva, mas a impressão falhou:"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { children: printError })] })]
				}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleCheck, { className: "h-4 w-4 shrink-0" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Venda confirmada e salva no banco. Reimprimir não duplica a venda." })]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "flex justify-center rounded-xl bg-neutral-900/80 p-4 border",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "bg-white text-black font-mono shadow-2xl p-4 transition-all",
						style: {
							width: is58 ? "230px" : "305px",
							fontSize: is58 ? "11px" : "12px",
							lineHeight: 1.35
						},
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "text-center space-y-0.5",
								children: [
									settings.logo_url && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("img", {
										src: settings.logo_url,
										alt: "Logo",
										className: "mx-auto max-h-10 object-contain mb-1"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "font-bold text-sm uppercase",
										children: settings.store_name || "SUA EMPRESA"
									}),
									settings.phone && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "text-[10px]",
										children: ["Tel: ", settings.phone]
									}),
									settings.pix_key && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "text-[10px] font-bold",
										children: ["Pix: ", settings.pix_key]
									}),
									settings.address && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "text-[10px]",
										children: settings.address
									}),
									settings.city && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "text-[10px] uppercase",
										children: settings.city
									}),
									settings.cnpj && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "text-[10px]",
										children: ["CNPJ: ", settings.cnpj]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "text-[10px] pt-1",
										children: "Cupom não fiscal"
									}),
									data.createdAt && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "text-[10px]",
										children: dateTime(data.createdAt)
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "font-bold",
										children: ["Venda #", formattedNum]
									})
								]
							}),
							(data.isSecondCopy || data.copyNumber && data.copyNumber > 1) && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "my-2 border border-black text-center font-bold text-[10px] py-0.5",
								children: "*** SEGUNDA VIA ***"
							}),
							(data.customerName || data.customerAddress || data.customerPhone) && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "border-t border-dashed border-black my-2" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "text-[10px] space-y-0.5",
								children: [
									data.customerName && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: ["Cliente: ", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "font-bold uppercase",
										children: data.customerName
									})] }),
									data.customerPhone && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: ["Tel: ", data.customerPhone] }),
									data.customerAddress && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: ["Endereço: ", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "uppercase",
										children: data.customerAddress
									})] })
								]
							})] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "border-t border-dashed border-black my-2" }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "space-y-1.5",
								children: data.items.map((it, i) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "font-bold uppercase break-words",
									children: it.name
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex justify-between",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [
										it.qty,
										" x ",
										brl(it.price)
									] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: brl(it.qty * it.price) })]
								})] }, i))
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "border-t border-dashed border-black my-2" }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "space-y-0.5",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "flex justify-between",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Subtotal" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: brl(data.subtotal) })]
									}),
									(data.discount || 0) > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "flex justify-between",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Desconto" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: ["- ", brl(data.discount)] })]
									}),
									(data.surcharge || 0) > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "flex justify-between",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Acréscimo" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: ["+ ", brl(data.surcharge)] })]
									}),
									(data.deliveryFee || 0) > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "flex justify-between",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Taxa Entrega" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: ["+ ", brl(data.deliveryFee)] })]
									}),
									(data.serviceFee || 0) > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "flex justify-between",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Taxa Serviço" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: ["+ ", brl(data.serviceFee)] })]
									})
								]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex justify-between font-bold text-sm mt-1",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "TOTAL" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: brl(data.total) })]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "border-t border-dashed border-black my-2" }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "space-y-0.5 text-[11px]",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "flex justify-between",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Pagamento" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											className: "font-bold uppercase",
											children: methodLabel
										})]
									}),
									data.amountPaid !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "flex justify-between",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Valor pago" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: brl(data.amountPaid) })]
									}),
									data.change !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "flex justify-between",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Troco" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: brl(data.change) })]
									})
								]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "border-t border-dashed border-black my-2" }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "text-center mt-2",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "font-bold",
										children: settings.footer_message || "Obrigado e volte sempre!"
									}),
									settings.show_barcode && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "my-2 flex justify-center",
										children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
											className: "flex h-8 items-stretch gap-[1.5px]",
											children: Array.from({ length: 34 }).map((_, idx) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
												className: "bg-black inline-block",
												style: { width: idx % 3 === 0 ? "2.5px" : "1px" }
											}, idx))
										})
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "text-[9px] text-neutral-600 mt-1",
										children: "Documento sem valor fiscal"
									})
								]
							})
						]
					})
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogFooter, {
					className: "flex-wrap gap-2 sm:justify-between",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
						type: "button",
						variant: "outline",
						onClick: () => downloadReceiptPdf(data, settings),
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(FileDown, { className: "h-4 w-4 mr-1.5" }), "Salvar PDF"]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex gap-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
							type: "button",
							variant: "secondary",
							disabled: printing,
							onClick: () => handlePrint(true),
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(RotateCcw, { className: "h-4 w-4 mr-1.5" }), "Imprimir 2ª Via"]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
							type: "button",
							disabled: printing,
							onClick: () => handlePrint(false),
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Printer, { className: "h-4 w-4 mr-1.5" }), printing ? "Imprimindo..." : "Imprimir Agora"]
						})]
					})]
				})
			]
		})
	});
}
//#endregion
export { listSystemPrinters as i, executeReceiptPrint as n, isElectronPrintAvailable as r, ReceiptPreviewModal as t };
