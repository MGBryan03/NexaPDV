import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ticket, Plus } from "lucide-react";
import {
  createDiscountCoupon,
  listDiscountCoupons,
  toggleCouponStatus,
} from "@/services/crm.service";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { brl, errMsg, percentBR } from "@/utils/format";
import { toast } from "sonner";
import { usePermissions } from "@/hooks/usePermissions";

export function CouponsSection() {
  const qc = useQueryClient();
  const { canViewCosts, canConfigureCompany, licenseCanWrite } = usePermissions();
  const canManageCoupons = licenseCanWrite && (canViewCosts || canConfigureCompany);
  const [code, setCode] = useState("");
  const [description, setDescription] = useState("");
  const [discountType, setDiscountType] = useState<"percent" | "fixed">("percent");
  const [discountValue, setDiscountValue] = useState("");
  const [minOrder, setMinOrder] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [saving, setSaving] = useState(false);

  const { data: coupons = [], isLoading } = useQuery({
    queryKey: ["crm-coupons"],
    queryFn: listDiscountCoupons,
  });

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!canManageCoupons) return void toast.error("Seu cargo não pode criar cupons.");
    const val = Number(discountValue.replace(",", "."));
    if (!code.trim() || !val || val <= 0) {
      return void toast.error("Informe o código e o valor do desconto.");
    }
    setSaving(true);
    try {
      await createDiscountCoupon({
        code,
        description,
        discount_type: discountType,
        discount_value: val,
        min_order_value: Number(minOrder.replace(",", ".") || 0),
        expires_at: expiresAt || null,
      });
      toast.success("Cupom promocional criado!");
      setCode("");
      setDescription("");
      setDiscountValue("");
      setMinOrder("");
      setExpiresAt("");
      qc.invalidateQueries({ queryKey: ["crm-coupons"] });
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleToggle(id: string, currentActive: boolean) {
    if (!canManageCoupons) return void toast.error("Seu cargo não pode alterar cupons.");
    try {
      await toggleCouponStatus(id, !currentActive);
      toast.success(!currentActive ? "Cupom ativado." : "Cupom pausado.");
      qc.invalidateQueries({ queryKey: ["crm-coupons"] });
    } catch (err) {
      toast.error(errMsg(err));
    }
  }

  return (
    <div className="space-y-4">
      {canManageCoupons && (
        <form onSubmit={handleCreate} className="rounded-2xl border bg-card p-4 space-y-3">
          <div className="text-sm font-bold flex items-center gap-2">
            <Ticket className="h-4 w-4 text-primary" />
            Criar Novo Cupom de Desconto
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-6">
            <Input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="Código (ex: VIP10)"
              className="h-9 text-xs font-mono uppercase"
            />
            <select
              value={discountType}
              onChange={(e) => setDiscountType(e.target.value as "percent" | "fixed")}
              className="h-9 rounded-md border bg-background px-2.5 text-xs"
            >
              <option value="percent">Percentual (%)</option>
              <option value="fixed">Valor Fixo (R$)</option>
            </select>
            <Input
              value={discountValue}
              onChange={(e) => setDiscountValue(e.target.value)}
              placeholder={discountType === "percent" ? "Ex: 10 (%)" : "Ex: 15,00"}
              className="h-9 text-xs"
            />
            <Input
              value={minOrder}
              onChange={(e) => setMinOrder(e.target.value)}
              placeholder="Pedido mín. R$ (opc.)"
              className="h-9 text-xs"
            />
            <Input
              type="date"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              title="Validade (opcional)"
              className="h-9 text-xs"
            />
            <Button type="submit" size="sm" disabled={saving} className="h-9 font-semibold">
              <Plus className="h-4 w-4 mr-1" />
              Criar Cupom
            </Button>
          </div>
          <Input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Descrição da campanha (ex: Desconto de aniversário ou primeira compra)"
            className="h-9 text-xs"
          />
        </form>
      )}

      <div className="rounded-2xl border bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3 text-left">Código</th>
                <th className="px-4 py-3 text-left">Desconto</th>
                <th className="px-4 py-3 text-left">Mínimo</th>
                <th className="px-4 py-3 text-left">Validade</th>
                <th className="px-4 py-3 text-left">Usos</th>
                <th className="px-4 py-3 text-left">Status</th>
                <th className="px-4 py-3 text-right">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-xs text-muted-foreground">
                    Carregando cupons...
                  </td>
                </tr>
              ) : coupons.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-xs text-muted-foreground">
                    Nenhum cupom cadastrado ainda.
                  </td>
                </tr>
              ) : (
                coupons.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-3 font-mono font-bold text-primary">{c.code}</td>
                    <td className="px-4 py-3 font-semibold">
                      {c.discount_type === "percent"
                        ? percentBR(c.discount_value)
                        : brl(c.discount_value)}
                    </td>
                    <td className="px-4 py-3 text-xs">{brl(c.min_order_value)}</td>
                    <td className="px-4 py-3 text-xs">
                      {c.expires_at ? c.expires_at.split("-").reverse().join("/") : "Sem validade"}
                    </td>
                    <td className="px-4 py-3 text-xs">{c.used_count}x</td>
                    <td className="px-4 py-3">
                      <Badge variant={c.active ? "default" : "secondary"}>
                        {c.active ? "Ativo" : "Pausado"}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs"
                        disabled={!canManageCoupons}
                        onClick={() => handleToggle(c.id, c.active)}
                      >
                        {c.active ? "Pausar" : "Ativar"}
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
