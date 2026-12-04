import { r as __toESM } from "../_runtime.mjs";
import { r as supabase } from "./client-DFD_BGiH.mjs";
import { t as require_lib } from "../_libs/qrcode.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/fiscal.service-WKqS6GJB.mjs
var import_lib = /* @__PURE__ */ __toESM(require_lib(), 1);
function validateFiscalReadiness(settings, docModel = "65") {
	const issues = [];
	if (String(settings.cnpj || "").replace(/\D/g, "").length !== 14) issues.push("CNPJ do estabelecimento deve conter 14 dígitos.");
	if (!settings.legal_name?.trim()) issues.push("Razão Social do emitente é obrigatória.");
	if (!settings.uf || settings.uf.trim().length !== 2) issues.push("UF do estabelecimento deve ser informada (ex: SP, MG, RJ).");
	if (settings.tax_regime !== "mei" && !String(settings.ie || "").trim()) issues.push("Inscrição Estadual (IE) obrigatória para este regime tributário.");
	if (settings.cert_status !== "valid" && settings.cert_status !== "expiring_soon") issues.push("Certificado Digital A1 válido é obrigatório para assinatura XML.");
	if (docModel === "65" && (!settings.nfce_csc_id?.trim() || !settings.nfce_csc_token?.trim())) issues.push("ID Token e Código CSC da SEFAZ são obrigatórios para emitir NFC-e.");
	return issues;
}
async function getFiscalSettings(companyId) {
	const { data } = await supabase.from("fiscal_settings").select("*").eq("company_id", companyId).maybeSingle();
	if (data) return data;
	return {
		company_id: companyId,
		fiscal_enabled: false,
		environment: "homologation",
		provider: "focus_nfe",
		cnpj: "",
		ie: "",
		legal_name: "",
		uf: "SP",
		tax_regime: "simples_nacional",
		nfce_enabled: true,
		nfce_series: 1,
		nfce_next_number: 1,
		nfce_csc_id: "",
		nfce_csc_token: "",
		nfe_enabled: false,
		nfe_series: 1,
		nfe_next_number: 1,
		cert_status: "missing",
		accountant_validated: false
	};
}
async function saveFiscalSettings(record) {
	const { error } = await supabase.from("fiscal_settings").upsert({
		...record,
		updated_at: (/* @__PURE__ */ new Date()).toISOString()
	}, { onConflict: "company_id" });
	if (error) throw new Error(error.message);
}
async function listProductFiscalProfiles(companyId) {
	const { data, error } = await supabase.from("product_fiscal_profiles").select("*").eq("company_id", companyId);
	if (error) throw new Error(error.message);
	return data || [];
}
async function saveProductFiscalProfile(profile) {
	const cleanNcm = String(profile.ncm || "").replace(/\D/g, "");
	if (cleanNcm.length !== 8) throw new Error("O NCM deve conter exatamente 8 dígitos numéricos (ex: 22021000).");
	const cleanCfop = String(profile.cfop_internal || "").replace(/\D/g, "");
	if (cleanCfop.length !== 4) throw new Error("O CFOP interno deve conter 4 dígitos numéricos (ex: 5102 ou 5405).");
	const { error } = await supabase.from("product_fiscal_profiles").upsert({
		...profile,
		ncm: cleanNcm,
		cfop_internal: cleanCfop,
		updated_at: (/* @__PURE__ */ new Date()).toISOString()
	}, { onConflict: "company_id,product_id" });
	if (error) throw new Error(error.message);
}
async function listFiscalDocuments(companyId) {
	const { data, error } = await supabase.from("fiscal_documents").select("*").eq("company_id", companyId).order("issued_at", { ascending: false }).limit(100);
	if (error) throw new Error(error.message);
	return data || [];
}
async function issueFiscalDocument(params) {
	const { data, error } = await supabase.functions.invoke("nexapdv-fiscal", { body: {
		action: "issue",
		company_id: params.companyId,
		doc_model: params.docModel,
		sale_id: params.saleId || null,
		customer_document: params.customerDocument || "",
		customer_name: params.customerName || "",
		payment_method: params.paymentMethod || "dinheiro",
		amount_paid: params.amountPaid ?? params.totalAmount,
		change_amount: params.changeAmount ?? 0,
		discount: params.discount ?? 0,
		total_amount: params.totalAmount,
		items: params.items
	} });
	if (!error && data?.document) return data.document;
	throw new Error(data?.error || error?.message || "Erro ao comunicar com motor fiscal.");
}
async function issueFiscalFromSale(params) {
	const { data: existingDoc } = await supabase.from("fiscal_documents").select("*").eq("company_id", params.companyId).eq("sale_id", params.saleId).eq("status", "authorized").maybeSingle();
	if (existingDoc) return existingDoc;
	const { data: sale, error: saleErr } = await supabase.from("sales").select("*, sale_items(*)").eq("id", params.saleId).eq("company_id", params.companyId).single();
	if (saleErr || !sale) throw new Error("Venda não encontrada para emissão fiscal.");
	const profiles = await listProductFiscalProfiles(params.companyId);
	const profileMap = new Map(profiles.map((p) => [p.product_id, p]));
	const enrichedItems = (Array.isArray(sale.sale_items) ? sale.sale_items : []).map((it, idx) => {
		const prof = profileMap.get(it.product_id);
		const qty = Number(it.quantity || 1);
		const unitPrice = Number(it.unit_price || 0);
		return {
			code: String(idx + 1).padStart(4, "0"),
			name: String(it.product_name || "Produto"),
			ncm: prof?.ncm || "21069090",
			cfop: prof?.cfop_internal || "5102",
			origin_code: prof?.origin_code ?? 0,
			csosn: prof?.csosn || "102",
			unit: "UN",
			qty,
			unit_price: unitPrice,
			total: Number((qty * unitPrice).toFixed(2))
		};
	});
	return issueFiscalDocument({
		companyId: params.companyId,
		docModel: params.docModel || "65",
		saleId: sale.id,
		customerDocument: params.customerDocument || "",
		customerName: sale.customer_name || "",
		paymentMethod: sale.payment_method || "dinheiro",
		amountPaid: Number(sale.amount_paid || sale.total || 0),
		changeAmount: Number(sale.change_amount || 0),
		discount: Number(sale.discount || 0),
		totalAmount: Number(sale.total || 0),
		items: enrichedItems
	});
}
async function cancelFiscalDocument(params) {
	if (params.reason.trim().length < 15) throw new Error("A justificativa de cancelamento SEFAZ exige no mínimo 15 caracteres.");
	const { data, error } = await supabase.functions.invoke("nexapdv-fiscal", { body: {
		action: "cancel",
		company_id: params.companyId,
		document_id: params.documentId,
		reason: params.reason.trim()
	} });
	if (!error && data?.document) return data.document;
	throw new Error(data?.error || error?.message || "Erro ao cancelar documento fiscal.");
}
function downloadXmlFile(filename, xmlContent) {
	const blob = new Blob([xmlContent], { type: "application/xml;charset=utf-8" });
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = filename;
	document.body.appendChild(a);
	a.click();
	document.body.removeChild(a);
	URL.revokeObjectURL(url);
}
function parseXmlDetails(xml) {
	const items = [];
	let paymentLabel = "Dinheiro";
	let amountPaid = 0;
	let changeAmount = 0;
	let discountAmount = 0;
	let approxTaxes = 0;
	if (!xml) return {
		items,
		paymentLabel,
		amountPaid,
		changeAmount,
		discountAmount,
		approxTaxes
	};
	try {
		const doc = new DOMParser().parseFromString(xml, "application/xml");
		doc.querySelectorAll("det").forEach((det, idx) => {
			items.push({
				code: det.querySelector("cProd")?.textContent || String(idx + 1).padStart(4, "0"),
				name: det.querySelector("xProd")?.textContent || "Item",
				ncm: det.querySelector("NCM")?.textContent || "",
				cfop: det.querySelector("CFOP")?.textContent || "",
				unit: det.querySelector("uCom")?.textContent || "UN",
				qty: Number(det.querySelector("qCom")?.textContent || 1),
				unitPrice: Number(det.querySelector("vUnCom")?.textContent || 0),
				total: Number(det.querySelector("vProd")?.textContent || 0)
			});
		});
		const xPag = doc.querySelector("detPag > xPag")?.textContent;
		const tPag = doc.querySelector("detPag > tPag")?.textContent;
		const vPag = Number(doc.querySelector("detPag > vPag")?.textContent || 0);
		const vTroco = Number(doc.querySelector("pag > vTroco")?.textContent || 0);
		const vDesc = Number(doc.querySelector("ICMSTot > vDesc")?.textContent || 0);
		const vTotTrib = Number(doc.querySelector("ICMSTot > vTotTrib")?.textContent || 0);
		if (xPag) paymentLabel = xPag;
		else if (tPag === "17") paymentLabel = "PIX";
		else if (tPag === "03") paymentLabel = "Cartão de Crédito";
		else if (tPag === "04") paymentLabel = "Cartão de Débito";
		amountPaid = vPag;
		changeAmount = vTroco;
		discountAmount = vDesc;
		approxTaxes = vTotTrib;
	} catch {}
	return {
		items,
		paymentLabel,
		amountPaid,
		changeAmount,
		discountAmount,
		approxTaxes
	};
}
async function printFiscalDanfe(doc, settings) {
	const isNfce = doc.doc_model === "65";
	const formattedKey = doc.access_key.replace(/(.{4})/g, "$1 ").trim();
	const issuedDate = new Date(doc.issued_at).toLocaleString("pt-BR");
	const companyName = settings?.legal_name || "EMPRESA EMITENTE";
	const companyCnpj = settings?.cnpj || "00.000.000/0000-00";
	const companyIe = settings?.ie || "ISENTO";
	const uf = settings?.uf || "SP";
	const isHomologation = doc.environment === "homologation";
	const parsed = parseXmlDetails(doc.xml_authorized);
	const totalAmount = Number(doc.total_amount || 0);
	const paidValue = parsed.amountPaid > 0 ? parsed.amountPaid : totalAmount;
	const approxTax = parsed.approxTaxes > 0 ? parsed.approxTaxes : Number((totalAmount * .1845).toFixed(2));
	const sefazQrUrl = `https://nfce.fazenda.${uf.toLowerCase()}.gov.br/consulta?p=${doc.access_key}|2|${isHomologation ? "2" : "1"}`;
	const qrSvgHtml = await import_lib.toString(sefazQrUrl, {
		type: "svg",
		width: 130,
		margin: 1,
		errorCorrectionLevel: "M"
	});
	const itemsRowsHtml = parsed.items.length > 0 ? `
      <table style="width:100%; border-collapse:collapse; font-size:${isNfce ? "10px" : "11px"};">
        <thead>
          <tr style="border-bottom:1px solid #333; text-align:left;">
            <th>Cód</th>
            <th>Descrição</th>
            <th style="text-align:right;">Qtd</th>
            <th style="text-align:right;">Vl Un</th>
            <th style="text-align:right;">Total</th>
          </tr>
        </thead>
        <tbody>
          ${parsed.items.map((it) => `
            <tr>
              <td>${it.code}</td>
              <td>${it.name}${!isNfce && it.ncm ? ` <small>(NCM ${it.ncm} / CFOP ${it.cfop})</small>` : ""}</td>
              <td style="text-align:right;">${it.qty} ${it.unit}</td>
              <td style="text-align:right;">${it.unitPrice.toFixed(2).replace(".", ",")}</td>
              <td style="text-align:right;">${it.total.toFixed(2).replace(".", ",")}</td>
            </tr>`).join("")}
        </tbody>
      </table>
      <div class="divider"></div>` : "";
	const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>DANFE ${isNfce ? "NFC-e" : "NF-e"} #${doc.doc_number}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: ${isNfce ? "'Courier New', monospace" : "Arial, sans-serif"};
      color: #111;
      background: #fff;
      padding: ${isNfce ? "8px" : "24px"};
      max-width: ${isNfce ? "310px" : "800px"};
      margin: 0 auto;
      font-size: ${isNfce ? "11px" : "12px"};
      line-height: 1.4;
    }
    .center { text-align: center; }
    .bold { font-weight: bold; }
    .divider { border-top: 1px dashed #444; margin: 7px 0; }
    .box { border: 1px solid #222; padding: 8px; margin-bottom: 8px; }
    .homolog {
      border: 1px solid #000;
      padding: 4px;
      margin: 6px 0;
      font-weight: bold;
      text-align: center;
      font-size: 10px;
    }
    .key {
      font-family: 'Courier New', monospace;
      font-size: ${isNfce ? "10px" : "12px"};
      letter-spacing: 0.5px;
      word-break: break-word;
      text-align: center;
      margin: 5px 0;
    }
    .row { display: flex; justify-content: space-between; margin: 2px 0; }
    @media print {
      @page { margin: ${isNfce ? "2mm" : "10mm"}; }
    }
  </style>
</head>
<body>
  <div class="${isNfce ? "center" : "box"}">
    <div class="bold" style="font-size: ${isNfce ? "12px" : "15px"}">${companyName}</div>
    <div>CNPJ: ${companyCnpj} | IE: ${companyIe}</div>
    ${settings?.street ? `<div>${settings.street}, ${settings.street_number || "S/N"} - ${uf}</div>` : ""}
  </div>

  <div class="center bold">
    ${isNfce ? "DANFE NFC-e - Documento Auxiliar da Nota Fiscal de Consumidor Eletrônica" : "DANFE NF-e - Documento Auxiliar da Nota Fiscal Eletrônica"}
  </div>
  <div class="center">Não permite aproveitamento de crédito de ICMS</div>

  ${isHomologation ? `<div class="homolog">EMITIDA EM AMBIENTE DE HOMOLOGAÇÃO - SEM VALOR FISCAL</div>` : ""}
  ${doc.status === "cancelled" ? `<div class="homolog">DOCUMENTO CANCELADO - PROTOCOLO ${doc.cancellation_protocol || ""}</div>` : ""}

  ${itemsRowsHtml}

  <div class="row">
    <span>Qtd. total de itens</span>
    <span>${parsed.items.reduce((acc, i) => acc + i.qty, 0) || 1}</span>
  </div>
  ${parsed.discountAmount > 0 ? `<div class="row"><span>Desconto R$</span><span>-${parsed.discountAmount.toFixed(2).replace(".", ",")}</span></div>` : ""}
  <div class="row bold" style="font-size: ${isNfce ? "13px" : "14px"}">
    <span>VALOR TOTAL R$</span>
    <span>${totalAmount.toFixed(2).replace(".", ",")}</span>
  </div>
  <div class="row">
    <span>FORMA DE PAGAMENTO</span>
    <span>VALOR PAGO R$</span>
  </div>
  <div class="row">
    <span>${parsed.paymentLabel}</span>
    <span>${paidValue.toFixed(2).replace(".", ",")}</span>
  </div>
  ${parsed.changeAmount > 0 ? `<div class="row"><span>Troco R$</span><span>${parsed.changeAmount.toFixed(2).replace(".", ",")}</span></div>` : ""}

  <div class="center bold">Consulte pela Chave de Acesso em:</div>
  <div class="center">www.nfce.fazenda.${uf.toLowerCase()}.gov.br/consulta</div>
  <div class="key">${formattedKey}</div>

  <div class="row">
    <span>NFC-e nº <strong>${doc.doc_number}</strong></span>
    <span>Série <strong>${doc.series}</strong></span>
    <span>${issuedDate}</span>
  </div>
  <div class="center" style="margin-top:4px;">
    <div><strong>Protocolo de Autorização:</strong> ${doc.protocol_number}</div>
    <div>Consumidor: ${doc.customer_document || "CONSUMIDOR NÃO IDENTIFICADO"}</div>
  </div>

  <div class="center" style="margin:8px 0;">
        ${qrSvgHtml}
  </div>

  <div class="divider"></div>
  <div class="center" style="font-size:9px;">
    Tributos Totais Incidentes (Lei Federal 12.741/2012): R$ ${approxTax.toFixed(2).replace(".", ",")}
  </div>

  <script>
    window.onload = function () {
      setTimeout(function () { window.print(); }, 250);
    };
  <\/script>
</body>
</html>`;
	const printWindow = window.open("", "_blank", "width=460,height=760");
	if (!printWindow) throw new Error("Permita pop-ups no navegador para abrir a impressão do DANFE.");
	printWindow.document.open();
	printWindow.document.write(html);
	printWindow.document.close();
}
//#endregion
export { issueFiscalFromSale as a, printFiscalDanfe as c, validateFiscalReadiness as d, issueFiscalDocument as i, saveFiscalSettings as l, downloadXmlFile as n, listFiscalDocuments as o, getFiscalSettings as r, listProductFiscalProfiles as s, cancelFiscalDocument as t, saveProductFiscalProfile as u };
