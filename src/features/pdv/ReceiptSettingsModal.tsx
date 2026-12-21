import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Printer, Save, Eye, CheckCircle2, Sparkles } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  DEFAULT_RECEIPT_SETTINGS,
  fetchReceiptSettings,
  saveReceiptSettings,
  type ReceiptSettings,
} from "@/repositories/receipt.repository";
import {
  executeReceiptPrint,
  isElectronPrintAvailable,
  listSystemPrinters,
} from "@/services/receipt.service";
import {
  getPos58Profile,
  resolvePaperWidthWithSource,
  savePos58Profile,
  saveStationPaperWidth,
  type Pos58Profile,
} from "@/lib/receipt-paper";
import { errMsg, maskCnpjInput, maskPhoneInput } from "@/utils/format";
import { usePermissions } from "@/hooks/usePermissions";

export function ReceiptSettingsModal({
  open,
  onOpenChange,
  onOpenSamplePreview,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenSamplePreview?: (settings: ReceiptSettings) => void;
}) {
  const qc = useQueryClient();
  const { featureAccess, canConfigureCompany, licenseCanWrite } = usePermissions();
  // Configurar empresa/comprovante (incl. chave Pix) é de quem configura
  // a empresa (proprietário/gerente); caixa só imprime. Licença suspensa
  // também bloqueia a escrita.
  const canEdit = canConfigureCompany && licenseCanWrite;
  // Personalização de comprovantes (largura da bobina, rodapé,
  // código de barras) é Pro+ — ou concessão individual documentada
  // da empresa (concessão individual no Essencial). Identidade básica
  // (nome/contato/endereço/Pix), numeração e impressão automática
  // são do comprovante básico de todos os planos. Impressora do
  // sistema/impressão silenciosa são do desktop (Enterprise).
  const receiptCustomization = featureAccess("personalizacao_comprovantes");
  const desktopAccess = featureAccess("nexa_desktop");
  const { data: savedSettings } = useQuery({
    queryKey: ["receipt-settings"],
    queryFn: fetchReceiptSettings,
    enabled: open,
  });

  const [form, setForm] = useState<Omit<ReceiptSettings, "company_id">>(DEFAULT_RECEIPT_SETTINGS);
  const [pos58Profile, setPos58Profile] = useState<Pos58Profile>("standard");
  const [testingPrint, setTestingPrint] = useState(false);
  const [printers, setPrinters] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const hasDesktopBridge = desktopAccess && isElectronPrintAvailable();

  useEffect(() => {
    if (!open) return;
    if (savedSettings) {
      const { company_id: _omit, ...rest } = savedSettings;
      setForm({ ...DEFAULT_RECEIPT_SETTINGS, ...rest });
      setPos58Profile(getPos58Profile(savedSettings));
    }
    listSystemPrinters().then(setPrinters);
  }, [open, savedSettings]);

  function updateField<K extends keyof Omit<ReceiptSettings, "company_id">>(
    key: K,
    value: Omit<ReceiptSettings, "company_id">[K],
  ) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSave() {
    if (!canEdit) {
      toast.error("Seu cargo não pode alterar os dados do comprovante.");
      return;
    }
    setSaving(true);
    try {
      const { paper_width, footer_message, show_barcode, logo_url, ...basic } = form;
      const stationSettings = {
        company_id: savedSettings?.company_id || "",
        paper_width,
        printer_name: form.printer_name,
      };
      saveStationPaperWidth(stationSettings, paper_width);
      savePos58Profile(stationSettings, pos58Profile);
      await saveReceiptSettings({
        ...basic,
        ...(receiptCustomization
          ? {
              paper_width,
              footer_message: footer_message.trim() || "Obrigado e volte sempre!",
              show_barcode,
              logo_url,
            }
          : {}),
        store_name: form.store_name.trim() || "SUA EMPRESA",
        next_receipt_number: Math.max(1, Math.floor(Number(form.next_receipt_number) || 1)),
      });
      await qc.invalidateQueries({ queryKey: ["receipt-settings"] });
      toast.success("Configurações do estabelecimento e da impressora salvas!");
      onOpenChange(false);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSaving(false);
    }
  }
  const effectivePaper = resolvePaperWidthWithSource({
    company_id: savedSettings?.company_id || "",
    paper_width: form.paper_width,
    printer_name: form.printer_name,
  });
  const paperSourceLabel =
    effectivePaper.source === "printer-name"
      ? "nome da impressora POS-58"
      : effectivePaper.source === "station"
        ? "esta estação (empresa + impressora)"
        : effectivePaper.source === "company"
          ? "banco da empresa"
          : "padrão 58mm";

  async function handlePhysicalTest() {
    setTestingPrint(true);
    try {
      const stationSettings = {
        company_id: savedSettings?.company_id || "",
        paper_width: form.paper_width,
        printer_name: form.printer_name,
      };
      saveStationPaperWidth(stationSettings, form.paper_width);
      savePos58Profile(stationSettings, pos58Profile);
      const res = await executeReceiptPrint(
        {
          receiptNumber: 1,
          createdAt: new Date().toISOString(),
          items: [
            { name: "TESTE DE CALIBRAÇÃO POS-58", qty: 1, price: 27 },
            { name: "PRODUTO COM NOME LONGO PARA CONFERIR A MARGEM", qty: 2, price: 12.5 },
          ],
          subtotal: 52,
          total: 52,
          method: "debito",
          amountPaid: 52,
          change: 0,
          isSecondCopy: true,
          copyNumber: 2,
        },
        { company_id: savedSettings?.company_id || "", ...form },
      );
      if (!res.ok) throw new Error(res.error || "Falha no teste físico.");
      toast.success(`Teste físico enviado em ${effectivePaper.width}. Confira as duas margens.`);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setTestingPrint(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between gap-2 pr-6">
            <DialogTitle className="uppercase flex items-center gap-2">
              <Printer className="h-5 w-5 text-primary" />
              Dados do Cupom & Impressora
            </DialogTitle>
            <Badge variant="outline" className="text-[11px]">
              Por Estabelecimento
            </Badge>
          </div>
        </DialogHeader>

        {!canEdit && (
          <p
            role="alert"
            className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
          >
            Somente proprietário ou gerente altera os dados do comprovante (incluindo a chave Pix).
            Você pode consultar e imprimir.
          </p>
        )}
        <fieldset disabled={!canEdit} className="space-y-4">
          {/* Dados do Estabelecimento exibidos no cabeçalho do cupom */}
          <div className="space-y-3 rounded-xl border bg-muted/20 p-3.5">
            <div className="text-xs font-bold uppercase text-muted-foreground">
              Cabeçalho do Estabelecimento
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs">Nome do Estabelecimento *</Label>
                <Input
                  value={form.store_name}
                  onChange={(e) => updateField("store_name", e.target.value)}
                  placeholder="Ex: MERCADO CENTRAL"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Telefone de Contato</Label>
                <Input
                  value={form.phone || ""}
                  onChange={(e) => updateField("phone", maskPhoneInput(e.target.value))}
                  inputMode="tel"
                  placeholder="Ex: (11) 3333-4444"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Chave PIX do Estabelecimento</Label>
                <Input
                  value={form.pix_key || ""}
                  onChange={(e) => updateField("pix_key", e.target.value)}
                  placeholder="Ex: (11) 99999-9999 ou CNPJ/e-mail"
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs">Nome da Rua e Número</Label>
                <Input
                  value={form.address || ""}
                  onChange={(e) => updateField("address", e.target.value)}
                  placeholder="Ex: RUA DAS FLORES, 100"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Cidade do Estabelecimento</Label>
                <Input
                  value={form.city || ""}
                  onChange={(e) => updateField("city", e.target.value)}
                  placeholder="Ex: CENTRO / SÃO PAULO"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">CNPJ (opcional)</Label>
                <Input
                  value={form.cnpj || ""}
                  onChange={(e) => updateField("cnpj", maskCnpjInput(e.target.value))}
                  inputMode="numeric"
                  placeholder="00.000.000/0001-00"
                />
              </div>
            </div>
          </div>

          {/* Largura da bobina: disponivel em todos os planos (salvo localmente na estacao quando Essencial). */}
          <div className="space-y-2.5 rounded-xl border bg-muted/20 p-3.5">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold uppercase text-muted-foreground">
                Modelo / Largura da Bobina Térmica
              </div>
              <Badge className="bg-primary/20 text-primary border-primary/30 text-[10px]">
                Padrão POS-58mm
              </Badge>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => updateField("paper_width", "58mm")}
                className={`flex flex-col items-start rounded-xl border p-3 text-left transition cursor-pointer ${
                  form.paper_width === "58mm"
                    ? "border-primary bg-primary/15 text-foreground"
                    : "border-border bg-background/50 text-muted-foreground hover:border-primary/50"
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold text-sm text-foreground">
                  <span>58 mm (POS-58)</span>
                  {form.paper_width === "58mm" && <CheckCircle2 className="h-4 w-4 text-primary" />}
                </div>
                <span className="text-[11px] text-muted-foreground mt-0.5">
                  Mini impressoras térmicas USB/Bluetooth (48mm útil)
                </span>
              </button>

              <button
                type="button"
                onClick={() => updateField("paper_width", "80mm")}
                className={`flex flex-col items-start rounded-xl border p-3 text-left transition cursor-pointer ${
                  form.paper_width === "80mm"
                    ? "border-primary bg-primary/15 text-foreground"
                    : "border-border bg-background/50 text-muted-foreground hover:border-primary/50"
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold text-sm text-foreground">
                  <span>80 mm (Bobina larga)</span>
                  {form.paper_width === "80mm" && <CheckCircle2 className="h-4 w-4 text-primary" />}
                </div>
                <span className="text-[11px] text-muted-foreground mt-0.5">
                  Somente para impressoras térmicas largas de 80mm
                </span>
              </button>
            </div>

            {form.paper_width === "58mm" && (
              <div className="pt-1 space-y-1">
                <Label className="text-[11px] text-muted-foreground">
                  Calibração de Margem / Zoom da POS-58 (nesta estação)
                </Label>
                <select
                  value={pos58Profile}
                  onChange={(e) => {
                    const val = e.target.value as Pos58Profile;
                    setPos58Profile(val);
                    savePos58Profile(
                      {
                        company_id: savedSettings?.company_id || "",
                        paper_width: form.paper_width,
                        printer_name: form.printer_name,
                      },
                      val,
                    );
                  }}
                  className="h-8 w-full rounded-md border bg-background px-2.5 text-xs"
                >
                  <option value="standard">Padrão POS-58 (38mm + margem 7mm)</option>
                  <option value="compact">
                    Compacto Anti-Corte Direita (32mm — para drivers com zoom)
                  </option>
                  <option value="left0">Alinhado à Esquerda (42mm — sem margem esquerda)</option>
                </select>
              </div>
            )}
            <div className="rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-[11px] leading-relaxed">
              <strong>Diagnóstico:</strong> impressão efetiva em{" "}
              <strong>{effectivePaper.width}</strong> ({paperSourceLabel}). Configurações locais
              antigas sem empresa/impressora são ignoradas. No Windows, use papel{" "}
              {effectivePaper.width}, escala 100% e margens nenhuma.
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={testingPrint}
              onClick={handlePhysicalTest}
            >
              <Printer className="h-4 w-4 mr-1.5" />
              {testingPrint ? "Enviando teste..." : "Imprimir teste físico de calibração"}
            </Button>
          </div>
          {/* Rodapé (personalização), numeração e impressão automática */}
          <div className="space-y-3 rounded-xl border bg-muted/20 p-3.5">
            <div className="grid gap-3 sm:grid-cols-2">
              {receiptCustomization && (
                <div className="space-y-1">
                  <Label className="text-xs">Mensagem de Rodapé</Label>
                  <Input
                    value={form.footer_message}
                    onChange={(e) => updateField("footer_message", e.target.value)}
                    placeholder="Obrigado e volte sempre!"
                  />
                </div>
              )}

              <div className="space-y-1">
                <Label className="text-xs">Próximo Nº de Cupom</Label>
                <Input
                  type="number"
                  min={1}
                  value={form.next_receipt_number}
                  onChange={(e) =>
                    updateField("next_receipt_number", Math.max(1, Number(e.target.value) || 1))
                  }
                />
              </div>
            </div>

            {hasDesktopBridge && (
              <div className="space-y-1">
                <Label className="text-xs">Impressora Térmica do Sistema (Desktop)</Label>
                {printers.length > 0 ? (
                  <select
                    value={form.printer_name || ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      updateField("printer_name", val);
                      if (/(pos[-_ ]?58|58mm|mtp[-_ ]?(ii|2)|mini)/i.test(val)) {
                        updateField("paper_width", "58mm");
                      }
                    }}
                    className="h-9 w-full rounded-md border bg-background px-3 text-sm"
                  >
                    <option value="">Impressora Padrão do Windows</option>
                    {printers.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Input
                    value={form.printer_name || ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      updateField("printer_name", val);
                      if (/(pos[-_ ]?58|58mm|mtp[-_ ]?(ii|2)|mini)/i.test(val)) {
                        updateField("paper_width", "58mm");
                      }
                    }}
                    placeholder="Ex: POS-58"
                  />
                )}
              </div>
            )}

            <div className="flex flex-wrap gap-4 pt-1 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.auto_print_on_sale}
                  onChange={(e) => updateField("auto_print_on_sale", e.target.checked)}
                  className="accent-primary"
                />
                <span>Imprimir automaticamente ao finalizar venda</span>
              </label>

              {receiptCustomization && (
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.show_barcode}
                    onChange={(e) => updateField("show_barcode", e.target.checked)}
                    className="accent-primary"
                  />
                  <span>Exibir código de barras no rodapé</span>
                </label>
              )}

              {hasDesktopBridge && (
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.silent_print}
                    onChange={(e) => updateField("silent_print", e.target.checked)}
                    className="accent-primary"
                  />
                  <span className="inline-flex items-center gap-1">
                    <Sparkles className="h-3 w-3 text-primary" /> Impressão direta silenciosa
                  </span>
                </label>
              )}
            </div>
          </div>
        </fieldset>

        <DialogFooter className="flex-wrap gap-2 sm:justify-between pt-2">
          {onOpenSamplePreview && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                onOpenChange(false);
                onOpenSamplePreview({
                  company_id: savedSettings?.company_id || "",
                  ...form,
                });
              }}
            >
              <Eye className="h-4 w-4 mr-1.5" />
              Testar Visual do Cupom
            </Button>
          )}

          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="button" disabled={saving || !canEdit} onClick={handleSave}>
              <Save className="h-4 w-4 mr-1.5" />
              {saving ? "Salvando..." : "Salvar Configurações"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
