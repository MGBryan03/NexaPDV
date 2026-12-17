import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addCustomerLedgerEntry,
  fetchCustomerHistoryAndLedger,
  type CustomerRecord,
  type LedgerKind,
} from "@/services/crm.service";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { brl, dateTime, errMsg, PAYMENT_LABEL } from "@/utils/format";
import { toast } from "sonner";
import { usePermissions } from "@/hooks/usePermissions";

const KIND_LABELS: Record<LedgerKind, { label: string; color: string }> = {
  fiado_debit: { label: "Venda Fiado (+ Dívida)", color: "text-rose-500" },
  fiado_payment: { label: "Recebimento Fiado (- Dívida)", color: "text-emerald-500" },
  points_earn: { label: "Crédito de Pontos", color: "text-blue-500" },
  points_redeem: { label: "Resgate de Pontos", color: "text-amber-500" },
  cashback_earn: { label: "Crédito Cashback", color: "text-emerald-500" },
  cashback_redeem: { label: "Uso de Cashback", color: "text-amber-500" },
};

export function CustomerLedgerModal({
  customer,
  onClose,
}: {
  customer: CustomerRecord | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  // Débito de fiado, cashback e pontos são sensíveis (custos/config);
  // caixa só registra recebimento/baixa de fiado e consulta o extrato.
  const { canViewCosts, canConfigureCompany, canSell, licenseCanWrite } = usePermissions();
  const canManageSensitive = canViewCosts || canConfigureCompany;
  const [kind, setKind] = useState<LedgerKind>("fiado_payment");
  const [valueInput, setValueInput] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["customer-ledger", customer?.id],
    queryFn: () => fetchCustomerHistoryAndLedger(customer!),
    enabled: Boolean(customer),
  });

  if (!customer) return null;

  const isPointsKind = kind === "points_earn" || kind === "points_redeem";

  async function handleAddEntry(e: React.FormEvent) {
    e.preventDefault();
    if (!licenseCanWrite) return void toast.error("Licença em modo consulta: escrita bloqueada.");
    if (kind !== "fiado_payment" && !canManageSensitive) {
      return void toast.error("Seu cargo não pode lançar débito, cashback ou pontos.");
    }
    if (kind === "fiado_payment" && !canSell && !canManageSensitive) {
      return void toast.error("Seu cargo não pode registrar recebimento de fiado.");
    }
    const numeric = Number(valueInput.replace(",", "."));
    if (!numeric || numeric <= 0) {
      return void toast.error("Informe um valor ou quantidade maior que zero.");
    }

    setSaving(true);
    try {
      await addCustomerLedgerEntry({
        customer: customer!,
        kind,
        amount: isPointsKind ? 0 : numeric,
        points: isPointsKind ? Math.round(numeric) : 0,
        description: description || KIND_LABELS[kind].label,
        due_date: kind === "fiado_debit" && dueDate ? dueDate : null,
      });
      toast.success("Lançamento registrado no extrato do cliente!");
      setValueInput("");
      setDescription("");
      setDueDate("");
      await refetch();
      qc.invalidateQueries({ queryKey: ["crm-customers"] });
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={Boolean(customer)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-xl font-bold">
            Extrato & Histórico — {customer.full_name}
          </DialogTitle>
        </DialogHeader>

        {/* Saldos Atuais */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl border bg-muted/30 p-3">
            <div className="text-[11px] text-muted-foreground">Saldo Fiado (A Receber)</div>
            <div className="text-base font-bold text-rose-500">{brl(customer.fiado_balance)}</div>
            <div className="text-[10px] text-muted-foreground">
              Limite: {customer.credit_limit > 0 ? brl(customer.credit_limit) : "Sem limite"}
            </div>
          </div>
          <div className="rounded-xl border bg-muted/30 p-3">
            <div className="text-[11px] text-muted-foreground">Cashback Disponível</div>
            <div className="text-base font-bold text-emerald-500">
              {brl(customer.cashback_balance)}
            </div>
          </div>
          <div className="rounded-xl border bg-muted/30 p-3">
            <div className="text-[11px] text-muted-foreground">Pontos Fidelidade</div>
            <div className="text-base font-bold text-blue-500">{customer.points_balance} pts</div>
          </div>
          <div className="rounded-xl border bg-muted/30 p-3">
            <div className="text-[11px] text-muted-foreground">Total Comprado</div>
            <div className="text-base font-bold text-primary">{brl(customer.total_spent || 0)}</div>
          </div>
        </div>

        {/* Novo Lançamento */}
        <form onSubmit={handleAddEntry} className="rounded-xl border bg-card p-3.5 space-y-3">
          <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Registrar Movimentação (Fiado / Pontos / Cashback)
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as LedgerKind)}
              className="h-9 rounded-md border bg-background px-2.5 text-xs"
            >
              <option value="fiado_payment">Recebimento Fiado (Baixa)</option>
              {canManageSensitive && (
                <>
                  <option value="fiado_debit">Lançar Fiado (Débito)</option>
                  <option value="cashback_earn">Creditar Cashback (R$)</option>
                  <option value="cashback_redeem">Resgatar Cashback (R$)</option>
                  <option value="points_earn">Creditar Pontos</option>
                  <option value="points_redeem">Resgatar Pontos</option>
                </>
              )}
            </select>

            <Input
              value={valueInput}
              onChange={(e) => setValueInput(e.target.value)}
              placeholder={isPointsKind ? "Qtd. pontos (ex: 50)" : "Valor R$ (ex: 45,00)"}
              className="h-9 text-xs"
            />

            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Observação / Referência..."
              className="h-9 text-xs"
            />

            <Button
              type="submit"
              size="sm"
              disabled={saving || !licenseCanWrite}
              className="h-9 font-semibold"
            >
              {saving ? "Salvando..." : "Lançar"}
            </Button>
          </div>

          {kind === "fiado_debit" && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">Vencimento previsto:</span>
              <Input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="h-8 w-40 text-xs"
              />
            </div>
          )}
        </form>

        {/* Extrato + Compras */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-xl border p-3">
            <h4 className="text-xs font-bold uppercase text-muted-foreground mb-2">
              Extrato de Conta & Fidelidade
            </h4>
            {isLoading ? (
              <p className="text-xs text-muted-foreground py-4">Carregando extrato...</p>
            ) : !data?.ledger.length ? (
              <p className="text-xs text-muted-foreground py-4">Nenhuma movimentação registrada.</p>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {data.ledger.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between border-b pb-2 text-xs"
                  >
                    <div>
                      <div className={`font-semibold ${KIND_LABELS[item.kind]?.color || ""}`}>
                        {KIND_LABELS[item.kind]?.label || item.kind}
                      </div>
                      <div className="text-muted-foreground">{item.description || "—"}</div>
                      <div className="text-[10px] text-muted-foreground">
                        {dateTime(item.created_at)}
                        {item.due_date
                          ? ` · Venc: ${item.due_date.split("-").reverse().join("/")}`
                          : ""}
                      </div>
                    </div>
                    <div className="font-bold">
                      {item.points > 0 ? `${item.points} pts` : brl(item.amount)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border p-3">
            <h4 className="text-xs font-bold uppercase text-muted-foreground mb-2">
              Histórico de Compras no PDV
            </h4>
            {isLoading ? (
              <p className="text-xs text-muted-foreground py-4">Carregando compras...</p>
            ) : !data?.sales.length ? (
              <p className="text-xs text-muted-foreground py-4">
                Nenhuma compra vinculada a este nome.
              </p>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {data.sales.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between border-b pb-2 text-xs"
                  >
                    <div>
                      <div className="font-semibold">Cupom #{s.number ?? "-"}</div>
                      <div className="text-muted-foreground">
                        {dateTime(s.created_at)} ·{" "}
                        {(PAYMENT_LABEL as Record<string, string>)[s.payment_method] ||
                          s.payment_method}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold text-primary">{brl(s.total)}</div>
                      <Badge
                        variant={s.status === "completed" ? "secondary" : "destructive"}
                        className="text-[10px]"
                      >
                        {s.status === "completed" ? "Concluída" : "Cancelada"}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
