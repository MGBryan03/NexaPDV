import { useState, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { fetchReceiptSettings, saveReceiptSettings } from "@/repositories/receipt.repository";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  CheckCircle2,
  Building2,
  Upload,
  FileSpreadsheet,
  Rocket,
  Download,
  ArrowRight,
  Store,
  ClipboardCheck,
  ExternalLink,
} from "lucide-react";
import { toast } from "sonner";
import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";
import {
  BUSINESS_SEGMENT_LIST,
  getSegmentDefinition,
  type BusinessSegmentId,
} from "@/config/business-segments";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { parseProductCsv, type ImportIssue } from "@/lib/import-validation";
import { onboardingStepsForAccess } from "@/lib/onboarding-steps";
import { usePermissions } from "@/hooks/usePermissions";
import { brl, formatPhoneBR, maskPhoneInput, plural } from "@/utils/format";
import { PageLoadingSkeleton } from "@/components/PageFeedback";

export const Route = createFileRoute("/_authenticated/onboarding")({
  head: () => ({ meta: [{ title: "Implantação — NexaPDV" }] }),
  component: OnboardingWizardPage,
});

interface CsvProductRow {
  name: string;
  barcode: string;
  price: number;
  cost: number;
  stock: number;
}

function OnboardingWizardPage() {
  const navigate = useNavigate();
  const {
    featureAccess,
    canConfigureCompany,
    licenseCanWrite,
    isLoading: permissionsLoading,
  } = usePermissions();
  // Self-guard: implantação configura a empresa (proprietário/gerente);
  // sem isso nenhuma query/efeito de carga é disparado.
  const canOnboard = canConfigureCompany;
  // Roteiro só com etapas do plano contratado/concessão, renumeradas.
  const visibleSteps = onboardingStepsForAccess(featureAccess);
  const receiptCustomization = featureAccess("personalizacao_comprovantes");
  const segmentAccess = featureAccess("operacoes");
  const [companyId, setCompanyId] = useState<string>("");
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [savingStore, setSavingStore] = useState(false);
  const [completedMilestones, setCompletedMilestones] = useState<number[]>([1]);

  // Etapa 1: Dados da Loja + Segmento
  const [storeName, setStoreName] = useState("");
  const [segment, setSegment] = useState<BusinessSegmentId>("general_retail");
  const [phone, setPhone] = useState("");
  const [pixKey, setPixKey] = useState("");
  const [address, setAddress] = useState("");
  const [printerWidth, setPrinterWidth] = useState<"58mm" | "80mm">("80mm");

  // Etapa 2: Importação CSV
  const [parsedProducts, setParsedProducts] = useState<CsvProductRow[]>([]);
  const [importIssues, setImportIssues] = useState<ImportIssue[]>([]);
  const [importingProducts, setImportingProducts] = useState(false);

  const qc = useQueryClient();

  useEffect(() => {
    if (!canOnboard) return;
    async function loadCompany() {
      const compId = await getCurrentCompanyId();
      if (compId) {
        setCompanyId(compId);
        try {
          const savedChecks = localStorage.getItem(`nexapdv:onboarding-checks:${compId}`);
          if (savedChecks) setCompletedMilestones(JSON.parse(savedChecks));
        } catch {
          // localStorage indisponível ou dado corrompido: mantém os marcos padrão.
        }

        const [{ data: comp }, receiptCfg] = await Promise.all([
          supabase.from("companies").select("*").eq("id", compId).single(),
          fetchReceiptSettings(),
        ]);

        // QA 17/12: checklist derivado do estado real (loja operando
        // não pode mostrar 0/13 só porque o localStorage é novo).
        const [{ count: productCount }, { count: saleCount }] = await Promise.all([
          supabase
            .from("products")
            .select("id", { count: "exact", head: true })
            .eq("company_id", compId),
          supabase
            .from("sales")
            .select("id", { count: "exact", head: true })
            .eq("company_id", compId),
        ]);
        const derived: number[] = [1, 4];
        if (comp?.name) derived.push(3);
        if (comp?.business_segment) derived.push(2);
        if (receiptCfg.pix_key || comp?.pix_key) derived.push(8);
        if (receiptCfg.store_name) derived.push(9);
        if ((productCount ?? 0) > 0) derived.push(6, 7);
        if ((saleCount ?? 0) > 0) derived.push(12, 13);
        setCompletedMilestones((prev) => Array.from(new Set([...prev, ...derived])));

        setStoreName(
          receiptCfg.store_name && receiptCfg.store_name !== "SUA EMPRESA"
            ? receiptCfg.store_name
            : comp?.name || "",
        );
        if (comp?.business_segment) {
          setSegment(comp.business_segment as BusinessSegmentId);
        }
        setPhone(formatPhoneBR(receiptCfg.phone || comp?.phone || ""));
        setPixKey(receiptCfg.pix_key || comp?.pix_key || "");
        setAddress(receiptCfg.address || comp?.address || "");
        if (receiptCfg.paper_width === "58mm" || receiptCfg.paper_width === "80mm") {
          setPrinterWidth(receiptCfg.paper_width);
        }
      }
    }
    loadCompany();
  }, [canOnboard]);

  function markMilestonesDone(nums: number[]) {
    setCompletedMilestones((prev) => {
      const merged = Array.from(new Set([...prev, ...nums]));
      if (companyId) {
        try {
          localStorage.setItem(`nexapdv:onboarding-checks:${companyId}`, JSON.stringify(merged));
        } catch {
          // localStorage indisponível: os marcos ficam apenas em memória.
        }
      }
      return merged;
    });
  }

  function toggleMilestone(num: number) {
    if (num === 1) return; // cadastro existe: não desmarca (QA 17/12)
    setCompletedMilestones((prev) => {
      const next = prev.includes(num) ? prev.filter((n) => n !== num) : [...prev, num];
      if (companyId) {
        try {
          localStorage.setItem(`nexapdv:onboarding-checks:${companyId}`, JSON.stringify(next));
        } catch {
          // localStorage indisponível: os marcos ficam apenas em memória.
        }
      }
      return next;
    });
  }

  async function handleSaveStoreConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!companyId || !storeName.trim()) {
      toast.error("Informe o nome do estabelecimento.");
      return;
    }
    setSavingStore(true);
    try {
      const segDef = getSegmentDefinition(segment);
      // enabled_modules é provisionado pelo plano (banco); o segmento
      // só concede/remove segment_ops. Sobrescrever com defaultModules
      // apagava módulos do plano (settings/team/integrations).
      const { data: current } = await supabase
        .from("companies")
        .select("enabled_modules")
        .eq("id", companyId)
        .maybeSingle();
      const currentModules = Array.isArray(current?.enabled_modules)
        ? (current.enabled_modules as string[])
        : [];
      // segment_ops é o módulo do segmento (Business+): fora do plano
      // a escolha do ramo é só perfil, sem conceder o módulo.
      const nextModules =
        segmentAccess && segDef.defaultModules.includes("segment_ops")
          ? Array.from(new Set([...currentModules, "segment_ops"]))
          : currentModules.filter((m) => m !== "segment_ops" && m !== "operacoes");
      const { error } = await supabase
        .from("companies")
        .update({
          name: storeName.trim(),
          business_segment: segDef.id,
          enabled_modules: nextModules,
          phone: phone.trim(),
          pix_key: pixKey.trim(),
          address: address.trim(),
        })
        .eq("id", companyId);

      if (error) throw error;

      await saveReceiptSettings({
        store_name: storeName.trim(),
        phone: phone.trim() || null,
        pix_key: pixKey.trim() || null,
        address: address.trim() || null,
        ...(receiptCustomization ? { paper_width: printerWidth } : {}),
      });

      markMilestonesDone([1, 2, 3, 8, 9]);
      qc.invalidateQueries({ queryKey: ["receipt-settings"] });
      qc.invalidateQueries({ queryKey: ["current-company"] });
      qc.invalidateQueries({ queryKey: ["my-company-plan-context"] });
      toast.success("Segmento, dados da loja, pagamentos e impressora configurados!");
      setStep(2);
    } catch (err) {
      toast.error((err as Error)?.message || "Erro ao salvar dados da loja.");
    } finally {
      setSavingStore(false);
    }
  }

  function handleDownloadTemplateCsv() {
    const csvContent =
      "nome;codigo_barras;preco_venda;preco_custo;estoque\n" +
      "Coca-Cola Lata 350ml;7894900011517;5.50;3.20;48\n" +
      "Marmitex Executiva Frango;7890000000012;22.00;11.50;20\n" +
      "Água Mineral 500ml;7891234567890;3.50;1.20;60\n";

    const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", "modelo_produtos_nexapdv.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  function handleCsvFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = String(event.target?.result || "");
      // Fase 40.11: prévia validada (zeros do código de barras, duplicidades,
      // preço pt-BR, custo ausente identificado) antes de confirmar.
      const preview = parseProductCsv(text);
      if (preview.rows.length === 0) {
        toast.error("O arquivo CSV precisa ter cabeçalho e pelo menos 1 produto.");
        return;
      }
      setParsedProducts(
        preview.rows.map((r) => ({
          name: r.name,
          barcode: r.barcode,
          price: r.price,
          cost: r.cost ?? 0,
          stock: r.stock,
        })),
      );
      setImportIssues(preview.issues);
      if (preview.hasErrors) {
        toast.error("A planilha tem erros de validação. Confira a prévia antes de importar.");
      } else {
        toast.success(
          `${plural(preview.rows.length, "produto lido", "produtos lidos")} da planilha!`,
        );
      }
    };
    reader.readAsText(file, "UTF-8");
  }

  async function handleConfirmImport() {
    if (!companyId || parsedProducts.length === 0) return;
    setImportingProducts(true);
    try {
      const payload = parsedProducts.map((p) => ({
        name: p.name,
        barcode: p.barcode || null,
        price: p.price,
        cost: p.cost,
        opening_stock: p.stock,
        opening_reason: "Saldo inicial (implantação)",
        active: true,
      }));

      // 38.2: saldo inicial como movimentação de abertura no ledger.
      const { error } = await supabase.rpc("create_products_with_opening_stock_tx", {
        p_products: payload,
      });
      if (error) throw error;

      markMilestonesDone([6, 7]);
      toast.success(`${payload.length} produtos e estoque inicial importados com sucesso!`);
      setStep(3);
    } catch (err) {
      toast.error((err as Error)?.message || "Erro ao importar produtos.");
    } finally {
      setImportingProducts(false);
    }
  }
  if (permissionsLoading) return <PageLoadingSkeleton rows={5} cards={3} />;
  if (!canOnboard) {
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <div className="rounded-xl border bg-card p-6 text-center space-y-2">
          <h1 className="text-xl font-bold">Implantação restrita à gestão</h1>
          <p className="text-sm text-muted-foreground">
            Somente proprietário ou gerente configura a implantação da empresa.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto p-4 md:p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Rocket className="h-6 w-6 text-emerald-500" />
            Assistente de Implantação Comercial — NexaPDV
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            Configure sua empresa, importe seu catálogo com segurança e valide todas as etapas do
            seu plano antes de liberar o caixa.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="secondary">
            Checklist do plano:{" "}
            {permissionsLoading
              ? "…"
              : `${visibleSteps.filter((st) => completedMilestones.includes(st.stepNumber)).length}/${visibleSteps.length}`}
          </Badge>
          <Badge variant="outline">Assistente: passo {step} de 3</Badge>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
        <button
          type="button"
          onClick={() => setStep(1)}
          className={`rounded-xl border p-3 text-left flex items-center gap-2 transition ${
            step === 1 ? "border-emerald-500 bg-emerald-500/10 font-semibold" : "bg-card"
          }`}
        >
          <Building2 className="h-4 w-4 text-emerald-500 shrink-0" />
          <span>1. Empresa, Segmento & Impressora</span>
        </button>

        <button
          type="button"
          onClick={() => setStep(2)}
          className={`rounded-xl border p-3 text-left flex items-center gap-2 transition ${
            step === 2 ? "border-emerald-500 bg-emerald-500/10 font-semibold" : "bg-card"
          }`}
        >
          <FileSpreadsheet className="h-4 w-4 text-emerald-500 shrink-0" />
          <span>2. Produtos & Estoque Inicial</span>
        </button>

        <button
          type="button"
          onClick={() => setStep(3)}
          className={`rounded-xl border p-3 text-left flex items-center gap-2 transition ${
            step === 3 ? "border-emerald-500 bg-emerald-500/10 font-semibold" : "bg-card"
          }`}
        >
          <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
          <span>3. Checklist & Liberação</span>
        </button>
      </div>

      {step === 1 && (
        <form onSubmit={handleSaveStoreConfig} className="rounded-xl border bg-card p-6 space-y-4">
          <h2 className="text-base font-bold">
            1. Dados do Estabelecimento, Segmento, Pagamentos & Impressora
          </h2>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Nome Comercial / Fantasia *</Label>
              <Input
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                placeholder="Ex: Adega & Conveniência do Bairro"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label>Segmento Comercial *</Label>
              <select
                value={segment}
                onChange={(e) => setSegment(e.target.value as BusinessSegmentId)}
                className="w-full h-10 rounded-md border bg-background px-3 text-sm"
              >
                {BUSINESS_SEGMENT_LIST.map((seg) => (
                  <option key={seg.id} value={seg.id}>
                    {seg.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label>Telefone / WhatsApp (sai no comprovante)</Label>
              <Input
                value={phone}
                onChange={(e) => setPhone(maskPhoneInput(e.target.value))}
                inputMode="tel"
                autoComplete="tel"
                placeholder="(11) 99999-9999"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Chave PIX Principal do Caixa</Label>
              <Input
                value={pixKey}
                onChange={(e) => setPixKey(e.target.value)}
                placeholder="CNPJ, E-mail, Celular ou Chave Aleatória"
              />
            </div>

            {receiptCustomization && (
              <div className="space-y-1.5">
                <Label>Largura da Impressora Térmica</Label>
                <select
                  value={printerWidth}
                  onChange={(e) => setPrinterWidth(e.target.value as "58mm" | "80mm")}
                  className="w-full h-10 rounded-md border bg-background px-3 text-sm"
                >
                  <option value="80mm">80mm (Padrão Balcão)</option>
                  <option value="58mm">58mm (Mini Impressora)</option>
                </select>
              </div>
            )}

            <div className="space-y-1.5">
              <Label>Endereço Completo</Label>
              <Input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Rua, Número, Bairro - Cidade/UF"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <Button type="submit" disabled={savingStore || !licenseCanWrite} className="gap-2">
              {savingStore ? "Salvando..." : "Salvar e Avançar"}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </form>
      )}
      {step === 2 && (
        <div className="rounded-xl border bg-card p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold">
                2. Importação Segura de Produtos e Estoque Inicial (.CSV)
              </h2>
              <p className="text-xs text-muted-foreground">
                Importe seus produtos existentes com preço de venda, custo e saldo inicial de
                estoque.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleDownloadTemplateCsv}
              className="gap-2"
            >
              <Download className="h-4 w-4" />
              Baixar Planilha Modelo (.csv)
            </Button>
          </div>

          <div className="rounded-xl border border-dashed p-6 text-center space-y-2 bg-background">
            <Upload className="h-6 w-6 text-emerald-500 mx-auto" />
            <div className="text-xs font-medium">Selecione o arquivo CSV preenchido</div>
            <Input
              type="file"
              accept=".csv,text/csv"
              onChange={handleCsvFileUpload}
              className="max-w-xs mx-auto text-xs"
            />
          </div>

          {parsedProducts.length > 0 && (
            <div className="rounded-lg border overflow-x-auto max-h-56">
              <table className="w-full text-xs">
                <thead className="bg-muted/40 border-b">
                  <tr>
                    <th className="p-2 text-left">Produto</th>
                    <th className="p-2 text-left">Cód. Barras</th>
                    <th className="p-2 text-right">Venda</th>
                    <th className="p-2 text-right">Custo</th>
                    <th className="p-2 text-right">Estoque</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {parsedProducts.map((item, idx) => (
                    <tr key={idx}>
                      <td className="p-2 font-medium">{item.name}</td>
                      <td className="p-2 text-muted-foreground">{item.barcode || "—"}</td>
                      <td className="p-2 text-right">{brl(item.price)}</td>
                      <td className="p-2 text-right">{brl(item.cost)}</td>
                      <td className="p-2 text-right">{item.stock}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {importIssues.length > 0 && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs space-y-1">
              <div className="font-semibold">Conferência da importação</div>
              {importIssues.slice(0, 20).map((issue, idx) => (
                <div key={idx}>
                  Linha {issue.line} · {issue.field}: {issue.message}
                  {issue.severity === "erro" ? " (bloqueia a importação)" : ""}
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setStep(3)}>
              Pular importação por enquanto
            </Button>

            <Button
              type="button"
              disabled={
                parsedProducts.length === 0 ||
                importingProducts ||
                importIssues.some((i) => i.severity === "erro")
              }
              onClick={handleConfirmImport}
              className="gap-2"
            >
              {importingProducts
                ? "Importando..."
                : `Importar ${plural(parsedProducts.length, "produto", "produtos")} e Continuar`}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="rounded-xl border bg-card p-6 text-center space-y-4">
          <CheckCircle2 className="h-10 w-10 text-emerald-500 mx-auto" />
          <h2 className="text-lg font-bold">Configuração Base Concluída!</h2>
          <p className="text-xs text-muted-foreground max-w-lg mx-auto">
            Revise abaixo o roteiro de implantação do seu plano, realize uma venda de teste no PDV e
            libere a operação comercial.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <Button
              onClick={() => {
                markMilestonesDone([13]);
                navigate({ to: "/caixa" });
              }}
              className="gap-2"
            >
              <Store className="h-4 w-4" />
              Liberar Operação & Abrir Caixa
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                markMilestonesDone([12]);
                navigate({ to: "/pdv" });
              }}
            >
              Realizar Venda de Teste (PDV)
            </Button>
          </div>
        </div>
      )}

      <div className="rounded-xl border bg-card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold">
            <ClipboardCheck className="h-4 w-4 text-emerald-500" />
            Roteiro Oficial de Implantação ({visibleSteps.length} Etapas)
          </div>
          <span className="text-[11px] text-muted-foreground">Clique para marcar/desmarcar</span>
        </div>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 text-xs">
          {visibleSteps.map((item) => {
            const done = completedMilestones.includes(item.stepNumber);
            return (
              <div
                key={item.stepNumber}
                className={`rounded-lg border p-3 flex flex-col justify-between gap-2 transition ${
                  done ? "border-emerald-500/40 bg-emerald-500/5" : "bg-background"
                }`}
              >
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={done}
                    onChange={() => toggleMilestone(item.stepNumber)}
                    className="mt-0.5 rounded border-input"
                  />
                  <div>
                    <div className="font-semibold">
                      {item.displayNumber}. {item.title}
                    </div>
                    <div className="text-[11px] text-muted-foreground">{item.description}</div>
                  </div>
                </label>

                {item.routeTo && (
                  <button
                    type="button"
                    onClick={() => item.routeTo && navigate({ to: item.routeTo })}
                    className="self-end inline-flex items-center gap-1 text-[11px] text-primary hover:underline"
                  >
                    Abrir módulo <ExternalLink className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
