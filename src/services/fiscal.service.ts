import { supabase } from "@/integrations/supabase/client";
import { assertFeatureAccess } from "@/lib/feature-guard";
import QRCode from "qrcode";
import { APP_VERSION } from "@/lib/app-version";
import {
  fiscalEmissionBlockers,
  isValidAccessKey,
  type FiscalDocumentStatus,
  type FiscalProviderCode,
} from "@/lib/fiscal-rules";

// Módulo fiscal (38.19): BLOQUEADO até existir adaptador real de provedor
// validado em homologação. Nenhum caminho aqui fabrica documento, chave,
// protocolo, XML, NCM ou CFOP — nem em DEV. Segredos (CSC) são
// server-only: a leitura é mascarada (csc_configured) e a escrita é
// write-only via save_fiscal_settings_tx.

export type TaxRegime =
  "mei" | "simples_nacional" | "simples_excesso" | "lucro_presumido" | "lucro_real";

export type { FiscalDocumentStatus, FiscalProviderCode };

export interface FiscalSettingsRecord {
  company_id: string;
  fiscal_enabled: boolean;
  environment: "homologation" | "production";
  /** Código oficial sincronizado (active_provider_code no banco). */
  provider: FiscalProviderCode;
  active_provider_code?: FiscalProviderCode;
  production_approved?: boolean;
  /** Estado do provedor registrado (fiscal_providers), quando existe. */
  provider_emission_enabled?: boolean;
  provider_homologation_verified?: boolean;
  provider_adapter_registered?: boolean;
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
  /** Write-only: valor digitado para gravar; nunca retornado pelo servidor. */
  nfce_csc_id?: string | null;
  nfce_csc_token?: string | null;
  /** true quando ID + CSC já estão gravados no servidor (valor oculto). */
  csc_configured?: boolean;
  nfe_enabled: boolean;
  nfe_series: number;
  nfe_next_number: number;
  cert_subject?: string | null;
  cert_expires_at?: string | null;
  cert_status: "missing" | "valid" | "expiring_soon" | "expired";
  accountant_validated: boolean;
  accountant_name?: string | null;
  accountant_crc?: string | null;
  /** Motivo explícito quando a ativação pedida foi bloqueada (38.19). */
  activation_blocker?: string | null;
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
  access_key: string | null;
  protocol_number: string | null;
  status: FiscalDocumentStatus;
  provider_code?: string | null;
  verified_by_sefaz?: boolean;
  rejection_reason?: string | null;
  rejection_code?: string | null;
  rejection_message?: string | null;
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
  return fiscalEmissionBlockers({
    fiscalEnabled: Boolean(settings.fiscal_enabled),
    providerCode: settings.active_provider_code ?? settings.provider ?? "disabled",
    environment: settings.environment ?? "homologation",
    emissionEnabled: Boolean(settings.provider_emission_enabled),
    homologationVerified: Boolean(settings.provider_homologation_verified),
    productionApproved: Boolean(settings.production_approved),
    adapterRegistered: Boolean(settings.provider_adapter_registered),
    cnpj: settings.cnpj,
    legalName: settings.legal_name,
    uf: settings.uf,
    taxRegime: settings.tax_regime,
    ie: settings.ie,
    certStatus: settings.cert_status,
    certExpiresAt: settings.cert_expires_at,
    cscConfigured:
      Boolean(settings.csc_configured) ||
      Boolean(settings.nfce_csc_id?.trim() && settings.nfce_csc_token?.trim()),
    docModel,
  });
}

interface FiscalConfigRpcResult {
  exists: boolean;
  settings?: Record<string, unknown> | null;
  provider?: Record<string, unknown> | null;
  csc_configured?: boolean;
  activation_blocker?: string | null;
}

