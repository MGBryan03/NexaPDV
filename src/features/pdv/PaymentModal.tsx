import { useEffect, useMemo, useState } from "react";
import {
  Plus,
  Trash2,
  Users,
  CheckCircle2,
  Banknote,
  QrCode,
  CreditCard,
  Gift,
  Wallet,
} from "lucide-react";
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
import { brl } from "@/utils/format";
import { usePermissions } from "@/hooks/usePermissions";
import type { AdvancedPaymentMethod, PaymentSplitItem } from "@/repositories/payments.repository";
import { evaluatePayments, MAX_INSTALLMENTS } from "@/lib/payment-rules";

export interface AdvancedPaymentConfirmPayload {
  payments: PaymentSplitItem[];
  surcharge: number;
  deliveryFee: number;
  serviceFee: number;
  splitPeople: number;
  allowPartial: boolean;
  grandTotal: number;
  totalPaid: number;
  change: number;
  remaining: number;
}

const METHOD_CARDS: {
  id: AdvancedPaymentMethod;
  label: string;
  // Atalho vem do mapa configurável do PDV (remapear vale no modal).
  // Vale/crédito do cliente não têm atalho: não exibir tecla morta.
  shortcutAction?: "pay_dinheiro" | "pay_pix" | "pay_debito" | "pay_credito";
  icon: typeof Banknote;
}[] = [
  { id: "dinheiro", label: "Dinheiro", shortcutAction: "pay_dinheiro", icon: Banknote },
  { id: "pix", label: "Pix estático", shortcutAction: "pay_pix", icon: QrCode },
  { id: "debito", label: "Débito", shortcutAction: "pay_debito", icon: CreditCard },
  { id: "credito", label: "Crédito", shortcutAction: "pay_credito", icon: CreditCard },
  { id: "vale_presente", label: "Vale-Presente", icon: Gift },
  { id: "credito_cliente", label: "Crédito Cliente", icon: Wallet },
];

