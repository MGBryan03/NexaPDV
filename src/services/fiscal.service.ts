import { supabase } from "@/integrations/supabase/client";
import type { TablesUpdate } from "@/integrations/supabase/types";
import QRCode from "qrcode";

export type TaxRegime =
  "mei" | "simples_nacional" | "simples_excesso" | "lucro_presumido" | "lucro_real";

export interface FiscalSettingsRecord {
  company_id: string;
  fiscal_enabled: boolean;
  environment: "homologation" | "production";
  provider: "focus_nfe" | "nuvem_fiscal" | "plugnotas" | "sandbox_local";
  provider_token_hint?: string | null;
  cnpj: string;
  ie: string;
  im?: string | null;
  legal_name: string;
  trade_name?: string | null;
  uf: string;
  city_ibge_code?: string | null;
  zip_code?: string | null;
  street?: string | null;
  street_number?: string | null;
  neighborhood?: string | null;
  tax_regime: TaxRegime;
  nfce_enabled: boolean;
  nfce_series: number;
  nfce_next_number: number;
  nfce_csc_id?: string | null;
  nfce_csc_token?: string | null;
  nfe_enabled: boolean;
  nfe_series: number;
  nfe_next_number: number;
  cert_subject?: string | null;
  cert_expires_at?: string | null;
  cert_status: "missing" | "valid" | "expiring_soon" | "expired";
  accountant_validated: boolean;
  accountant_name?: string | null;
  accountant_crc?: string | null;
}

export interface ProductFiscalProfileRecord {
  id?: string;
  company_id: string;
  product_id: string;
  ncm: string;
  cest?: string | null;
  cfop_internal: string;
  cfop_interstate: string;
  origin_code: number;
  csosn: string;
  cst_icms: string;
  icms_rate: number;
  pis_cst: string;
  cofins_cst: string;
}

export interface FiscalDocumentRecord {
  id: string;
  company_id: string;
  sale_id?: string | null;
  doc_model: "65" | "55";
  environment: "homologation" | "production";
  series: number;
  doc_number: number;
  access_key: string;
  protocol_number: string;
  status: "draft" | "processing" | "authorized" | "rejected" | "cancelled";
  rejection_reason?: string | null;
  customer_document?: string | null;
  customer_name?: string | null;
  total_amount: number;
  xml_authorized?: string | null;
  xml_cancellation?: string | null;
  cancellation_reason?: string | null;
  cancellation_protocol?: string | null;
  cancelled_at?: string | null;
  issued_at: string;
}

export function validateFiscalReadiness(
  settings: Partial<FiscalSettingsRecord>,
  docModel: "65" | "55" = "65",
): string[] {
  const issues: string[] = [];
  const cleanCnpj = String(settings.cnpj || "").replace(/\D/g, "");
  if (cleanCnpj.length !== 14) {
    issues.push("CNPJ do estabelecimento deve conter 14 dígitos.");
  }
  if (!settings.legal_name?.trim()) {
    issues.push("Razão Social do emitente é obrigatória.");
  }
  if (!settings.uf || settings.uf.trim().length !== 2) {
    issues.push("UF do estabelecimento deve ser informada (ex: SP, MG, RJ).");
  }
  if (settings.tax_regime !== "mei" && !String(settings.ie || "").trim()) {
    issues.push("Inscrição Estadual (IE) obrigatória para este regime tributário.");
  }
  if (settings.cert_status !== "valid" && settings.cert_status !== "expiring_soon") {
    issues.push("Certificado Digital A1 válido é obrigatório para assinatura XML.");
  }
  if (docModel === "65" && (!settings.nfce_csc_id?.trim() || !settings.nfce_csc_token?.trim())) {
    issues.push("ID Token e Código CSC da SEFAZ são obrigatórios para emitir NFC-e.");
  }
  return issues;
}

export async function getFiscalSettings(companyId: string): Promise<FiscalSettingsRecord> {
  const { data } = await supabase
    .from("fiscal_settings")
    .select("*")
    .eq("company_id", companyId)
    .maybeSingle();

  if (data) return data as FiscalSettingsRecord;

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
    accountant_validated: false,
  };
}