function mapFiscalConfig(
  companyId: string,
  result: FiscalConfigRpcResult | null,
): FiscalSettingsRecord {
  const s = (result?.settings ?? {}) as Record<string, unknown>;
  const p = (result?.provider ?? {}) as Record<string, unknown>;
  const providerCode = String(
    s.active_provider_code ?? s.provider ?? "disabled",
  ) as FiscalProviderCode;
  return {
    company_id: companyId,
    fiscal_enabled: Boolean(s.fiscal_enabled),
    environment: s.environment === "production" ? "production" : "homologation",
    provider: providerCode,
    active_provider_code: providerCode,
    production_approved: Boolean(s.production_approved),
    provider_emission_enabled: Boolean(p.emission_enabled),
    provider_homologation_verified: Boolean(p.homologation_verified),
    provider_adapter_registered: Boolean(p.adapter_registered),
    provider_token_hint: (s.provider_token_hint as string | null) ?? null,
    cnpj: String(s.cnpj ?? ""),
    ie: String(s.ie ?? ""),
    im: (s.im as string | null) ?? null,
    legal_name: String(s.legal_name ?? ""),
    trade_name: (s.trade_name as string | null) ?? null,
    uf: String(s.uf ?? "SP"),
    city_ibge_code: (s.city_ibge_code as string | null) ?? null,
    zip_code: (s.zip_code as string | null) ?? null,
    street: (s.street as string | null) ?? null,
    street_number: (s.street_number as string | null) ?? null,
    neighborhood: (s.neighborhood as string | null) ?? null,
    tax_regime: (String(s.tax_regime ?? "simples_nacional") as TaxRegime) || "simples_nacional",
    nfce_enabled: s.nfce_enabled !== false,
    nfce_series: Number(s.nfce_series ?? 1),
    nfce_next_number: Number(s.nfce_next_number ?? 1),
    nfce_csc_id: "",
    nfce_csc_token: "",
    csc_configured: Boolean(result?.csc_configured),
    nfe_enabled: Boolean(s.nfe_enabled),
    nfe_series: Number(s.nfe_series ?? 1),
    nfe_next_number: Number(s.nfe_next_number ?? 1),
    cert_subject: (s.cert_subject as string | null) ?? null,
    cert_expires_at: (s.cert_expires_at as string | null) ?? null,
    cert_status:
      (String(s.cert_status ?? "missing") as FiscalSettingsRecord["cert_status"]) || "missing",
    accountant_validated: Boolean(s.accountant_validated),
    accountant_name: (s.accountant_name as string | null) ?? null,
    accountant_crc: (s.accountant_crc as string | null) ?? null,
    activation_blocker: result?.activation_blocker ?? null,
  };
}

export async function getFiscalSettings(companyId: string): Promise<FiscalSettingsRecord> {
  const { data, error } = await supabase.rpc("get_fiscal_config_tx", {
    p_company_id: companyId,
  });
  if (error) throw new Error(error.message);
  return mapFiscalConfig(companyId, data as FiscalConfigRpcResult | null);
}

export async function saveFiscalSettings(
  record: FiscalSettingsRecord,
): Promise<FiscalSettingsRecord> {
  await assertFeatureAccess("nexa_fiscal");
  const { data, error } = await supabase.rpc("save_fiscal_settings_tx", {
    p_company_id: record.company_id,
    p_settings: {
      fiscal_enabled: record.fiscal_enabled,
      environment: record.environment,
      provider_code: record.provider,
      cnpj: record.cnpj,
      ie: record.ie,
      im: record.im ?? null,
      legal_name: record.legal_name,
      trade_name: record.trade_name ?? null,
      uf: record.uf,
      city_ibge_code: record.city_ibge_code ?? null,
      zip_code: record.zip_code ?? null,
      street: record.street ?? null,
      street_number: record.street_number ?? null,
      neighborhood: record.neighborhood ?? null,
      tax_regime: record.tax_regime,
      nfce_enabled: record.nfce_enabled,
      nfce_series: record.nfce_series,
      nfe_enabled: record.nfe_enabled,
      nfe_series: record.nfe_series,
      cert_subject: record.cert_subject ?? null,
      cert_expires_at: record.cert_expires_at ?? null,
      cert_status: record.cert_status,
      accountant_validated: record.accountant_validated,
      accountant_name: record.accountant_name ?? null,
      accountant_crc: record.accountant_crc ?? null,
    },
    // Write-only: vazio mantém o CSC já gravado no servidor.
    p_nfce_csc_id: record.nfce_csc_id?.trim() || undefined,
    p_nfce_csc_token: record.nfce_csc_token?.trim() || undefined,
    p_clear_csc: false,
  });
  if (error) throw new Error(error.message);
  return mapFiscalConfig(record.company_id, data as FiscalConfigRpcResult | null);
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
  await assertFeatureAccess("nexa_fiscal");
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

export interface FiscalIssueItem {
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
}

/** Sem classificação fiscal real do produto, não há emissão (38.19). */
export function assertFiscalItemsClassified(items: FiscalIssueItem[]): void {
  if (items.length === 0) {
    throw new Error("Emissão fiscal bloqueada: nenhum item informado.");
  }
  for (const item of items) {
    const ncm = String(item.ncm || "").replace(/\D/g, "");
    const cfop = String(item.cfop || "").replace(/\D/g, "");
    if (ncm.length !== 8 || cfop.length !== 4) {
      throw new Error(
        `Emissão fiscal bloqueada: produto "${item.name}" sem classificação fiscal ` +
          "(NCM de 8 dígitos e CFOP de 4 dígitos) cadastrada e validada. " +
          "Nenhum valor é presumido.",
      );
    }
  }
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
  items: FiscalIssueItem[];
}): Promise<FiscalDocumentRecord> {
  await assertFeatureAccess("nexa_fiscal");
  assertFiscalItemsClassified(params.items);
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

  if (!error && data?.document && data?.ok !== false) {
    return data.document as FiscalDocumentRecord;
  }
  // Sem fallback: erro/bloqueio é o resultado honesto (inclusive em DEV).
  throw new Error(
    data?.error ||
      error?.message ||
      "Emissão fiscal bloqueada ou indisponível. Nenhum documento foi gerado.",
  );
}

