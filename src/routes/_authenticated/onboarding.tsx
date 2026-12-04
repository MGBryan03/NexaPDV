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
} from "lucide-react";
import { toast } from "sonner";
import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/_authenticated/onboarding")({
  component: OnboardingWizardPage,
});

interface CsvProductRow {
  name: string;
  barcode: string;
  price: number;
  cost_price: number;
  stock: number;
}

function OnboardingWizardPage() {
  const navigate = useNavigate();
  const [companyId, setCompanyId] = useState<string>("");
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [savingStore, setSavingStore] = useState(false);

  // Etapa 1: Dados da Loja
  const [storeName, setStoreName] = useState("");
  const [phone, setPhone] = useState("");
  const [pixKey, setPixKey] = useState("");
  const [address, setAddress] = useState("");
  const [printerWidth, setPrinterWidth] = useState<"58mm" | "80mm">("80mm");

  // Etapa 2: Importação CSV
  const [parsedProducts, setParsedProducts] = useState<CsvProductRow[]>([]);
  const [importingProducts, setImportingProducts] = useState(false);

  const qc = useQueryClient();

  useEffect(() => {
    async function loadCompany() {
      const compId = await getCurrentCompanyId();
      if (compId) {
        setCompanyId(compId);
        const [{ data: comp }, receiptCfg] = await Promise.all([
          supabase.from("companies").select("*").eq("id", compId).single(),
          fetchReceiptSettings(),
        ]);

        setStoreName(
          receiptCfg.store_name && receiptCfg.store_name !== "SUA EMPRESA"
            ? receiptCfg.store_name
            : comp?.name || ""
        );
        setPhone(receiptCfg.phone || (comp as any)?.phone || "");
        setPixKey(receiptCfg.pix_key || (comp as any)?.pix_key || "");
        setAddress(receiptCfg.address || (comp as any)?.address || "");
        if (receiptCfg.paper_width === "58mm" || receiptCfg.paper_width === "80mm") {
          setPrinterWidth(receiptCfg.paper_width);
        }
      }
    }
    loadCompany();
  }, []);

  async function handleSaveStoreConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!companyId || !storeName.trim()) {
      toast.error("Informe o nome do estabelecimento.");
      return;
    }
    setSavingStore(true);
    try {
      const { error } = await supabase
        .from("companies")
        .update({
          name: storeName.trim(),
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
        paper_width: printerWidth,
      });

      qc.invalidateQueries({ queryKey: ["receipt-settings"] });
      toast.success("Configurações do estabelecimento e da impressora salvas!");
      setStep(2);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar dados da loja.");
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
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);

      if (lines.length < 2) {
        toast.error("O arquivo CSV precisa ter cabeçalho e pelo menos 1 produto.");
        return;
      }

      const separator = lines[0].includes(";") ? ";" : ",";
      const rows: CsvProductRow[] = [];

      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(separator).map((c) => c.trim());
        const name = cols[0];
        if (!name) continue;
        rows.push({
          name,
          barcode: cols[1] || "",
          price: Number(String(cols[2] || "0").replace(",", ".")) || 0,
          cost_price: Number(String(cols[3] || "0").replace(",", ".")) || 0,
          stock: Number(String(cols[4] || "0").replace(",", ".")) || 0,
        });
      }

      setParsedProducts(rows);
      toast.success(`${rows.length} produto(s) lido(s) da planilha!`);
    };
    reader.readAsText(file, "UTF-8");
  }

  async function handleConfirmImport() {
    if (!companyId || parsedProducts.length === 0) return;
    setImportingProducts(true);
    try {
      const payload = parsedProducts.map((p) => ({
        company_id: companyId,
        name: p.name,
        barcode: p.barcode || null,
        price: p.price,
        cost_price: p.cost_price,
        stock: p.stock,
        active: true,
      }));

      const { error } = await supabase.from("products").insert(payload);
      if (error) throw error;

      toast.success(`${payload.length} produtos importados com sucesso para o seu estoque!`);
      setStep(3);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao importar produtos.");
    } finally {
      setImportingProducts(false);
    }
  }
  return (
    <div className="max-w-4xl mx-auto p-4 md:p-6 space-y-6">
      {/* Cabeçalho do Onboarding */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Rocket className="h-6 w-6 text-emerald-500" />
            Assistente de Implantação — NexaPDV
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            Configure sua loja, importe seus produtos iniciais e comece a vender em poucos minutos.
          </p>
        </div>
        <Badge variant="outline">Passo {step} de 3</Badge>
      </div>

      {/* Barra de Progresso Visual */}
      <div className="grid grid-cols-3 gap-2 text-xs">
        <button
          type="button"
          onClick={() => setStep(1)}
          className={`rounded-xl border p-3 text-left flex items-center gap-2 transition ${
            step === 1 ? "border-emerald-500 bg-emerald-500/10 font-semibold" : "bg-card"
          }`}
        >
          <Building2 className="h-4 w-4 text-emerald-500 shrink-0" />
          <span>1. Dados da Loja</span>
        </button>

        <button
          type="button"
          onClick={() => setStep(2)}
          className={`rounded-xl border p-3 text-left flex items-center gap-2 transition ${
            step === 2 ? "border-emerald-500 bg-emerald-500/10 font-semibold" : "bg-card"
          }`}
        >
          <FileSpreadsheet className="h-4 w-4 text-emerald-500 shrink-0" />
          <span>2. Importar Produtos</span>
        </button>

        <button
          type="button"
          onClick={() => setStep(3)}
          className={`rounded-xl border p-3 text-left flex items-center gap-2 transition ${
            step === 3 ? "border-emerald-500 bg-emerald-500/10 font-semibold" : "bg-card"
          }`}
        >
          <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
          <span>3. Pronto para Vender</span>
        </button>
      </div>

      {/* PASSO 1: Configuração do Estabelecimento */}
      {step === 1 && (
        <form onSubmit={handleSaveStoreConfig} className="rounded-xl border bg-card p-6 space-y-4">
          <h2 className="text-base font-bold">1. Assistente de Configuração do Estabelecimento</h2>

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
              <Label>Telefone / WhatsApp (sai no comprovante)</Label>
              <Input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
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
          </div>

          <div className="space-y-1.5">
            <Label>Endereço Completo</Label>
            <Input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Rua, Número, Bairro - Cidade/UF"
            />
          </div>

          <div className="flex justify-end pt-2">
            <Button type="submit" disabled={savingStore} className="gap-2">
              {savingStore ? "Salvando..." : "Salvar e Avançar"}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </form>
      )}

      {/* PASSO 2: Importação Inicial de Produtos via CSV */}
      {step === 2 && (
        <div className="rounded-xl border bg-card p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold">2. Importação Inicial de Produtos (.CSV)</h2>
              <p className="text-xs text-muted-foreground">
                Suba sua planilha de produtos de uma só vez ou pule se preferir cadastrar manualmente depois.
              </p>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={handleDownloadTemplateCsv} className="gap-2">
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
                      <td className="p-2 text-right">R$ {item.price.toFixed(2)}</td>
                      <td className="p-2 text-right">R$ {item.cost_price.toFixed(2)}</td>
                      <td className="p-2 text-right">{item.stock}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setStep(3)}>
              Pular esta etapa por enquanto
            </Button>

            <Button
              type="button"
              disabled={parsedProducts.length === 0 || importingProducts}
              onClick={handleConfirmImport}
              className="gap-2"
            >
              {importingProducts
                ? "Importando..."
                : `Importar ${parsedProducts.length} Produto(s) e Continuar`}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* PASSO 3: Conclusão e Acesso ao PDV */}
      {step === 3 && (
        <div className="rounded-xl border bg-card p-8 text-center space-y-4">
          <CheckCircle2 className="h-12 w-12 text-emerald-500 mx-auto" />
          <h2 className="text-xl font-bold">Implantação Concluída com Sucesso!</h2>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            Sua loja já está configurada. O próximo passo é abrir o turno do caixa e realizar sua primeira venda no PDV.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Button onClick={() => navigate({ to: "/caixa" })} className="gap-2">
              <Store className="h-4 w-4" />
              Ir para Abertura de Caixa
            </Button>
            <Button variant="outline" onClick={() => navigate({ to: "/pdv" })}>
              Abrir Frente de Caixa (PDV)
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}