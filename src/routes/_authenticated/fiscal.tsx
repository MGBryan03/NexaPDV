import { useState } from "react";
import { FeatureGate } from "@/components/FeatureGate";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  FileCheck2,
  ShieldAlert,
  Settings2,
  Tags,
  FileCode2,
  ClipboardCheck,
  Download,
  Ban,
  Send,
  CheckCircle2,
  AlertTriangle,
  type LucideIcon,
} from "lucide-react";
import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  getFiscalSettings,
  saveFiscalSettings,
  validateFiscalReadiness,
  listProductFiscalProfiles,
  saveProductFiscalProfile,
  listFiscalDocuments,
  issueFiscalDocument,
  cancelFiscalDocument,
  downloadXmlFile,
  type FiscalSettingsRecord,
  type FiscalDocumentRecord,
  printFiscalDanfe,
} from "@/services/fiscal.service";
import { toast } from "sonner";
import { brl, formatPhoneBR, decimalBR, maskCnpjInput, maskCpfCnpjInput } from "@/utils/format";

export const Route = createFileRoute("/_authenticated/fiscal")({
  head: () => ({ meta: [{ title: "Módulo Fiscal — NexaPDV" }] }),
  component: () => (
    <FeatureGate module="nexa_fiscal" allowReadOnly={false}>
      <FiscalModulePage />
    </FeatureGate>
  ),
});

type FiscalTab = "settings" | "products" | "documents" | "checklist";

const BRAZIL_UFS = [
  "AC",
  "AL",
  "AP",
  "AM",
  "BA",
  "CE",
  "DF",
  "ES",
  "GO",
  "MA",
  "MT",
  "MS",
  "MG",
  "PA",
  "PB",
  "PR",
  "PE",
  "PI",
  "RJ",
  "RN",
  "RS",
  "RO",
  "RR",
  "SC",
  "SP",
  "SE",
  "TO",
];