export async function issueFiscalFromSale(params: {
  companyId: string;
  saleId: string;
  docModel?: "65" | "55";
  customerDocument?: string;
}): Promise<FiscalDocumentRecord> {
  await assertFeatureAccess("nexa_fiscal");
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
  const enrichedItems: FiscalIssueItem[] = rawItems.map((it, idx: number) => {
    const prof = profileMap.get(it.product_id);
    const qty = Number(it.quantity || 1);
    const unitPrice = Number(it.unit_price || 0);
    return {
      code: String(idx + 1).padStart(4, "0"),
      name: String(it.product_name || "Produto"),
      // Sem perfil fiscal cadastrado: fica vazio e a emissão é bloqueada
      // por assertFiscalItemsClassified — NCM/CFOP nunca são inventados.
      ncm: prof?.ncm || "",
      cfop: prof?.cfop_internal || "",
      origin_code: prof?.origin_code ?? 0,
      csosn: prof?.csosn || "",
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

  if (!error && data?.document && data?.ok !== false) {
    return data.document as FiscalDocumentRecord;
  }
  throw new Error(
    data?.error ||
      error?.message ||
      "Cancelamento fiscal bloqueado ou indisponível. Nenhum evento foi registrado.",
  );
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
  if (doc.status !== "authorized" && doc.status !== "cancelled") {
    throw new Error(
      `DANFE indisponível: documento em status "${doc.status}" não foi autorizado pela SEFAZ.`,
    );
  }
  if (!isValidAccessKey(doc.access_key)) {
    throw new Error("DANFE indisponível: documento sem chave de acesso real de 44 dígitos.");
  }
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

  const formattedKey = String(doc.access_key)
    .replace(/(.{4})/g, "$1 ")
    .trim();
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
  const approxTax = parsed.approxTaxes > 0 ? parsed.approxTaxes : 0;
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
    html { width: 100%; max-width: 100%; margin: 0; padding: 0; container-type: inline-size; }
    body {
      font-family: Arial, Helvetica, sans-serif;
      color: #000;
      font-weight: ${isNfce ? "700" : "400"};
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
      -webkit-font-smoothing: none;
      background: #fff;
      padding: ${!isNfce ? "24px" : "2.5mm 1.5mm"};
      /* POS58 à prova de margem: conteúdo útil de 40mm (62mm no 80),
         deslocamento esquerdo limitado a 9mm. Mesmo se o driver
         entregar página/viewport de 80mm para bobina de 58mm, o
         DANFE não centraliza nos 80mm nem sai da bobina física. */
      width: ${!isNfce ? "auto" : is58mm ? "min(40mm, calc(100% - 10mm))" : "min(62mm, calc(100% - 10mm))"};
      max-width: ${!isNfce ? "800px" : is58mm ? "min(40mm, calc(100% - 10mm))" : "min(62mm, calc(100% - 10mm))"};
      overflow: ${isNfce ? "hidden" : "visible"};
      margin-top: 0;
      margin-bottom: 0;
      margin-left: ${!isNfce ? "auto" : is58mm ? "clamp(5mm, calc((100% - 40mm) / 2), 9mm)" : "clamp(5mm, calc((100% - 62mm) / 2), 9mm)"};
      margin-right: ${!isNfce ? "auto" : "0"};
      font-size: ${!isNfce ? "12px" : is58mm ? "calc(clamp(7.8px, 4.2cqw, 9.5px) * var(--fit, 1))" : "calc(clamp(9px, 3.6cqw, 11px) * var(--fit, 1))"};
      line-height: ${is58mm ? "1.25" : "1.32"};
    }
    .center { text-align: center; }
    .right { text-align: right; }
    .bold { font-weight: bold; }
    .mono { font-family: 'Courier New', Courier, monospace; }
    .divider { border-top: 2px dashed #000; margin: 5px 0; }
    body * { max-width: 100%; min-width: 0; }
    .row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: baseline;
      column-gap: 4px;
      width: 100%;
      margin: 1.5px 0;
    }
    .row > span:last-child { white-space: nowrap; text-align: right; }
    .row > span:first-child { overflow-wrap: anywhere; }
    .total-line { font-size: ${is58mm ? "calc(clamp(9.5px, 5.2cqw, 11.5px) * var(--fit, 1))" : "calc(clamp(11px, 4.6cqw, 14px) * var(--fit, 1))"}; }
    .break-anywhere { overflow-wrap: anywhere; word-break: break-all; }
    .homolog {
      border: 2px dashed #000;
      padding: 3px 4px;
      margin: 4px 0;
      font-weight: bold;
      text-align: center;
      font-size: calc(${is58mm ? "8px" : "9.5px"} * var(--fit, 1)); overflow-wrap: anywhere;
    }
    .items-table {
      width: 100%;
      border-collapse: collapse;
      font-size: calc(${is58mm ? "7.8px" : "9.8px"} * var(--fit, 1));
      margin: 2px 0;
    }
    .items-table thead th {
      border-top: 2px dashed #000;
      border-bottom: 2px dashed #000;
      padding: 3px 1px;
      text-align: left;
      font-weight: bold;
    }
    .items-table thead th.right { text-align: right; }
    .items-table thead th.center { text-align: center; }
    .items-table tbody td {
      padding: 2.5px 1px;
      vertical-align: top;
      overflow-wrap: anywhere;
      word-break: break-word;
    }
    .access-key {
      font-size: calc(${is58mm ? "7.8px" : "9.4px"} * var(--fit, 1));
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
      flex-shrink: 1;
      min-width: 0;
      width: min(${qrSize}px, 42cqw);
      height: auto;
    }
    .qr-box svg { width: 100%; height: auto; display: block; }
    .qr-meta {
      flex: 1;
      font-size: calc(${is58mm ? "7.8px" : "9.8px"} * var(--fit, 1));
      overflow-wrap: anywhere;
      line-height: ${is58mm ? "1.26" : "1.38"};
    }
    .footer-tax {
      font-size: calc(${is58mm ? "7.8px" : "9.5px"} * var(--fit, 1));
      line-height: 1.32;
    }
    @media print {
      @page { size: ${isNfce ? (is58mm ? "58mm" : "80mm") + " auto" : "A4"}; margin: ${isNfce ? "0" : "10mm"}; }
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
    <div class="row bold total-line">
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
    <div class="center break-anywhere">https://nfce.fazenda.${uf.toLowerCase()}.gov.br/consulta</div>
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
      <div style="margin-top:2px;">NexaPDV / Sistema: v${APP_VERSION}</div>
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
    function fitDanfe() {
      var scale = 1;
      document.body.style.setProperty("--fit", "1");
      for (var i = 0; i < 16; i++) {
        var overflow = document.body.scrollWidth - document.body.clientWidth;
        var rows = document.querySelectorAll(".row");
        for (var j = 0; j < rows.length; j++) {
          overflow = Math.max(overflow, rows[j].scrollWidth - rows[j].clientWidth);
        }
        if (overflow <= 1 || scale <= 0.68) break;
        scale = Math.max(0.68, scale - 0.04);
        document.body.style.setProperty("--fit", String(scale));
      }
      document.body.setAttribute("data-fit-scale", scale.toFixed(2));
    }
    window.addEventListener("beforeprint", fitDanfe);
    window.onload = function () {
      fitDanfe();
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