export function PaymentModal({
  shortcuts,
  open,
  onOpenChange,
  subtotal,
  discount,
  busy,
  customerName,
  onCustomerNameChange,
  focusCustomerOnOpen,
  customerAddress,
  onCustomerAddressChange,
  customerPhone,
  onCustomerPhoneChange,
  onConfirm,
}: {
  shortcuts?: Partial<Record<string, string>>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subtotal: number;
  discount: number;
  busy: boolean;
  customerName: string;
  onCustomerNameChange: (v: string) => void;
  focusCustomerOnOpen?: boolean;
  customerAddress: string;
  onCustomerAddressChange: (v: string) => void;
  customerPhone: string;
  onCustomerPhoneChange: (v: string) => void;
  onConfirm: (payload: AdvancedPaymentConfirmPayload) => void;
}) {
  const [surchargeStr, setSurchargeStr] = useState("");
  const [deliveryStr, setDeliveryStr] = useState("");
  const [serviceTip10, setServiceTip10] = useState(false);
  const [splitPeople, setSplitPeople] = useState(1);
  const [allowPartialRaw, setAllowPartial] = useState(false);

  const [selectedMethod, setSelectedMethod] = useState<AdvancedPaymentMethod>("dinheiro");
  const [amountInput, setAmountInput] = useState("");
  const [payments, setPayments] = useState<PaymentSplitItem[]>([]);
  const [installments, setInstallments] = useState(1);
  // Pix estático não tem confirmação automática: o operador confere o
  // recebimento no banco e confirma manualmente, registrado como tal.
  const [pixManuallyConfirmed, setPixManuallyConfirmed] = useState(false);

  const { featureAccess } = usePermissions();
  // Política única: vale-presente/crédito do cliente (fiado) são CRM
  // (Business+); pagamentos divididos/divisão da conta são Pro+.
  // Essencial finaliza com uma única forma de pagamento.
  const crmAccess = featureAccess("crm");
  const pdvAccess = featureAccess("pdv");
  const splitAccess = featureAccess("pagamentos_divididos");
  // Fiado/pagamento parcial (saldo vira conta a receber) é
  // CRM/financeiro (Business+): no Essencial/Pro a venda fecha à
  // vista/cartão/Pix manual, sem saldo pendente. Já identificar o
  // cliente no cupom (nome, contato e endereço opcionais) é básico
  // do PDV em todos os planos: o Naldo (Essencial) usa no balcão.
  // Taxa de entrega/serviço é operação do segmento
  // (Business+); acréscimo genérico continua em todos os planos.
  const fiadoAccess = crmAccess;
  const segmentAccess = featureAccess("operacoes");
  const allowPartial = fiadoAccess && allowPartialRaw;

  const availableMethods = useMemo(() => {
    return METHOD_CARDS.filter((card) => {
      if (card.id === "vale_presente") return crmAccess;
      if (card.id === "credito_cliente") return crmAccess;
      return true;
    });
  }, [crmAccess]);

  const surcharge = useMemo(
    () => Math.max(0, Number(surchargeStr.replace(",", ".")) || 0),
    [surchargeStr],
  );
  const deliveryFee = useMemo(
    () => (segmentAccess ? Math.max(0, Number(deliveryStr.replace(",", ".")) || 0) : 0),
    [deliveryStr, segmentAccess],
  );

  const baseAfterDiscount = Math.max(0, subtotal - discount);
  const serviceFee = useMemo(
    () => (segmentAccess && serviceTip10 ? Number((baseAfterDiscount * 0.1).toFixed(2)) : 0),
    [serviceTip10, baseAfterDiscount, segmentAccess],
  );

  const grandTotal = useMemo(
    () => Number((baseAfterDiscount + surcharge + deliveryFee + serviceFee).toFixed(2)),
    [baseAfterDiscount, surcharge, deliveryFee, serviceFee],
  );

  const totalPaid = useMemo(
    () => Number(payments.reduce((acc, p) => acc + p.amount, 0).toFixed(2)),
    [payments],
  );

  const remaining = useMemo(
    () => Math.max(0, Number((grandTotal - totalPaid).toFixed(2))),
    [grandTotal, totalPaid],
  );

  const perPerson = useMemo(
    () => (splitPeople > 1 ? Number((grandTotal / splitPeople).toFixed(2)) : grandTotal),
    [grandTotal, splitPeople],
  );

  useEffect(() => {
    if (!open) return;
    setSurchargeStr("");
    setDeliveryStr("");
    setServiceTip10(false);
    setSplitPeople(1);
    setAllowPartial(false);
    setSelectedMethod("dinheiro");
    setPayments([]);
    setInstallments(1);
    setPixManuallyConfirmed(false);
    setAmountInput(baseAfterDiscount.toFixed(2).replace(".", ","));
  }, [open, baseAfterDiscount]);

  useEffect(() => {
    if (!open) return;
    if (remaining > 0) {
      setAmountInput(remaining.toFixed(2).replace(".", ","));
    } else {
      setAmountInput("");
    }
  }, [remaining, open]);

  const shortcutOf = (card: (typeof METHOD_CARDS)[number]) =>
    card.shortcutAction ? shortcuts?.[card.shortcutAction] : undefined;

  // Atalhos das formas de pagamento dentro do modal (mapa do PDV).
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const card = availableMethods.find(
        (c) => c.shortcutAction && shortcuts?.[c.shortcutAction] === e.key,
      );
      if (card) {
        e.preventDefault();
        setSelectedMethod(card.id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, availableMethods, shortcuts]);

  // Downgrade com o modal aberto: forma fora do plano sai da seleção e
  // dos pagamentos já lançados; sem split, sobra no máximo 1 pagamento.
  useEffect(() => {
    if (!open) return;
    const allowed = new Set(availableMethods.map((c) => c.id));
    setPayments((prev) => {
      const kept = prev.filter((p) => allowed.has(p.method));
      return splitAccess ? kept : kept.slice(0, 1);
    });
    setSelectedMethod((prev) => (allowed.has(prev) ? prev : "dinheiro"));
  }, [open, availableMethods, splitAccess]);
  function handleAddPayment() {
    if (!splitAccess && payments.length >= 1) return;
    const val = Math.max(0, Number(amountInput.replace(",", ".")) || 0);
    if (val <= 0) return;
    const paymentInstallments = selectedMethod === "credito" ? installments : 1;

    setPayments((prev) => {
      const existing = prev.find(
        (p) => p.method === selectedMethod && (p.installments || 1) === paymentInstallments,
      );
      if (existing) {
        return prev.map((p) =>
          p === existing ? { ...p, amount: Number((p.amount + val).toFixed(2)) } : p,
        );
      }
      return [
        ...prev,
        {
          method: selectedMethod,
          amount: Number(val.toFixed(2)),
          installments: paymentInstallments,
          status: "manual_registered" as const,
        },
      ];
    });
  }

  function handleRemovePayment(idx: number) {
    setPayments((prev) => prev.filter((_, i) => i !== idx));
  }

  function handleConfirm() {
    let finalPayments = [...payments];

    // Se ainda não adicionou na lista mas há valor no campo, usa o valor digitado na forma selecionada
    if (finalPayments.length === 0) {
      const val = Math.max(0, Number(amountInput.replace(",", ".")) || 0);
      if (val > 0) {
        finalPayments = [
          {
            method: selectedMethod,
            amount: Number(val.toFixed(2)),
            installments: selectedMethod === "credito" ? installments : 1,
            status: "manual_registered" as const,
          },
        ];
      }
    }

    const paidSum = Number(finalPayments.reduce((acc, p) => acc + p.amount, 0).toFixed(2));
    const rem = Math.max(0, Number((grandTotal - paidSum).toFixed(2)));
    const cashSum = finalPayments
      .filter((p) => p.method === "dinheiro")
      .reduce((acc, p) => acc + p.amount, 0);
    const calcChange =
      paidSum > grandTotal && cashSum > 0
        ? Number(Math.min(cashSum, paidSum - grandTotal).toFixed(2))
        : 0;

    const evaluation = evaluatePayments({
      total: grandTotal,
      payments: finalPayments,
      allowPartial,
    });
    if (!evaluation.valid) return;
    if (finalPayments.some((p) => p.method === "pix") && !pixManuallyConfirmed) return;

    onConfirm({
      payments: finalPayments,
      surcharge,
      deliveryFee,
      serviceFee,
      splitPeople: splitAccess ? splitPeople : 1,
      allowPartial,
      grandTotal,
      totalPaid: paidSum,
      change: calcChange,
      remaining: rem,
    });
  }

  const typedAmount = Math.max(0, Number(amountInput.replace(",", ".")) || 0);
  const effectivePaid = payments.length > 0 ? totalPaid : typedAmount;
  const effectiveRemaining = Math.max(0, Number((grandTotal - effectivePaid).toFixed(2)));
  const effectiveCash =
    payments.length > 0
      ? payments.filter((p) => p.method === "dinheiro").reduce((acc, p) => acc + p.amount, 0)
      : selectedMethod === "dinheiro"
        ? typedAmount
        : 0;
  const effectiveChange =
    effectivePaid > grandTotal && effectiveCash > 0
      ? Number(Math.min(effectiveCash, effectivePaid - grandTotal).toFixed(2))
      : 0;

  const pixInvolved =
    payments.some((p) => p.method === "pix") ||
    (payments.length === 0 && selectedMethod === "pix" && typedAmount > 0);
  const effectiveEvaluation = evaluatePayments({
    total: grandTotal,
    payments:
      payments.length > 0
        ? payments
        : typedAmount > 0
          ? [
              {
                method: selectedMethod,
                amount: typedAmount,
                installments: selectedMethod === "credito" ? installments : 1,
              },
            ]
          : [],
    allowPartial,
  });
  const canFinish =
    !busy &&
    grandTotal >= 0 &&
    effectiveEvaluation.valid &&
    (!pixInvolved || pixManuallyConfirmed) &&
    (allowPartial ? effectivePaid > 0 || grandTotal === 0 : effectivePaid + 0.009 >= grandTotal);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-xl font-bold uppercase tracking-wide">
            Fechamento & Pagamentos
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* Painel superior de Total / Saldo Restante / Troco */}
          <div className="grid grid-cols-2 gap-3 rounded-xl border bg-muted/30 p-3.5">
            <div>
              <div className="text-[11px] font-semibold uppercase text-muted-foreground">
                Total da Venda
              </div>
              <div className="font-display text-3xl font-bold text-primary">{brl(grandTotal)}</div>
            </div>
            <div className="text-right">
              <div className="text-[11px] font-semibold uppercase text-muted-foreground">
                {effectiveChange > 0 ? "Troco" : "Saldo Restante"}
              </div>
              <div
                className={`font-display text-3xl font-bold ${
                  effectiveChange > 0
                    ? "text-emerald-400"
                    : effectiveRemaining > 0
                      ? "text-destructive"
                      : "text-emerald-400"
                }`}
              >
                {effectiveChange > 0 ? brl(effectiveChange) : brl(effectiveRemaining)}
              </div>
            </div>
          </div>

          {/* Acréscimo, Entrega e Taxa de Serviço */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Acréscimo (R$)</Label>
              <Input
                inputMode="decimal"
                value={surchargeStr}
                onChange={(e) => setSurchargeStr(e.target.value)}
                placeholder="0,00"
                className="h-9 text-right font-mono"
              />
            </div>

            {segmentAccess && (
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Taxa Entrega (R$)</Label>
                <Input
                  inputMode="decimal"
                  value={deliveryStr}
                  onChange={(e) => setDeliveryStr(e.target.value)}
                  placeholder="0,00"
                  className="h-9 text-right font-mono"
                />
              </div>
            )}

            {segmentAccess && (
              <div className="col-span-2 sm:col-span-1 space-y-1">
                <Label className="text-xs text-muted-foreground">Taxa Serviço</Label>
                <div className="grid grid-cols-2 gap-1">
                  <Button
                    type="button"
                    size="sm"
                    variant={!serviceTip10 ? "default" : "outline"}
                    onClick={() => setServiceTip10(false)}
                    className="h-9 text-xs font-semibold"
                  >
                    Isento
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={serviceTip10 ? "default" : "outline"}
                    onClick={() => setServiceTip10(true)}
                    className="h-9 text-xs font-semibold"
                  >
                    10%
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* Dividir conta (PDV) */}
          {splitAccess && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/20 px-3 py-2">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Users className="h-4 w-4 text-primary" />
                <span>Dividir conta por:</span>
                <div className="flex gap-1">
                  {[1, 2, 3, 4].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setSplitPeople(n)}
                      className={`h-7 w-7 rounded text-xs font-bold transition ${
                        splitPeople === n
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {n}x
                    </button>
                  ))}
                </div>
              </div>
              {splitPeople > 1 && (
                <span className="text-xs font-bold text-primary">
                  {splitPeople}x de {brl(perPerson)} / pessoa
                </span>
              )}
            </div>
          )}

          {/* Cards visuais das 6 formas de pagamento (estilo clássico com ícones e atalhos F1–F6) */}
          <div className="space-y-2">
            <Label className="text-xs uppercase text-muted-foreground">
              Adicionar Forma de Pagamento
            </Label>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {availableMethods.map((card) => {
                const Icon = card.icon;
                const active = selectedMethod === card.id;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => setSelectedMethod(card.id)}
                    className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border py-3.5 px-2 transition cursor-pointer ${
                      active
                        ? "border-primary bg-primary text-primary-foreground shadow-md"
                        : "border-border bg-muted/40 text-foreground hover:border-primary/60 hover:bg-muted/70"
                    }`}
                  >
                    <Icon
                      className={`h-5 w-5 ${active ? "text-primary-foreground" : "text-muted-foreground"}`}
                    />
                    <span className="text-sm font-bold leading-tight">{card.label}</span>
                    <span
                      className={`text-[11px] font-mono ${
                        active ? "text-primary-foreground/80" : "text-muted-foreground"
                      }`}
                    >
                      {shortcutOf(card) ?? ""}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Campo de valor + botão Adicionar */}
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Valor desta forma (R$)</Label>
            <div className="flex gap-2">
              <Input
                inputMode="decimal"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddPayment();
                  }
                }}
                placeholder="0,00"
                className="h-11 text-lg font-mono font-bold"
              />
              {pdvAccess && (splitAccess || payments.length === 0) && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handleAddPayment}
                  className="h-11 px-4"
                >
                  <Plus className="h-4 w-4 mr-1" /> Adicionar
                </Button>
              )}
            </div>
          </div>

          {selectedMethod === "credito" && (
            <div className="flex items-center justify-between gap-2 rounded-lg border bg-muted/20 px-3 py-2">
              <Label className="text-xs text-muted-foreground">Parcelas no cartão de crédito</Label>
              <select
                value={installments}
                onChange={(e) => setInstallments(Number(e.target.value))}
                className="h-9 rounded-md border bg-background px-2 text-sm font-semibold"
                aria-label="Número de parcelas"
              >
                {Array.from({ length: MAX_INSTALLMENTS }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n}x
                  </option>
                ))}
              </select>
            </div>
          )}

          {pixInvolved && (
            <label className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={pixManuallyConfirmed}
                onChange={(e) => setPixManuallyConfirmed(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-primary"
              />
              <span className="text-xs">
                <strong>Pix estático — confirmação manual.</strong> Não há confirmação automática do
                banco: confira o recebimento no aplicativo bancário e confirme aqui. O pagamento
                será registrado como confirmado manualmente pelo operador, nunca como confirmado
                pelo provedor.
              </span>
            </label>
          )}

          {!effectiveEvaluation.valid && effectivePaid > 0 && (
            <p className="text-xs text-destructive">{effectiveEvaluation.errors[0]}</p>
          )}

          {/* Lista de pagamentos já adicionados (pagamento misto) */}
          {payments.length > 0 && (
            <div className="space-y-1.5 rounded-xl border bg-muted/20 p-2.5">
              <div className="text-[11px] font-semibold uppercase text-muted-foreground">
                Pagamentos Lançados ({payments.length})
              </div>
              {payments.map((p, idx) => {
                const meta = METHOD_CARDS.find((c) => c.id === p.method);
                const Icon = meta?.icon || Banknote;
                return (
                  <div
                    key={`${p.method}-${idx}`}
                    className="flex items-center justify-between rounded-lg bg-background/80 px-3 py-2 text-sm"
                  >
                    <div className="flex items-center gap-2 font-medium">
                      <Icon className="h-4 w-4 text-primary" />
                      <span>
                        {meta?.label || p.method}
                        {p.method === "credito" && (p.installments || 1) > 1
                          ? ` ${p.installments}x`
                          : ""}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-primary">{brl(p.amount)}</span>
                      <button
                        type="button"
                        onClick={() => handleRemovePayment(idx)}
                        className="text-destructive hover:opacity-80"
                        title="Remover forma de pagamento"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Cliente no fechamento, abaixo dos métodos de pagamento:
              nome, contato e endereço são opcionais em todos os planos
              (identificação básica do cupom, não é CRM). Vazio não
              imprime; preenchido sai alinhado no comprovante. */}
          <div className="space-y-1.5">
            <Label className="text-xs uppercase text-muted-foreground">Cliente (opcional)</Label>
            <div className="grid gap-2 sm:grid-cols-3">
              <Input
                autoFocus={focusCustomerOnOpen}
                value={customerName}
                onChange={(e) => onCustomerNameChange(e.target.value)}
                placeholder="Nome do cliente"
                aria-label="Nome do cliente (opcional)"
                className="h-9 text-xs"
              />
              <Input
                value={customerPhone}
                onChange={(e) => onCustomerPhoneChange(e.target.value)}
                placeholder="Contato / WhatsApp"
                aria-label="Contato do cliente (opcional)"
                inputMode="tel"
                className="h-9 text-xs"
              />
              <Input
                value={customerAddress}
                onChange={(e) => onCustomerAddressChange(e.target.value)}
                placeholder="Endereço"
                aria-label="Endereço do cliente (opcional)"
                className="h-9 text-xs"
              />
            </div>
          </div>

          {/* Pagamento parcial/fiado: CRM/financeiro (Business+). */}
          {fiadoAccess && (
            <label className="flex items-center justify-between gap-3 rounded-xl border bg-muted/20 p-3 cursor-pointer">
              <div>
                <div className="text-xs font-semibold">
                  Permitir pagamento parcial (saldo pendente)
                </div>
                <div className="text-[11px] text-muted-foreground">
                  Permite concluir a venda registrando o saldo restante como conta a receber do
                  cliente, com vencimento.
                </div>
              </div>
              <input
                type="checkbox"
                checked={allowPartialRaw}
                onChange={(e) => setAllowPartial(e.target.checked)}
                className="h-4 w-4 accent-primary"
              />
            </label>
          )}
        </div>

        <DialogFooter className="gap-2 pt-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar (Esc)
          </Button>
          <Button type="button" disabled={!canFinish} onClick={handleConfirm} className="font-bold">
            <CheckCircle2 className="h-4 w-4 mr-1.5" />
            {busy ? "Confirmando..." : "Confirmar Venda"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