export async function saveFiscalSettings(record: FiscalSettingsRecord): Promise<void> {
  const { error } = await supabase.from("fiscal_settings").upsert(
    { ...record, updated_at: new Date().toISOString() },
    {
      onConflict: "company_id",
    },
  );
  if (error) throw new Error(error.message);
}
export async function listProductFiscalProfiles(
  companyId: string,
): Promise<ProductFiscalProfileRecord[]> {
  const { data, error } = await supabase
    .from("product_fiscal_profiles")
    .select("*")
    .eq("company_id", companyId);
  if (error) throw new Error(error.message);
  return (data || []) as ProductFiscalProfileRecord[];
}

export async function saveProductFiscalProfile(profile: ProductFiscalProfileRecord): Promise<void> {
  const cleanNcm = String(profile.ncm || "").replace(/\D/g, "");
  if (cleanNcm.length !== 8) {
    throw new Error("O NCM deve conter exatamente 8 dígitos numéricos (ex: 22021000).");
  }
  const cleanCfop = String(profile.cfop_internal || "").replace(/\D/g, "");
  if (cleanCfop.length !== 4) {
    throw new Error("O CFOP interno deve conter 4 dígitos numéricos (ex: 5102 ou 5405).");
  }

  const { error } = await supabase.from("product_fiscal_profiles").upsert(
    {
      ...profile,
      ncm: cleanNcm,
      cfop_internal: cleanCfop,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "company_id,product_id" },
  );
  if (error) throw new Error(error.message);
}

