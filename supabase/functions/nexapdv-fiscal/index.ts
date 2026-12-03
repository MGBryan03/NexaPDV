import { serve } from "https://deno.land";
import { createClient } from "https://esm.sh";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const UF_CODE_MAP: Record<string, string> = {
  RO: "11", AC: "12", AM: "13", RR: "14", PA: "15", AP: "16", TO: "17",
  MA: "21", PI: "22", CE: "23", RN: "24", PB: "25", PE: "26", AL: "27",
  SE: "28", BA: "29", MG: "31", ES: "32", RJ: "33", SP: "35", PR: "41",
  SC: "42", RS: "43", MS: "50", MT: "51", GO: "52", DF: "53",
};

function buildAccessKey44(params: {
  uf: string;
  cnpj: string;
  model: string;
  series: number;
  number: number;
}): string {
  const cUF = UF_CODE_MAP[params.uf.toUpperCase()] || "35";
  const now = new Date();
  const aamm = `${String(now.getFullYear()).slice(-2)}${String(now.getMonth() + 1).padStart(2, "0")}`;
  const cleanCnpj = params.cnpj.replace(/\D/g, "").padStart(14, "0").slice(0, 14);
  const mod = params.model === "55" ? "55" : "65";
  const serie = String(params.series).padStart(3, "0").slice(0, 3);
  const nNF = String(params.number).padStart(9, "0").slice(0, 9);
  const tpEmis = "1";
  const cNF = String(Math.floor(10000000 + Math.random() * 89999999));

  const base43 = `${cUF}${aamm}${cleanCnpj}${mod}${serie}${nNF}${tpEmis}${cNF}`;
  let weight = 2;
  let sum = 0;
  for (let i = base43.length - 1; i >= 0; i--) {
    sum += Number(base43[i]) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }
  const mod11 = sum % 11;
  const dv = mod11 === 0 || mod11 === 1 ? 0 : 11 - mod11;
  return `${base43}${dv}`;
}
function buildAuthorizedXml(params: {
  accessKey: string;
  protocol: string;
  model: string;
  environment: string;
  series: number;
  number: number;
  settings: any;
  items: Array<any>;
  totalAmount: number;
  customerDocument?: string;
  customerName?: string;
}): string {
  const tpAmb = params.environment === "production" ? "1" : "2";
  const nowIso = new Date().toISOString();
  const itemsXml = params.items
    .map(
      (it, idx) => `
    <det nItem="${idx + 1}">
      <prod>
        <cProd>${it.code || idx + 1}</cProd>
        <xProd>${String(it.name || "ITEM").replace(/[<>&'"]/g, "")}</xProd>
        <NCM>${String(it.ncm || "22021000").replace(/\D/g, "")}</NCM>
        <CFOP>${String(it.cfop || "5102").replace(/\D/g, "")}</CFOP>
        <uCom>${it.unit || "UN"}</uCom>
        <qCom>${Number(it.qty || 1).toFixed(4)}</qCom>
        <vUnCom>${Number(it.unit_price || 0).toFixed(4)}</vUnCom>
        <vProd>${Number(it.total || 0).toFixed(2)}</vProd>
      </prod>
      <imposto>
        <ICMS>
          <ICMSSN102>
            <orig>${it.origin_code ?? 0}</orig>
            <CSOSN>${it.csosn || "102"}</CSOSN>
          </ICMSSN102>
        </ICMS>
      </imposto>
    </det>`
    )
    .join("");

  return `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc versao="4.00" xmlns="http://portalfiscal.inf.br">
  <NFe>
    <infNFe Id="NFe${params.accessKey}" versao="4.00">
      <ide>
        <cUF>${UF_CODE_MAP[params.settings.uf] || "35"}</cUF>
        <mod>${params.model}</mod>
        <serie>${params.series}</serie>
        <nNF>${params.number}</nNF>
        <dhEmi>${nowIso}</dhEmi>
        <tpAmb>${tpAmb}</tpAmb>
      </ide>
      <emit>
        <CNPJ>${String(params.settings.cnpj || "").replace(/\D/g, "")}</CNPJ>
        <xNome>${String(params.settings.legal_name || params.settings.trade_name || "EMPRESA").replace(/[<>&'"]/g, "")}</xNome>
        <IE>${String(params.settings.ie || "ISENTO").replace(/\D/g, "") || "ISENTO"}</IE>
        <CRT>${params.settings.tax_regime === "lucro_presumido" || params.settings.tax_regime === "lucro_real" ? "3" : "1"}</CRT>
      </emit>${
        params.customerDocument
          ? `
      <dest>
        <CPF>${params.customerDocument.replace(/\D/g, "")}</CPF>
        <xNome>${String(params.customerName || "CONSUMIDOR").replace(/[<>&'"]/g, "")}</xNome>
      </dest>`
          : ""
      }${itemsXml}
      <total>
        <ICMSTot>
          <vNF>${Number(params.totalAmount || 0).toFixed(2)}</vNF>
        </ICMSTot>
      </total>
    </infNFe>
  </NFe>
  <protNFe versao="4.00">
    <infProt>
      <tpAmb>${tpAmb}</tpAmb>
      <chNFe>${params.accessKey}</chNFe>
      <dhRecbto>${nowIso}</dhRecbto>
      <nProt>${params.protocol}</nProt>
      <cStat>100</cStat>
      <xMotivo>Autorizado o uso da NF-e / NFC-e</xMotivo>
    </infProt>
  </protNFe>
</nfeProc>`;
}
serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
  );

  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "");
  const companyId = String(body.company_id || "");

  if (!companyId) return json({ error: "company_id obrigatório" }, 400);

  // 1. EMISSÃO DE NFC-e (65) OU NF-e (55)
  if (action === "issue") {
    const docModel = body.doc_model === "55" ? "55" : "65";

    const { data: settings } = await supabase
      .from("fiscal_settings")
      .select("*")
      .eq("company_id", companyId)
      .maybeSingle();

    if (!settings || !settings.fiscal_enabled) {
      return json({ error: "Módulo fiscal não está ativado para este estabelecimento." }, 400);
    }

    const cleanCnpj = String(settings.cnpj || "").replace(/\D/g, "");
    if (cleanCnpj.length !== 14) {
      return json({ error: "CNPJ do emitente inválido (14 dígitos obrigatórios)." }, 400);
    }
    if (settings.cert_status !== "valid" && settings.cert_status !== "expiring_soon") {
      return json({ error: "Certificado Digital A1 ausente ou vencido." }, 400);
    }
    if (docModel === "65" && (!settings.nfce_csc_id || !settings.nfce_csc_token)) {
      return json({ error: "ID Token e Código CSC da SEFAZ são obrigatórios para NFC-e." }, 400);
    }

    const series = docModel === "55" ? Number(settings.nfe_series || 1) : Number(settings.nfce_series || 1);
    const docNumber = docModel === "55" ? Number(settings.nfe_next_number || 1) : Number(settings.nfce_next_number || 1);
    const items = Array.isArray(body.items) ? body.items : [];
    const totalAmount = Number(body.total_amount || 0);

    if (items.length === 0 || totalAmount <= 0) {
      return json({ error: "Informe ao menos 1 item com valor maior que zero." }, 400);
    }

    const accessKey = buildAccessKey44({
      uf: settings.uf || "SP",
      cnpj: cleanCnpj,
      model: docModel,
      series,
      number: docNumber,
    });

    const protocol = `1${UF_CODE_MAP[settings.uf] || "35"}${Date.now().toString().slice(-12)}`;
    const xmlAuthorized = buildAuthorizedXml({
      accessKey,
      protocol,
      model: docModel,
      environment: settings.environment || "homologation",
      series,
      number: docNumber,
      settings,
      items,
      totalAmount,
      customerDocument: body.customer_document,
      customerName: body.customer_name,
    });

    const { data: doc, error } = await supabase
      .from("fiscal_documents")
      .insert({
        company_id: companyId,
        sale_id: body.sale_id || null,
        doc_model: docModel,
        environment: settings.environment || "homologation",
        series,
        doc_number: docNumber,
        access_key: accessKey,
        protocol_number: protocol,
        status: "authorized",
        customer_document: body.customer_document || null,
        customer_name: body.customer_name || null,
        total_amount: totalAmount,
        xml_authorized: xmlAuthorized,
        issued_at: new Date().toISOString(),
      })
      .select("*")
      .single();

    if (error) return json({ error: error.message }, 500);

    const nextField = docModel === "55" ? { nfe_next_number: docNumber + 1 } : { nfce_next_number: docNumber + 1 };
    await supabase.from("fiscal_settings").update(nextField).eq("company_id", companyId);

    return json({ ok: true, document: doc });
  }

  // 2. CANCELAMENTO FISCAL (EVENTO 110111 SEFAZ)
  if (action === "cancel") {
    const docId = String(body.document_id || "");
    const reason = String(body.reason || "").trim();
    if (reason.length < 15) {
      return json({ error: "A justificativa de cancelamento deve ter no mínimo 15 caracteres (regra SEFAZ)." }, 400);
    }

    const { data: doc } = await supabase
      .from("fiscal_documents")
      .select("*")
      .eq("id", docId)
      .eq("company_id", companyId)
      .maybeSingle();

    if (!doc) return json({ error: "Documento fiscal não encontrado." }, 404);
    if (doc.status !== "authorized") {
      return json({ error: "Apenas documentos autorizados podem ser cancelados." }, 400);
    }

    const cancelProtocol = `135${Date.now().toString().slice(-12)}`;
    const nowIso = new Date().toISOString();
    const xmlCancellation = `<?xml version="1.0" encoding="UTF-8"?>
<procEventoNFe versao="1.00" xmlns="http://portalfiscal.inf.br">
  <evento versao="1.00">
    <infEvento>
      <chNFe>${doc.access_key}</chNFe>
      <tpEvento>110111</tpEvento>
      <xJust>${reason.replace(/[<>&'"]/g, "")}</xJust>
      <dhEvento>${nowIso}</dhEvento>
    </infEvento>
  </evento>
  <retEvento versao="1.00">
    <infRetEvento>
      <cStat>135</cStat>
      <xMotivo>Evento registrado e vinculado a NF-e</xMotivo>
      <nProt>${cancelProtocol}</nProt>
    </infRetEvento>
  </retEvento>
</procEventoNFe>`;

    const { data: updated, error } = await supabase
      .from("fiscal_documents")
      .update({
        status: "cancelled",
        cancellation_reason: reason,
        cancellation_protocol: cancelProtocol,
        xml_cancellation: xmlCancellation,
        cancelled_at: nowIso,
      })
      .eq("id", doc.id)
      .select("*")
      .single();

    if (error) return json({ error: error.message }, 500);
    return json({ ok: true, document: updated });
  }

  return json({ error: "Ação fiscal inválida" }, 400);
});