function FiscalModulePage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<FiscalTab>("settings");
  const [draft, setDraft] = useState<FiscalSettingsRecord | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  // Tributação de produto em edição
  const [editingProductId, setEditingProductId] = useState<string>("");
  const [ncmInput, setNcmInput] = useState("22021000");
  const [cestInput, setCestInput] = useState("");
  const [cfopInput, setCfopInput] = useState("5102");
  const [csosnInput, setCsosnInput] = useState("102");
  const [originInput, setOriginInput] = useState(0);

  // Emissão homologação/teste & cancelamento
  const [testDocModel, setTestDocModel] = useState<"65" | "55">("65");
  const [testCustomerDoc, setTestCustomerDoc] = useState("");
  const [testAmount, setTestAmount] = useState("25.00");
  const [issuingTest, setIssuingTest] = useState(false);

  const [cancellingDoc, setCancellingDoc] = useState<FiscalDocumentRecord | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancellingLoading, setCancellingLoading] = useState(false);

  const { data: company } = useQuery({
    queryKey: ["current-company-fiscal"],
    queryFn: async () => {
      const id = await getCurrentCompanyId();
      if (!id) return null;
      const { data } = await supabase
        .from("companies")
        .select("id, name")
        .eq("id", id)
        .maybeSingle();
      return data;
    },
  });
  const companyId = company?.id || "";

  const { data: settingsData } = useQuery({
    queryKey: ["fiscal-settings"],
    queryFn: async () => {
      const companyId = await getCurrentCompanyId();
      if (!companyId) return null;
      return getFiscalSettings(companyId);
    },
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const { data: products = [] } = useQuery({
    queryKey: ["fiscal-products", companyId],
    queryFn: async () => {
      const { data } = await supabase
        .from("products")
        .select("id, name, price, sku, barcode")
        .eq("company_id", companyId)
        .order("name");
      return data || [];
    },
    enabled: Boolean(companyId),
  });

  const { data: fiscalProfiles = [] } = useQuery({
    queryKey: ["product-fiscal-profiles", companyId],
    queryFn: () => listProductFiscalProfiles(companyId),
    enabled: Boolean(companyId),
  });

  const { data: documents = [] } = useQuery({
    queryKey: ["fiscal-documents", companyId],
    queryFn: () => listFiscalDocuments(companyId),
    enabled: Boolean(companyId),
  });

  const current = draft ?? settingsData;
  const readinessIssues = current ? validateFiscalReadiness(current, testDocModel) : [];

  async function handleSaveSettings() {
    if (!current) return;
    setSavingSettings(true);
    try {
      const saved = await saveFiscalSettings(current);
      qc.setQueryData(["fiscal-settings"], saved);
      setDraft(saved);
      if (saved.activation_blocker) {
        toast.warning(
          `Configuração salva, mas a emissão segue bloqueada: ${saved.activation_blocker}.`,
        );
      } else {
        toast.success("Configurações fiscais salvas!");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar configurações fiscais.");
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleSaveProductTax() {
    if (!companyId || !editingProductId) {
      toast.error("Selecione um produto para configurar a tributação.");
      return;
    }
    try {
      await saveProductFiscalProfile({
        company_id: companyId,
        product_id: editingProductId,
        ncm: ncmInput,
        cest: cestInput || null,
        cfop_internal: cfopInput,
        cfop_interstate: cfopInput.startsWith("5") ? `6${cfopInput.slice(1)}` : "6102",
        origin_code: originInput,
        csosn: csosnInput,
        cst_icms: "00",
        icms_rate: 0,
        pis_cst: "49",
        cofins_cst: "49",
      });
      qc.invalidateQueries({ queryKey: ["product-fiscal-profiles", companyId] });
      toast.success("Tributação fiscal do produto salva!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar tributação.");
    }
  }

  async function handleIssueFiscalTest() {
    if (!companyId || !current) return;
    const issues = validateFiscalReadiness(current, testDocModel);
    if (issues.length > 0) {
      toast.error(issues[0]);
      return;
    }
    setIssuingTest(true);
    try {
      const amount = parseFloat(testAmount) || 25;
      const sampleProd = products[0];
      const sampleProfile = fiscalProfiles.find((p) => p.product_id === sampleProd?.id);

      const doc = await issueFiscalDocument({
        companyId,
        docModel: testDocModel,
        customerDocument: testCustomerDoc,
        customerName: testCustomerDoc ? "CONSUMIDOR IDENTIFICADO" : undefined,
        totalAmount: amount,
        items: [
          {
            code: sampleProd?.sku || "001",
            name: sampleProd?.name || "MERCADORIA TESTE HOMOLOGACAO",
            ncm: sampleProfile?.ncm || "",
            cfop: sampleProfile?.cfop_internal || "",
            origin_code: sampleProfile?.origin_code ?? 0,
            csosn: sampleProfile?.csosn || "",
            qty: 1,
            unit_price: amount,
            total: amount,
          },
        ],
      });
      qc.invalidateQueries({ queryKey: ["fiscal-documents", companyId] });
      qc.invalidateQueries({ queryKey: ["fiscal-settings"] });
      setDraft(null);
      toast.success(
        `${doc.doc_model === "65" ? "NFC-e" : "NF-e"} nº ${doc.doc_number} autorizada com sucesso!`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao emitir documento fiscal.");
    } finally {
      setIssuingTest(false);
    }
  }

  async function handleConfirmCancel() {
    if (!companyId || !cancellingDoc) return;
    setCancellingLoading(true);
    try {
      await cancelFiscalDocument({
        companyId,
        documentId: cancellingDoc.id,
        reason: cancelReason,
      });
      qc.invalidateQueries({ queryKey: ["fiscal-documents", companyId] });
      toast.success("Documento fiscal cancelado com evento 110111 registrado!");
      setCancellingDoc(null);
      setCancelReason("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao cancelar nota.");
    } finally {
      setCancellingLoading(false);
    }
  }

  const TABS: Array<{ id: FiscalTab; label: string; icon: LucideIcon }> = [
    { id: "settings", label: "Emitente & Certificado A1", icon: Settings2 },
    { id: "products", label: "Tributação de Produtos", icon: Tags },
    { id: "documents", label: "Notas Emitidas & XML", icon: FileCode2 },
    { id: "checklist", label: "Checklist Contábil", icon: ClipboardCheck },
  ];

  return (
    <div className="space-y-6 p-4 md:p-6 max-w-6xl mx-auto">
      {/* Cabeçalho com Aviso Legal */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <FileCheck2 className="h-6 w-6 text-primary" />
            <h1 className="text-2xl font-bold tracking-tight">
              Módulo Fiscal Brasileiro (NFC-e / NF-e)
            </h1>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Emissão fiscal eletrônica separada dos comprovantes não fiscais do PDV, isolada por
            estabelecimento, regime tributário e UF.
          </p>
        </div>

        {current && (
          <div className="flex items-center gap-2">
            <Badge variant={current.fiscal_enabled ? "default" : "secondary"}>
              {current.fiscal_enabled ? "Módulo Fiscal Ativo" : "Apenas Não-Fiscal"}
            </Badge>
            <Badge variant="outline">
              {current.environment === "production" ? "PRODUÇÃO SEFAZ" : "HOMOLOGAÇÃO (TESTES)"}
            </Badge>
          </div>
        )}
      </div>

      {/* Aviso de Separação Fiscal vs Não-Fiscal */}
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs flex items-start gap-2.5">
        <ShieldAlert className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
        <div>
          <strong>Separação Legal Garantida:</strong> Os recibos térmicos comuns do caixa continuam
          sendo comprovantes não fiscais. A emissão opcional de NFC-e (Modelo 65) e NF-e (Modelo 55)
          — acionada no PDV, no Histórico de Vendas ou diretamente aqui — passa exclusivamente por
          este módulo após configuração e certificado digital A1 válido.
        </div>
      </div>

      {/* Navegação por Abas */}
      <div className="flex flex-wrap gap-2 border-b pb-3">
        {TABS.map((t) => {
          const Icon = t.icon;
          return (
            <Button
              key={t.id}
              type="button"
              size="sm"
              variant={tab === t.id ? "default" : "outline"}
              onClick={() => setTab(t.id)}
              className="gap-1.5"
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </Button>
          );
        })}
      </div>
      {/* ABA 1: CONFIGURAÇÃO DO EMITENTE, REGIME TRIBUTÁRIO E CERTIFICADO A1 */}
      {tab === "settings" && current && (
        <div className="space-y-5">
          {readinessIssues.length > 0 && (
            <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-3.5 text-xs">
              <strong>Emissão fiscal bloqueada.</strong> Pendências para homologação:
              <ul className="list-disc pl-5 mt-1 space-y-0.5">
                {readinessIssues.map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="rounded-2xl border bg-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
              <div>
                <h2 className="text-base font-bold">1. Ativação, Ambiente & Provedor Fiscal</h2>
                <p className="text-xs text-muted-foreground">
                  Configure apenas para estabelecimentos que exigem emissão fiscal eletrônica.
                </p>
              </div>
              <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={current.fiscal_enabled}
                  onChange={(e) => setDraft({ ...current, fiscal_enabled: e.target.checked })}
                />
                Ativar Emissão Fiscal neste Estabelecimento
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-3 text-xs">
              <div className="space-y-1">
                <Label className="text-xs">Ambiente SEFAZ</Label>
                <select
                  className="w-full rounded-md border bg-background px-2.5 py-2 text-xs"
                  value={current.environment}
                  onChange={(e) =>
                    setDraft({
                      ...current,
                      environment: e.target.value as FiscalSettingsRecord["environment"],
                    })
                  }
                >
                  <option value="homologation">Homologação (Sem validade jurídica)</option>
                  <option value="production">Produção (Validade Fiscal SEFAZ)</option>
                </select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Provedor Fiscal Integrado</Label>
                <select
                  className="w-full rounded-md border bg-background px-2.5 py-2 text-xs"
                  value={current.provider}
                  onChange={(e) =>
                    setDraft({
                      ...current,
                      provider: e.target.value as FiscalSettingsRecord["provider"],
                    })
                  }
                >
                  <option value="disabled">Nenhum (emissão bloqueada)</option>
                  <option value="focus_nfe">Focus NFe API</option>
                  <option value="nuvem_fiscal">Nuvem Fiscal API</option>
                  <option value="plugnotas">PlugNotas / TecnoSpeed</option>
                </select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Regime Tributário (CRT)</Label>
                <select
                  className="w-full rounded-md border bg-background px-2.5 py-2 text-xs"
                  value={current.tax_regime}
                  onChange={(e) =>
                    setDraft({
                      ...current,
                      tax_regime: e.target.value as FiscalSettingsRecord["tax_regime"],
                    })
                  }
                >
                  <option value="mei">MEI (Microempreendedor Individual)</option>
                  <option value="simples_nacional">Simples Nacional (CRT 1)</option>
                  <option value="simples_excesso">Simples Nacional - Excesso Sublimite</option>
                  <option value="lucro_presumido">Lucro Presumido (CRT 3)</option>
                  <option value="lucro_real">Lucro Real (CRT 3)</option>
                </select>
              </div>
            </div>

            <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 text-xs">
              <div className="space-y-1">
                <Label className="text-xs">CNPJ do Emitente</Label>
                <Input
                  value={maskCnpjInput(current.cnpj || "")}
                  inputMode="numeric"
                  autoComplete="off"
                  onChange={(e) =>
                    setDraft({ ...current, cnpj: e.target.value.replace(/\D/g, "").slice(0, 14) })
                  }
                  placeholder="00.000.000/0001-00"
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Inscrição Estadual (IE)</Label>
                <Input
                  value={current.ie}
                  inputMode="numeric"
                  autoComplete="off"
                  onChange={(e) =>
                    setDraft({
                      ...current,
                      ie: e.target.value
                        .toUpperCase()
                        .replace(/[^0-9A-Z]/g, "")
                        .slice(0, 14),
                    })
                  }
                  placeholder="Ex: 110042490114"
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">UF (Estado SEFAZ)</Label>
                <select
                  className="w-full rounded-md border bg-background px-2.5 py-2 text-xs"
                  value={current.uf}
                  onChange={(e) => setDraft({ ...current, uf: e.target.value })}
                >
                  {BRAZIL_UFS.map((uf) => (
                    <option key={uf} value={uf}>
                      {uf}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Código IBGE Município</Label>
                <Input
                  value={current.city_ibge_code || ""}
                  onChange={(e) => setDraft({ ...current, city_ibge_code: e.target.value })}
                  placeholder="Ex: 3550308 (São Paulo)"
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Razão Social Oficial (conforme CNPJ)</Label>
              <Input
                value={current.legal_name}
                onChange={(e) => setDraft({ ...current, legal_name: e.target.value })}
                placeholder="Ex: COMERCIO DE ALIMENTOS LTDA"
                className="h-9 text-xs"
              />
            </div>
          </div>
          {/* Bloco 2: NFC-e CSC, NF-e Séries & Certificado Digital A1 */}
          <div className="grid gap-5 md:grid-cols-2">
            <div className="rounded-2xl border bg-card p-5 space-y-3 text-xs">
              <h3 className="text-sm font-bold">2. Parâmetros NFC-e (Mod. 65) & NF-e (Mod. 55)</h3>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs">ID Token CSC (SEFAZ)</Label>
                  <Input
                    value={current.nfce_csc_id || ""}
                    onChange={(e) => setDraft({ ...current, nfce_csc_id: e.target.value })}
                    placeholder={
                      current.csc_configured
                        ? "Configurado no servidor — deixe vazio para manter"
                        : "Ex: 000001"
                    }
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Código CSC NFC-e</Label>
                  <Input
                    type="password"
                    autoComplete="off"
                    value={current.nfce_csc_token || ""}
                    onChange={(e) => setDraft({ ...current, nfce_csc_token: e.target.value })}
                    placeholder={
                      current.csc_configured
                        ? "Configurado — deixe vazio para manter"
                        : "Token fornecido pela SEFAZ"
                    }
                    className="h-8 text-xs"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                <div>
                  <Label className="text-[11px]">Série NFC-e</Label>
                  <Input
                    type="number"
                    min={1}
                    step={1}
                    value={current.nfce_series}
                    onChange={(e) =>
                      setDraft({ ...current, nfce_series: Number(e.target.value) || 1 })
                    }
                    className="h-8 text-xs"
                  />
                </div>
                <div>
                  <Label className="text-[11px]">Próx. NFC-e</Label>
                  <Input
                    type="number"
                    min={1}
                    step={1}
                    value={current.nfce_next_number}
                    onChange={(e) =>
                      setDraft({ ...current, nfce_next_number: Number(e.target.value) || 1 })
                    }
                    className="h-8 text-xs"
                  />
                </div>
                <div>
                  <Label className="text-[11px]">Série NF-e</Label>
                  <Input
                    type="number"
                    min={1}
                    step={1}
                    value={current.nfe_series}
                    onChange={(e) =>
                      setDraft({ ...current, nfe_series: Number(e.target.value) || 1 })
                    }
                    className="h-8 text-xs"
                  />
                </div>
                <div>
                  <Label className="text-[11px]">Próx. NF-e</Label>
                  <Input
                    type="number"
                    min={1}
                    step={1}
                    value={current.nfe_next_number}
                    onChange={(e) =>
                      setDraft({ ...current, nfe_next_number: Number(e.target.value) || 1 })
                    }
                    className="h-8 text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="rounded-2xl border bg-card p-5 space-y-3 text-xs">
              <h3 className="text-sm font-bold">3. Certificado Digital ICP-Brasil (Modelo A1)</h3>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs">Status do Certificado A1</Label>
                  <select
                    className="w-full rounded-md border bg-background px-2 py-1.5 text-xs"
                    value={current.cert_status}
                    onChange={(e) =>
                      setDraft({
                        ...current,
                        cert_status: e.target.value as FiscalSettingsRecord["cert_status"],
                      })
                    }
                  >
                    <option value="missing">Não instalado</option>
                    <option value="valid">Válido e Instalado no Provedor</option>
                    <option value="expiring_soon">Vencendo em breve (&lt; 30 dias)</option>
                    <option value="expired">Vencido (Bloqueia emissão)</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Validade do Certificado</Label>
                  <Input
                    type="date"
                    value={current.cert_expires_at || ""}
                    onChange={(e) =>
                      setDraft({ ...current, cert_expires_at: e.target.value || null })
                    }
                    className="h-8 text-xs"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Titular / CN do Certificado</Label>
                <Input
                  value={current.cert_subject || ""}
                  onChange={(e) => setDraft({ ...current, cert_subject: e.target.value })}
                  placeholder="Ex: CN=EMPRESA LTDA:00000000000100"
                  className="h-8 text-xs"
                />
              </div>
            </div>
          </div>

          <Button onClick={handleSaveSettings} disabled={savingSettings}>
            {savingSettings ? "Salvando..." : "Salvar Configurações Fiscais"}
          </Button>
        </div>
      )}
      {/* ABA 2: CONFIGURAÇÃO TRIBUTÁRIA DE PRODUTOS (NCM / CFOP / CSOSN) */}
      {tab === "products" && (
        <div className="space-y-5">
          <div className="rounded-2xl border bg-card p-5 space-y-4 text-xs">
            <h2 className="text-base font-bold">
              Classificação Fiscal por Produto (NCM, CFOP e CSOSN)
            </h2>
            <div className="grid gap-3 sm:grid-cols-6">
              <div className="sm:col-span-2 space-y-1">
                <Label className="text-xs">Produto</Label>
                <select
                  className="w-full rounded-md border bg-background px-2.5 py-2 text-xs"
                  value={editingProductId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setEditingProductId(id);
                    const found = fiscalProfiles.find((p) => p.product_id === id);
                    if (found) {
                      setNcmInput(found.ncm);
                      setCestInput(found.cest || "");
                      setCfopInput(found.cfop_internal);
                      setCsosnInput(found.csosn);
                      setOriginInput(found.origin_code);
                    }
                  }}
                >
                  <option value="">Selecione um produto...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">NCM (8 dígitos)</Label>
                <Input
                  value={ncmInput}
                  onChange={(e) => setNcmInput(e.target.value.replace(/\D/g, "").slice(0, 8))}
                  placeholder="22021000"
                  className="h-9 font-mono text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">CFOP Interno</Label>
                <Input
                  value={cfopInput}
                  onChange={(e) => setCfopInput(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  placeholder="5102"
                  className="h-9 font-mono text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">CSOSN / CST</Label>
                <select
                  className="w-full rounded-md border bg-background px-2 py-2 text-xs"
                  value={csosnInput}
                  onChange={(e) => setCsosnInput(e.target.value)}
                >
                  <option value="102">102 - Trib. sem crédito</option>
                  <option value="101">101 - Trib. com crédito</option>
                  <option value="500">500 - ICMS cobrado por ST</option>
                  <option value="300">300 - Imune</option>
                  <option value="400">400 - Não tributada</option>
                </select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Origem</Label>
                <select
                  className="w-full rounded-md border bg-background px-2 py-2 text-xs"
                  value={originInput}
                  onChange={(e) => setOriginInput(Number(e.target.value))}
                >
                  <option value={0}>0 - Nacional</option>
                  <option value={1}>1 - Estrang. Imp. Direta</option>
                  <option value={2}>2 - Estrang. Merc. Interno</option>
                </select>
              </div>
            </div>

            <Button size="sm" onClick={handleSaveProductTax}>
              Salvar Tributação do Produto
            </Button>
          </div>

          <div className="rounded-2xl border bg-card divide-y text-xs">
            {products.length === 0 ? (
              <div className="p-4 text-muted-foreground">Nenhum produto cadastrado.</div>
            ) : (
              products.map((prod) => {
                const prof = fiscalProfiles.find((f) => f.product_id === prod.id);
                return (
                  <div
                    key={prod.id}
                    className="flex flex-wrap items-center justify-between gap-2 p-3.5"
                  >
                    <div className="font-semibold">{prod.name}</div>
                    {prof ? (
                      <div className="font-mono text-muted-foreground">
                        NCM: <strong>{prof.ncm}</strong> • CFOP:{" "}
                        <strong>{prof.cfop_internal}</strong> • CSOSN: <strong>{prof.csosn}</strong>
                      </div>
                    ) : (
                      <Badge variant="secondary">Pendente de classificação fiscal</Badge>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
      {/* ABA 3: EMISSÃO HOMOLOGAÇÃO, ARMAZENAMENTO DE XML E CANCELAMENTOS */}
      {tab === "documents" && (
        <div className="space-y-5 text-xs">
          <div className="rounded-2xl border bg-card p-5 space-y-3">
            <h2 className="text-base font-bold">
              Emissão Avulsa / Teste de Homologação (NFC-e / NF-e)
            </h2>
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="space-y-1">
                <Label className="text-xs">Modelo Fiscal</Label>
                <select
                  className="w-full rounded-md border bg-background px-2.5 py-2 text-xs"
                  value={testDocModel}
                  onChange={(e) => setTestDocModel(e.target.value as "65" | "55")}
                >
                  <option value="65">NFC-e (Modelo 65 - Consumidor)</option>
                  <option value="55">NF-e (Modelo 55 - Danfe)</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">CPF / CNPJ Destinatário (Opcional)</Label>
                <Input
                  value={maskCpfCnpjInput(testCustomerDoc)}
                  inputMode="numeric"
                  onChange={(e) => setTestCustomerDoc(e.target.value.replace(/\D/g, ""))}
                  placeholder="000.000.000-00"
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Valor Total (R$)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={testAmount}
                  onChange={(e) => setTestAmount(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="flex items-end">
                <Button
                  className="w-full gap-1.5"
                  disabled={issuingTest}
                  onClick={handleIssueFiscalTest}
                >
                  <Send className="h-4 w-4" />
                  {issuingTest ? "Transmitindo..." : "Emitir Documento"}
                </Button>
              </div>
            </div>
          </div>

          {cancellingDoc && (
            <div className="rounded-2xl border border-destructive/50 bg-destructive/10 p-4 space-y-3">
              <div className="font-bold text-destructive">
                Cancelar {cancellingDoc.doc_model === "65" ? "NFC-e" : "NF-e"} nº{" "}
                {cancellingDoc.doc_number} (Evento SEFAZ 110111)
              </div>
              <Input
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Justificativa do cancelamento (mínimo 15 caracteres)..."
                className="h-9 text-xs bg-background"
              />
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={cancellingLoading}
                  onClick={handleConfirmCancel}
                >
                  {cancellingLoading ? "Cancelando..." : "Confirmar Cancelamento SEFAZ"}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setCancellingDoc(null)}>
                  Fechar
                </Button>
              </div>
            </div>
          )}

          <div className="rounded-2xl border bg-card divide-y">
            {documents.length === 0 ? (
              <div className="p-4 text-muted-foreground">
                Nenhum documento fiscal emitido ainda.
              </div>
            ) : (
              documents.map((doc) => (
                <div key={doc.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="space-y-1">
                    <div className="font-bold flex items-center gap-2">
                      {doc.doc_model === "65" ? "NFC-e" : "NF-e"} #{doc.doc_number} (Série{" "}
                      {doc.series})
                      <Badge
                        variant={
                          doc.status === "authorized"
                            ? "default"
                            : doc.status === "cancelled" || doc.status === "rejected"
                              ? "destructive"
                              : "secondary"
                        }
                      >
                        {
                          {
                            draft: "RASCUNHO",
                            pending: "PENDENTE",
                            processing: "PROCESSANDO",
                            authorized: "AUTORIZADA",
                            rejected: "REJEITADA",
                            comm_error: "ERRO DE COMUNICAÇÃO",
                            cancel_requested: "CANCELAMENTO SOLICITADO",
                            cancelled: "CANCELADA",
                          }[doc.status]
                        }
                      </Badge>
                      <Badge variant="outline">
                        {doc.environment === "production" ? "Produção" : "Homologação"}
                      </Badge>
                    </div>
                    <div className="font-mono text-[11px] text-muted-foreground">
                      Chave: {doc.access_key || "— (sem autorização)"}
                    </div>
                    <div className="text-muted-foreground">
                      Protocolo: {doc.protocol_number || "—"} • Valor:{" "}
                      <strong>{brl(doc.total_amount)}</strong>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {(doc.status === "authorized" || doc.status === "cancelled") && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => printFiscalDanfe(doc, current ?? undefined)}
                      >
                        Imprimir DANFE
                      </Button>
                    )}
                    {doc.xml_authorized && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          downloadXmlFile(
                            `${doc.doc_model === "65" ? "NFCe" : "NFe"}_${doc.access_key}.xml`,
                            doc.xml_authorized!,
                          )
                        }
                      >
                        <Download className="h-3.5 w-3.5 mr-1" />
                        XML Autorizado
                      </Button>
                    )}
                    {doc.xml_cancellation && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          downloadXmlFile(
                            `CANCELAMENTO_${doc.access_key}.xml`,
                            doc.xml_cancellation!,
                          )
                        }
                      >
                        <Download className="h-3.5 w-3.5 mr-1" />
                        XML Cancelamento
                      </Button>
                    )}
                    {doc.status === "authorized" && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive hover:text-destructive"
                        onClick={() => {
                          setCancellingDoc(doc);
                          setCancelReason("");
                        }}
                      >
                        <Ban className="h-3.5 w-3.5 mr-1" />
                        Cancelar Nota
                      </Button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ABA 4: VALIDAÇÃO CONTÁBIL E TÉCNICA */}
      {tab === "checklist" && current && (
        <div className="rounded-2xl border bg-card p-5 space-y-4 text-xs">
          <h2 className="text-base font-bold">Checklist de Prontidão Fiscal & Contábil</h2>

          {readinessIssues.length === 0 ? (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 flex items-center gap-2 text-emerald-500 font-semibold">
              <CheckCircle2 className="h-5 w-5 shrink-0" />
              Todos os pré-requisitos técnicos do emitente e certificado A1 estão preenchidos!
            </div>
          ) : (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 space-y-1.5">
              <div className="font-bold text-amber-500 flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4" />
                Pendências antes de liberar emissão em Produção:
              </div>
              <ul className="list-disc pl-5 space-y-1">
                {readinessIssues.map((iss) => (
                  <li key={iss}>{iss}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2 pt-2">
            <div className="space-y-1">
              <Label className="text-xs">Contador Responsável pela Validação Tributária</Label>
              <Input
                value={current.accountant_name || ""}
                onChange={(e) => setDraft({ ...current, accountant_name: e.target.value })}
                placeholder="Nome do contador ou escritório contábil"
                className="h-9 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Registro CRC do Contador</Label>
              <Input
                value={current.accountant_crc || ""}
                onChange={(e) => setDraft({ ...current, accountant_crc: e.target.value })}
                placeholder="Ex: 1SP123456/O-0"
                className="h-9 text-xs"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={current.accountant_validated}
              onChange={(e) => setDraft({ ...current, accountant_validated: e.target.checked })}
            />
            Confirmo que NCM, CFOP, CSOSN/CST e regime tributário foram validados com o contador.
          </label>

          <Button size="sm" onClick={handleSaveSettings}>
            Salvar Validação Contábil
          </Button>
        </div>
      )}
    </div>
  );
}