export async function listFiscalDocuments(companyId: string): Promise<FiscalDocumentRecord[]> {
  const { data, error } = await supabase
    .from("fiscal_documents")
    .select("*")
    .eq("company_id", companyId)
    .order("issued_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return (data || []) as FiscalDocumentRecord[];
}

const PAYMENT_CODE_MAP: Record<string, { tPag: string; label: string }> = {
  dinheiro: { tPag: "01", label: "Dinheiro" },
  cartao_credito: { tPag: "03", label: "Cartão de Crédito" },
  cartao_debito: { tPag: "04", label: "Cartão de Débito" },
  pix: { tPag: "17", label: "PIX" },
  fiado: { tPag: "05", label: "Crédito Loja / Fiado" },
  multiplo: { tPag: "99", label: "Pagamento Múltiplo" },
};

function escapeXml(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export async function issueFiscalDocument(params: {
  companyId: string;
  docModel: "65" | "55";
  saleId?: string | null;
  customerDocument?: string;
  customerName?: string;
  paymentMethod?: string;
  amountPaid?: number;
  changeAmount?: number;
  discount?: number;
  totalAmount: number;
  items: Array<{
    code?: string;
    name: string;
    ncm?: string;
    cfop?: string;
    origin_code?: number;
    csosn?: string;
    unit?: string;
    qty: number;
    unit_price: number;
    total: number;
  }>;
}): Promise<FiscalDocumentRecord> {
  const { data, error } = await supabase.functions.invoke("nexapdv-fiscal", {
    body: {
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
      items: params.items,
    },
  });

  if (!error && data?.document) {
    return data.document as FiscalDocumentRecord;
  }

  if (!import.meta.env.DEV) {
    throw new Error(data?.error || error?.message || "Erro ao comunicar com motor fiscal.");
  }

  const settings = await getFiscalSettings(params.companyId);
  const series = params.docModel === "65" ? settings.nfce_series : settings.nfe_series;
  const docNumber = params.docModel === "65" ? settings.nfce_next_number : settings.nfe_next_number;
  const accessKey = Array.from({ length: 44 }, () => Math.floor(Math.random() * 10)).join("");
  const protocolNumber = `135${Date.now().toString().slice(-12)}`;
  const issuedAt = new Date().toISOString();

  const itemsList =
    params.items.length > 0
      ? params.items
      : [
          {
            code: "001",
            name: "VENDA AVULSA HOMOLOGACAO",
            ncm: "21069090",
            cfop: "5102",
            origin_code: 0,
            csosn: "102",
            unit: "UN",
            qty: 1,
            unit_price: Number(params.totalAmount || 0),
            total: Number(params.totalAmount || 0),
          },
        ];

  const detXml = itemsList
    .map((it, idx) => {
      const ncm = String(it.ncm || "21069090")
        .replace(/\D/g, "")
        .padEnd(8, "0")
        .slice(0, 8);
      const cfop = String(it.cfop || "5102")
        .replace(/\D/g, "")
        .padEnd(4, "0")
        .slice(0, 4);
      return `
      <det nItem="${idx + 1}">
        <prod>
          <cProd>${escapeXml(it.code || String(idx + 1).padStart(4, "0"))}</cProd>
          <xProd>${escapeXml(it.name)}</xProd>
          <NCM>${ncm}</NCM>
          <CFOP>${cfop}</CFOP>
          <uCom>${escapeXml(it.unit || "UN")}</uCom>
          <qCom>${Number(it.qty || 1).toFixed(4)}</qCom>
          <vUnCom>${Number(it.unit_price || 0).toFixed(4)}</vUnCom>
          <vProd>${Number(it.total || 0).toFixed(2)}</vProd>
        </prod>
        <imposto>
          <ICMS>
            <ICMSSN102>
              <orig>${it.origin_code ?? 0}</orig>
              <CSOSN>${escapeXml(it.csosn || "102")}</CSOSN>
            </ICMSSN102>
          </ICMS>
        </imposto>
      </det>`;
    })
    .join("");

  const payInfo = PAYMENT_CODE_MAP[params.paymentMethod || "dinheiro"] || {
    tPag: "01",
    label: "Dinheiro",
  };
  const vPag = Number(params.amountPaid ?? params.totalAmount ?? 0);
  const vTroco = Number(params.changeAmount ?? 0);
  const vDesc = Number(params.discount ?? 0);
  const vTotTrib = Number((Number(params.totalAmount || 0) * 0.1845).toFixed(2));

  const xmlAuthorized = `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc versao="4.00" xmlns="http://portalfiscal.inf.br">
  <NFe>
    <infNFe Id="NFe${accessKey}" versao="4.00">
      <ide>
        <mod>${params.docModel}</mod>
        <serie>${series}</serie>
        <nNF>${docNumber}</nNF>
        <dhEmi>${issuedAt}</dhEmi>
        <tpAmb>2</tpAmb>
      </ide>
      <emit>
        <CNPJ>${String(settings.cnpj || "").replace(/\D/g, "")}</CNPJ>
        <xNome>${escapeXml(settings.legal_name || "EMPRESA HOMOLOGACAO")}</xNome>
        <IE>${escapeXml(settings.ie || "ISENTO")}</IE>
      </emit>${detXml}
      <total>
        <ICMSTot>
          <vDesc>${vDesc.toFixed(2)}</vDesc>
          <vNF>${Number(params.totalAmount || 0).toFixed(2)}</vNF>
          <vTotTrib>${vTotTrib.toFixed(2)}</vTotTrib>
        </ICMSTot>
      </total>
      <pag>
        <detPag>
          <tPag>${payInfo.tPag}</tPag>
          <xPag>${escapeXml(payInfo.label)}</xPag>
          <vPag>${vPag.toFixed(2)}</vPag>
        </detPag>
        <vTroco>${vTroco.toFixed(2)}</vTroco>
      </pag>
    </infNFe>
  </NFe>
  <protNFe versao="4.00">
    <infProt>
      <tpAmb>2</tpAmb>
      <chNFe>${accessKey}</chNFe>
      <dhRecbto>${issuedAt}</dhRecbto>
      <nProt>${protocolNumber}</nProt>
      <cStat>100</cStat>
      <xMotivo>Autorizado o uso da NF-e (Homologacao Dev Local)</xMotivo>
    </infProt>
  </protNFe>
</nfeProc>`;

  const { data: inserted, error: insertError } = await supabase
    .from("fiscal_documents")
    .insert({
      company_id: params.companyId,
      sale_id: params.saleId || null,
      doc_model: params.docModel,
      environment: settings.environment || "homologation",
      series,
      doc_number: docNumber,
      access_key: accessKey,
      protocol_number: protocolNumber,
      status: "authorized",
      customer_document: params.customerDocument || null,
      customer_name: params.customerName || null,
      total_amount: Number(params.totalAmount || 0),
      xml_authorized: xmlAuthorized,
      issued_at: issuedAt,
    })
    .select("*")
    .single();

  if (insertError) throw new Error(insertError.message);

  const nextNumberUpdate: TablesUpdate<"fiscal_settings"> =
    params.docModel === "65"
      ? { nfce_next_number: docNumber + 1, updated_at: issuedAt }
      : { nfe_next_number: docNumber + 1, updated_at: issuedAt };
  await supabase
    .from("fiscal_settings")
    .update(nextNumberUpdate)
    .eq("company_id", params.companyId);

  return inserted as FiscalDocumentRecord;
}

export async function issueFiscalFromSale(params: {
  companyId: string;
  saleId: string;
  docModel?: "65" | "55";
  customerDocument?: string;
}): Promise<FiscalDocumentRecord> {
  const { data: existingDoc } = await supabase
    .from("fiscal_documents")
    .select("*")
    .eq("company_id", params.companyId)
    .eq("sale_id", params.saleId)
    .eq("status", "authorized")
    .maybeSingle();

  if (existingDoc) {
    return existingDoc as FiscalDocumentRecord;
  }

  const { data: sale, error: saleErr } = await supabase
    .from("sales")
    .select("*, sale_items(*)")
    .eq("id", params.saleId)
    .eq("company_id", params.companyId)
    .single();

  if (saleErr || !sale) {
    throw new Error("Venda não encontrada para emissão fiscal.");
  }

  const profiles = await listProductFiscalProfiles(params.companyId);
  const profileMap = new Map(profiles.map((p) => [p.product_id, p]));

  const rawItems = Array.isArray(sale.sale_items) ? sale.sale_items : [];
  const enrichedItems = rawItems.map((it, idx: number) => {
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
      total: Number((qty * unitPrice).toFixed(2)),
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
    items: enrichedItems,
  });
}

export async function cancelFiscalDocument(params: {
  companyId: string;
  documentId: string;
  reason: string;
}): Promise<FiscalDocumentRecord> {
  if (params.reason.trim().length < 15) {
    throw new Error("A justificativa de cancelamento SEFAZ exige no mínimo 15 caracteres.");
  }

  const { data, error } = await supabase.functions.invoke("nexapdv-fiscal", {
    body: {
      action: "cancel",
      company_id: params.companyId,
      document_id: params.documentId,
      reason: params.reason.trim(),
    },
  });

  if (!error && data?.document) {
    return data.document as FiscalDocumentRecord;
  }

  if (!import.meta.env.DEV) {
    throw new Error(data?.error || error?.message || "Erro ao cancelar documento fiscal.");
  }

  const cancelledAt = new Date().toISOString();
  const cancelProtocol = `135${Date.now().toString().slice(-12)}`;

  const { data: updated, error: updateError } = await supabase
    .from("fiscal_documents")
    .update({
      status: "cancelled",
      cancellation_reason: params.reason.trim(),
      cancellation_protocol: cancelProtocol,
      cancelled_at: cancelledAt,
    })
    .eq("id", params.documentId)
    .eq("company_id", params.companyId)
    .select("*")
    .single();

  if (updateError) throw new Error(updateError.message);
  return updated as FiscalDocumentRecord;
}

export function downloadXmlFile(filename: string, xmlContent: string): void {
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

function parseXmlDetails(xml?: string | null) {
  const items: Array<{
    code: string;
    name: string;
    ncm: string;
    cfop: string;
    unit: string;
    qty: number;
    unitPrice: number;
    total: number;
  }> = [];
  let paymentLabel = "Dinheiro";
  let amountPaid = 0;
  let changeAmount = 0;
  let discountAmount = 0;
  let approxTaxes = 0;

  if (!xml) {
    return { items, paymentLabel, amountPaid, changeAmount, discountAmount, approxTaxes };
  }

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xml, "application/xml");

    doc.querySelectorAll("det").forEach((det, idx) => {
      items.push({
        code: det.querySelector("cProd")?.textContent || String(idx + 1).padStart(4, "0"),
        name: det.querySelector("xProd")?.textContent || "Item",
        ncm: det.querySelector("NCM")?.textContent || "",
        cfop: det.querySelector("CFOP")?.textContent || "",
        unit: det.querySelector("uCom")?.textContent || "UN",
        qty: Number(det.querySelector("qCom")?.textContent || 1),
        unitPrice: Number(det.querySelector("vUnCom")?.textContent || 0),
        total: Number(det.querySelector("vProd")?.textContent || 0),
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
  } catch {
    // fallback silencioso caso XML seja simplificado
  }

  return { items, paymentLabel, amountPaid, changeAmount, discountAmount, approxTaxes };
}

function formatCnpjDisplay(raw?: string | null): string {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length !== 14) return raw || "00.000.000/0000-00";
  return digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
}

export async function printFiscalDanfe(
  doc: FiscalDocumentRecord,
  settings?: Partial<FiscalSettingsRecord>,
  paperWidthOverride?: "58mm" | "80mm",
): Promise<void> {
  const isNfce = doc.doc_model === "65";

  // Detecta automaticamente 58mm ou 80mm da estação Desktop ou configuração salva no navegador
  let paperWidth: "58mm" | "80mm" = paperWidthOverride || "80mm";
  if (!paperWidthOverride && typeof window !== "undefined") {
    try {
      const desktopInfo = await window.nexaDesktop?.getStationInfo?.();
      if (desktopInfo?.printerPrefs?.paperWidth === "58mm") {
        paperWidth = "58mm";
      } else {
        const savedWidth = localStorage.getItem("nexapdv:paper-width");
        if (savedWidth === "58mm") paperWidth = "58mm";
      }
    } catch {
      // mantém 80mm padrão
    }
  }
  const is58mm = isNfce && paperWidth === "58mm";

  const formattedKey = doc.access_key.replace(/(.{4})/g, "$1 ").trim();
  const issuedDate = new Date(doc.issued_at).toLocaleString("pt-BR");
  const companyName = settings?.legal_name || "EMPRESA EMITENTE";
  const companyCnpj = formatCnpjDisplay(settings?.cnpj);
  const companyIe = settings?.ie || "ISENTO";
  const uf = settings?.uf || "SP";
  const isHomologation = doc.environment === "homologation";

  const parsed = parseXmlDetails(doc.xml_authorized);
  const totalAmount = Number(doc.total_amount || 0);
  const subtotalAmount = Number((totalAmount + parsed.discountAmount).toFixed(2));
  const paidValue = parsed.amountPaid > 0 ? parsed.amountPaid : totalAmount;
  const approxTax =
    parsed.approxTaxes > 0 ? parsed.approxTaxes : Number((totalAmount * 0.1845).toFixed(2));
  const fedTax = Number((approxTax * 0.62).toFixed(2));
  const estTax = Number((approxTax - fedTax).toFixed(2));

  const addressParts = [
    settings?.street,
    settings?.street_number,
    settings?.neighborhood,
    settings?.city_ibge_code ? `IBGE ${settings.city_ibge_code}` : null,
    uf,
  ].filter(Boolean);

  const sefazQrUrl = `https://nfce.fazenda.${uf.toLowerCase()}.gov.br/consulta?p=${doc.access_key}|2|${isHomologation ? "2" : "1"}`;
  const qrSize = !isNfce ? 130 : is58mm ? 82 : 108;
  const qrSvgHtml = await QRCode.toString(sefazQrUrl, {
    type: "svg",
    width: qrSize,
    margin: 0,
    errorCorrectionLevel: "M",
  });

  const controlNumber = String(doc.doc_number).padStart(6, "0");
  const paddedSeries = String(doc.series).padStart(3, "0");

  const nfceItemsHtml =
    parsed.items.length > 0
      ? `
      <table class="items-table">
        <thead>
          <tr>
            <th style="width:24%;">Codigo</th>
            <th style="width:34%;">Descricao</th>
            <th class="right" style="width:10%;">Qtde</th>
            <th class="center" style="width:8%;">UN</th>
            <th class="right" style="width:12%;">Vl.Unit</th>
            <th class="right" style="width:12%;">Vl.Total</th>
          </tr>
        </thead>
        <tbody>
          ${parsed.items
            .map(
              (it) => `
            <tr>
              <td class="mono">${it.code}</td>
              <td>${it.name}</td>
              <td class="right">${Number(it.qty) % 1 === 0 ? it.qty : Number(it.qty).toFixed(3).replace(".", ",")}</td>
              <td class="center">${it.unit}</td>
              <td class="right">${it.unitPrice.toFixed(2).replace(".", ",")}</td>
              <td class="right">${it.total.toFixed(2).replace(".", ",")}</td>
            </tr>`,
            )
            .join("")}
        </tbody>
      </table>`
      : "";

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>DANFE ${isNfce ? "NFC-e" : "NF-e"} #${doc.doc_number}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: ${isNfce ? "'Courier New', Courier, monospace" : "Arial, sans-serif"};
      color: #111;
      background: #fff;
      padding: ${!isNfce ? "24px" : is58mm ? "3px 4px" : "6px 8px"};
      max-width: ${!isNfce ? "800px" : is58mm ? "216px" : "310px"};
      margin: 0 auto;
      font-size: ${!isNfce ? "12px" : is58mm ? "8.8px" : "10.5px"};
      line-height: ${is58mm ? "1.25" : "1.32"};
    }
    .center { text-align: center; }
    .right { text-align: right; }
    .bold { font-weight: bold; }
    .mono { font-family: 'Courier New', Courier, monospace; }
    .divider { border-top: 1px dashed #333; margin: 5px 0; }
    .row { display: flex; justify-content: space-between; align-items: baseline; margin: 1.5px 0; }
    .homolog {
      border: 1px dashed #111;
      padding: 3px 4px;
      margin: 4px 0;
      font-weight: bold;
      text-align: center;
      font-size: ${is58mm ? "8px" : "9.5px"};
    }
    .items-table {
      width: 100%;
      border-collapse: collapse;
      font-size: ${is58mm ? "8.2px" : "9.8px"};
      margin: 2px 0;
    }
    .items-table thead th {
      border-top: 1px dashed #333;
      border-bottom: 1px dashed #333;
      padding: 3px 1px;
      text-align: left;
      font-weight: bold;
    }
    .items-table thead th.right { text-align: right; }
    .items-table thead th.center { text-align: center; }
    .items-table tbody td {
      padding: 2.5px 1px;
      vertical-align: top;
      word-break: break-word;
    }
    .access-key {
      font-size: ${is58mm ? "8px" : "9.4px"};
      letter-spacing: -0.2px;
      text-align: center;
      margin: 3px 0 5px 0;
      word-break: break-all;
    }
    .qr-grid {
      display: flex;
      align-items: flex-start;
      gap: ${is58mm ? "5px" : "8px"};
      margin: 4px 0;
    }
    .qr-box {
      flex-shrink: 0;
      width: ${qrSize}px;
      height: ${qrSize}px;
    }
    .qr-meta {
      flex: 1;
      font-size: ${is58mm ? "8.2px" : "9.8px"};
      line-height: ${is58mm ? "1.26" : "1.38"};
    }
    .footer-tax {
      font-size: ${is58mm ? "8.2px" : "9.5px"};
      line-height: 1.32;
    }
    @media print {
      @page { margin: ${isNfce ? "2mm" : "10mm"}; }
    }
  </style>
</head>
<body>
  ${
    isNfce
      ? `
    <div class="center">
      <div class="bold">CNPJ:${companyCnpj} ${companyName}</div>
      ${addressParts.length > 0 ? `<div>${addressParts.join(", ")}</div>` : `<div>IE: ${companyIe} - ${uf}</div>`}
      <div>Documento Auxiliar da Nota Fiscal de Consumidor Eletronica</div>
    </div>

    <div class="row" style="margin-top:4px;">
      <span>${issuedDate}</span>
      <span class="bold">CONTROLE:${controlNumber}</span>
    </div>

    ${isHomologation ? `<div class="homolog">EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL</div>` : ""}
    ${doc.status === "cancelled" ? `<div class="homolog">DOCUMENTO CANCELADO - PROTOCOLO ${doc.cancellation_protocol || ""}</div>` : ""}

    ${nfceItemsHtml}

    <div class="divider"></div>
    <div class="row">
      <span>SUBTOTAL R$</span>
      <span>${subtotalAmount.toFixed(2).replace(".", ",")}</span>
    </div>
    ${
      parsed.discountAmount > 0
        ? `<div class="row"><span>DESCONTO R$</span><span>-${parsed.discountAmount.toFixed(2).replace(".", ",")}</span></div>`
        : ""
    }
    <div class="row">
      <span>Qtde. total de itens</span>
      <span>${parsed.items.reduce((acc, i) => acc + i.qty, 0) || 1}</span>
    </div>
    <div class="row bold" style="font-size:11.5px;">
      <span>Valor Total R$</span>
      <span>${totalAmount.toFixed(2).replace(".", ",")}</span>
    </div>
    <div class="row">
      <span>FORMA DE PAGAMENTO</span>
      <span>VALOR PAGO</span>
    </div>
    <div class="row">
      <span>${parsed.paymentLabel}</span>
      <span>${paidValue.toFixed(2).replace(".", ",")}</span>
    </div>
    ${
      parsed.changeAmount > 0
        ? `<div class="row"><span>Troco R$</span><span>${parsed.changeAmount.toFixed(2).replace(".", ",")}</span></div>`
        : ""
    }

    <div class="divider"></div>
    <div class="center bold">Consulte pela Chave de Acesso em</div>
    <div class="center">https://nfce.fazenda.${uf.toLowerCase()}.gov.br/consulta</div>
    <div class="access-key bold">${formattedKey}</div>

    <div class="qr-grid">
      <div class="qr-box">${qrSvgHtml}</div>
      <div class="qr-meta">
        <div class="bold">CONSUMIDOR - ${doc.customer_document ? doc.customer_document : "NAO IDENTIFICADO"}</div>
        <div>NFC-e n <span class="bold">${String(doc.doc_number).padStart(9, "0")}</span> Serie <span class="bold">${paddedSeries}</span></div>
        <div>Data Emis.: ${issuedDate}</div>
        <div>Protocolo Auto.: <span class="bold">${doc.protocol_number}</span></div>
        <div>Data Auto.: ${issuedDate}</div>
      </div>
    </div>

    <div class="divider"></div>
    <div class="footer-tax">
      <div class="row">
        <span>Informacao dos Tributos Totais Incidentes<br/>(Lei Federal 12.741 /2012)</span>
        <span class="bold">${approxTax.toFixed(2).replace(".", ",")}</span>
      </div>
      <div style="margin-top:3px;">
        Trib aprox R$: ${fedTax.toFixed(2).replace(".", ",")} Fed, ${estTax.toFixed(2).replace(".", ",")} Est, 0,00 Mun
      </div>
      <div>Fonte: IBPT/FECOMERCIO ${uf}</div>
      <div>${companyCnpj}</div>
      <div style="margin-top:2px;">NexaPDV / Sistema: v1.20.0</div>
    </div>
  `
      : `
    <div style="border:1px solid #222; padding:8px; margin-bottom:8px;">
      <div class="bold" style="font-size:15px;">${companyName}</div>
      <div>CNPJ: ${companyCnpj} | IE: ${companyIe}</div>
      ${addressParts.length > 0 ? `<div>${addressParts.join(", ")}</div>` : ""}
    </div>
    <div class="center bold">DANFE NF-e - Documento Auxiliar da Nota Fiscal Eletrônica</div>
    ${isHomologation ? `<div class="homolog">EMITIDA EM AMBIENTE DE HOMOLOGAÇÃO - SEM VALOR FISCAL</div>` : ""}
    ${nfceItemsHtml}
    <div class="divider"></div>
    <div class="row bold" style="font-size:14px;">
      <span>VALOR TOTAL R$</span>
      <span>${totalAmount.toFixed(2).replace(".", ",")}</span>
    </div>
    <div class="center bold" style="margin-top:6px;">Chave de Acesso</div>
    <div class="access-key bold">${formattedKey}</div>
    <div class="center">${qrSvgHtml}</div>
  `
  }

  <script>
    window.onload = function () {
      setTimeout(function () { window.print(); }, 250);
    };
  </script>
</body>
</html>`;

  const printWindow = window.open("", "_blank", "width=460,height=760");
  if (!printWindow) {
    throw new Error("Permita pop-ups no navegador para abrir a impressão do DANFE.");
  }
  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
}
