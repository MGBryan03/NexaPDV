import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { upsertCompanyRoleRpc } from "@/repositories/team.repository";
import { errMsg } from "@/utils/format";
import type {
  CancelSaleMode,
  CompanyRole,
  DiscountMode,
  CloseCashMode,
  ManageUsersMode,
} from "@/types/permissions";

interface RoleEditorModalProps {
  open: boolean;
  editingRole: CompanyRole | null;
  onClose: () => void;
  onSuccess: () => void;
}

export function RoleEditorModal({ open, editingRole, onClose, onSuccess }: RoleEditorModalProps) {
  const [name, setName] = useState("");
  const [canSell, setCanSell] = useState(true);
  const [canManageProducts, setCanManageProducts] = useState(false);
  const [canMoveStock, setCanMoveStock] = useState(false);
  const [canViewCosts, setCanViewCosts] = useState(false);
  const [cancelSaleMode, setCancelSaleMode] = useState<CancelSaleMode>("auth_required");
  const [discountMode, setDiscountMode] = useState<DiscountMode>("limited");
  const [maxDiscountPercent, setMaxDiscountPercent] = useState("10");
  const [closeCashMode, setCloseCashMode] = useState<CloseCashMode>("own");
  const [canViewProfits, setCanViewProfits] = useState(false);
  const [manageUsersMode, setManageUsersMode] = useState<ManageUsersMode>("none");
  const [canConfigureCompany, setCanConfigureCompany] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingRole) {
      setName(editingRole.name);
      setCanSell(editingRole.can_sell);
      setCanManageProducts(editingRole.can_manage_products);
      setCanMoveStock(editingRole.can_move_stock);
      setCanViewCosts(editingRole.can_view_costs);
      setCancelSaleMode(
        editingRole.cancel_sale_mode === "auth_required"
          ? "pin"
          : editingRole.cancel_sale_mode === "all"
            ? "direct"
            : editingRole.cancel_sale_mode,
      );
      setDiscountMode(
        editingRole.discount_mode === "unlimited" ? "all" : editingRole.discount_mode,
      );
      setMaxDiscountPercent(String(editingRole.max_discount_percent ?? 0));
      setCloseCashMode(editingRole.close_cash_mode === "all" ? "any" : editingRole.close_cash_mode);
      setCanViewProfits(editingRole.can_view_profits);
      setManageUsersMode(editingRole.manage_users_mode);
      setCanConfigureCompany(editingRole.can_configure_company);
    } else {
      setName("");
      setCanSell(true);
      setCanManageProducts(false);
      setCanMoveStock(false);
      setCanViewCosts(false);
      setCancelSaleMode("auth_required");
      setDiscountMode("limited");
      setMaxDiscountPercent("10");
      setCloseCashMode("own");
      setCanViewProfits(false);
      setManageUsersMode("none");
      setCanConfigureCompany(false);
    }
  }, [open, editingRole]);

  async function handleSave() {
    if (!name.trim()) {
      toast.error("Informe o nome do cargo.");
      return;
    }

    setBusy(true);
    try {
      await upsertCompanyRoleRpc({
        role_id: editingRole?.id ?? null,
        name: name.trim(),
        can_sell: canSell,
        can_manage_products: canManageProducts,
        can_move_stock: canMoveStock,
        can_view_costs: canViewCosts,
        cancel_sale_mode: cancelSaleMode,
        refund_sale_mode: cancelSaleMode,
        discount_mode: discountMode,
        max_discount_percent:
          discountMode === "limited"
            ? Number(maxDiscountPercent) || 0
            : discountMode === "all"
              ? 100
              : 0,
        close_cash_mode: closeCashMode,
        can_view_profits: canViewProfits,
        manage_users_mode: manageUsersMode,
        can_configure_company: canConfigureCompany,
      });

      toast.success(
        editingRole ? "Permissões do cargo atualizadas!" : "Novo cargo criado com sucesso!",
      );
      onSuccess();
      onClose();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  const isOwnerRole = editingRole?.slug === "proprietario";
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!busy && !next) onClose();
      }}
    >
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-2xl uppercase">
            {editingRole ? `Permissões — ${editingRole.name}` : "Novo Cargo Personalizado"}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 text-sm">
          <div className="space-y-1">
            <label className="text-xs font-bold uppercase text-muted-foreground">
              Nome do Cargo
            </label>
            <Input
              value={name}
              disabled={editingRole?.is_system}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: Subgerente, Balconista, Conferente..."
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-lg border p-3 bg-muted/30">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={isOwnerRole}
                checked={canSell}
                onChange={(e) => setCanSell(e.target.checked)}
              />
              Realizar vendas (PDV)
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={isOwnerRole}
                checked={canManageProducts}
                onChange={(e) => setCanManageProducts(e.target.checked)}
              />
              Cadastrar/editar produtos
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={isOwnerRole}
                checked={canMoveStock}
                onChange={(e) => setCanMoveStock(e.target.checked)}
              />
              Movimentar estoque
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={isOwnerRole}
                checked={canViewCosts}
                onChange={(e) => setCanViewCosts(e.target.checked)}
              />
              Visualizar custos
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={isOwnerRole}
                checked={canViewProfits}
                onChange={(e) => setCanViewProfits(e.target.checked)}
              />
              Visualizar lucros
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={isOwnerRole}
                checked={canConfigureCompany}
                onChange={(e) => setCanConfigureCompany(e.target.checked)}
              />
              Configurar empresa
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-bold uppercase text-muted-foreground">
                Cancelar / Estornar Vendas
              </label>
              <select
                disabled={isOwnerRole}
                value={cancelSaleMode}
                onChange={(e) => setCancelSaleMode(e.target.value as CancelSaleMode)}
                className="w-full rounded-md border bg-background p-2 text-sm"
              >
                <option value="direct">Direto (Sem PIN)</option>
                <option value="pin">Exige Autorização (PIN Gerente)</option>
                <option value="none">Bloqueado</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold uppercase text-muted-foreground">
                Fechar Caixa
              </label>
              <select
                disabled={isOwnerRole}
                value={closeCashMode}
                onChange={(e) => setCloseCashMode(e.target.value as CloseCashMode)}
                className="w-full rounded-md border bg-background p-2 text-sm"
              >
                <option value="any">Qualquer caixa</option>
                <option value="own">Apenas o próprio caixa</option>
                <option value="none">Bloqueado</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold uppercase text-muted-foreground">
                Aplicar Descontos
              </label>
              <select
                disabled={isOwnerRole}
                value={discountMode}
                onChange={(e) => setDiscountMode(e.target.value as DiscountMode)}
                className="w-full rounded-md border bg-background p-2 text-sm"
              >
                <option value="all">Ilimitado</option>
                <option value="limited">Limitado (%)</option>
                <option value="none">Bloqueado</option>
              </select>
            </div>

            {discountMode === "limited" && (
              <div className="space-y-1">
                <label className="text-xs font-bold uppercase text-muted-foreground">
                  Limite Máx. Desconto (%)
                </label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  disabled={isOwnerRole}
                  value={maxDiscountPercent}
                  onChange={(e) => setMaxDiscountPercent(e.target.value)}
                />
              </div>
            )}

            <div className="space-y-1">
              <label className="text-xs font-bold uppercase text-muted-foreground">
                Gerenciar Usuários
              </label>
              <select
                disabled={isOwnerRole}
                value={manageUsersMode}
                onChange={(e) => setManageUsersMode(e.target.value as ManageUsersMode)}
                className="w-full rounded-md border bg-background p-2 text-sm"
              >
                <option value="all">Total (Todos os cargos)</option>
                <option value="limited">Limitado (Apenas operadores)</option>
                <option value="none">Bloqueado</option>
              </select>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          {!isOwnerRole && (
            <Button onClick={handleSave} disabled={busy}>
              {busy ? "Salvando..." : "Salvar Cargo"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
