import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";
import { createPurchaseOrder, type SupplierRecord } from "@/services/purchasing.service";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { brl, errMsg } from "@/utils/format";
import { usePermissions } from "@/hooks/usePermissions";
import { toast } from "sonner";

export interface DraftPurchaseItem {
  product_id: string;
  product_name: string;
  quantity: number;
  unit_cost: number;
}

export function PurchaseOrderModal({
  open,
  onClose,
  suppliers,
  initialItems = [],
  initialSupplierName = "",
}: {
  open: boolean;
  onClose: () => void;
  suppliers: SupplierRecord[];
  initialItems?: DraftPurchaseItem[];
  initialSupplierName?: string;
}) {
  const qc = useQueryClient();
  // Estoquista pode montar o pedido (matriz), mas sem ver custo/total:
  // o custo unitário vem do cadastro e só quem vê custos o edita/confere.
  const { canViewCosts, licenseCanWrite } = usePermissions();
  const [supplierId, setSupplierId] = useState("");
  const [supplierName, setSupplierName] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [invoiceKey, setInvoiceKey] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<DraftPurchaseItem[]>([]);

  const [selectedProductId, setSelectedProductId] = useState("");
  const [itemQty, setItemQty] = useState("1");
  const [itemCost, setItemCost] = useState("");
  const [saving, setSaving] = useState(false);

  const { data: products = [] } = useQuery({
    queryKey: ["purchasing-products"],
    queryFn: async () => {
      const companyId = await getCurrentCompanyId();
      if (!companyId) return [];
      const { data } = await supabase
        .from("products")
        .select("id, name, cost")
        .eq("company_id", companyId)
        .eq("active", true)
        .order("name", { ascending: true });
      return (data || []) as Array<{ id: string; name: string; cost: number }>;
    },
    enabled: open,
  });

  useEffect(() => {
    if (open) {
      setItems(initialItems);
      setSupplierName(initialSupplierName);
      setSupplierId("");
      setInvoiceNumber("");
      setInvoiceKey("");
      setDueDate("");
      setNotes("");
    }
  }, [open, initialItems, initialSupplierName]);

  function handleSelectSupplier(id: string) {
    setSupplierId(id);
    const found = suppliers.find((s) => s.id === id);
    if (found) setSupplierName(found.name);
  }

  function handleAddItem() {
    const prod = products.find((p) => p.id === selectedProductId);
    if (!prod) return void toast.error("Selecione um produto.");
    const q = Number(itemQty.replace(",", "."));
    const c = Number((itemCost || String(prod.cost || 0)).replace(",", "."));
    if (!q || q <= 0) return void toast.error("Informe uma quantidade válida.");

    setItems((prev) => {
      const idx = prev.findIndex((i) => i.product_id === prod.id);
      const current = idx >= 0 ? prev[idx] : undefined;
      if (current) {
        const copy = [...prev];
        copy[idx] = { ...current, quantity: current.quantity + q, unit_cost: c };
        return copy;
      }
      return [...prev, { product_id: prod.id, product_name: prod.name, quantity: q, unit_cost: c }];
    });
    setSelectedProductId("");
    setItemQty("1");
    setItemCost("");
  }

  const totalOrder = items.reduce((acc, i) => acc + i.quantity * i.unit_cost, 0);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!supplierName.trim()) return void toast.error("Selecione ou digite o nome do fornecedor.");
    if (!items.length) return void toast.error("Adicione pelo menos 1 produto ao pedido.");

    setSaving(true);
    try {
      await createPurchaseOrder({
        supplier_id: supplierId || null,
        supplier_name: supplierName,
        invoice_number: invoiceNumber,
        invoice_key: invoiceKey,
        due_date: dueDate || null,
        notes,
        items,
      });
      toast.success(
        "Pedido criado como rascunho. Aprove o pedido na lista para autorizar a compra.",
      );
      qc.invalidateQueries({ queryKey: ["purchase-orders"] });
      onClose();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={(o) => !saving && !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Novo Pedido de Compra / Documento de Entrada</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-medium">Fornecedor Cadastrado</label>
              <select
                value={supplierId}
                onChange={(e) => handleSelectSupplier(e.target.value)}
                className="h-9 w-full rounded-md border bg-background px-2.5 text-xs"
              >
                <option value="">-- Selecione ou digite ao lado --</option>
                {suppliers
                  .filter((s) => s.active)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} {s.cnpj ? `(${s.cnpj})` : ""}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium">Nome do Fornecedor *</label>
              <Input
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                placeholder="Ex: Distribuidora Central Ltda"
                required
                className="h-9 text-xs"
              />
            </div>
            <div>
              <label className="text-xs font-medium">Nº Nota Fiscal / Documento</label>
              <Input
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                placeholder="Ex: NF-e 004512"
                className="h-9 text-xs"
              />
            </div>
            <div>
              <label className="text-xs font-medium">Vencimento do Boleto / Fatura</label>
              <Input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-medium">Chave de Acesso NF-e / Observações</label>
            <Input
              value={invoiceKey}
              onChange={(e) => setInvoiceKey(e.target.value)}
              placeholder="Chave de 44 dígitos ou observações da compra (opcional)"
              className="h-9 text-xs"
            />
          </div>

          {/* Adicionar Produto */}
          <div className="rounded-xl border bg-muted/30 p-3 space-y-2">
            <div className="text-xs font-bold uppercase text-muted-foreground">
              Adicionar Mercadoria
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <select
                value={selectedProductId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedProductId(id);
                  const found = products.find((p) => p.id === id);
                  if (found) setItemCost(String(found.cost || ""));
                }}
                className="h-9 rounded-md border bg-background px-2.5 text-xs sm:col-span-6"
              >
                <option value="">-- Selecione o produto --</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {canViewCosts ? ` (Custo atual: ${brl(p.cost || 0)})` : ""}
                  </option>
                ))}
              </select>
              <Input
                value={itemQty}
                onChange={(e) => setItemQty(e.target.value)}
                placeholder="Qtd."
                className="h-9 text-xs sm:col-span-2"
              />
              {canViewCosts && (
                <Input
                  value={itemCost}
                  onChange={(e) => setItemCost(e.target.value)}
                  placeholder="Custo Unit. R$"
                  className="h-9 text-xs sm:col-span-2"
                />
              )}
              <Button type="button" size="sm" onClick={handleAddItem} className="h-9 sm:col-span-2">
                <Plus className="h-4 w-4 mr-1" />
                Incluir
              </Button>
            </div>
          </div>

          {/* Lista de Itens */}
          <div className="rounded-xl border overflow-hidden">
            <table className="w-full text-xs">
              <thead className="border-b bg-muted/40 uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left">Produto</th>
                  <th className="px-3 py-2 text-right">Qtd.</th>
                  {canViewCosts && <th className="px-3 py-2 text-right">Custo Unit.</th>}
                  {canViewCosts && <th className="px-3 py-2 text-right">Subtotal</th>}
                  <th className="px-3 py-2 text-right"></th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">
                      Nenhum item adicionado ao pedido.
                    </td>
                  </tr>
                ) : (
                  items.map((it, idx) => (
                    <tr key={it.product_id}>
                      <td className="px-3 py-2 font-medium">{it.product_name}</td>
                      <td className="px-3 py-2 text-right">{it.quantity}</td>
                      {canViewCosts && (
                        <td className="px-3 py-2 text-right">{brl(it.unit_cost)}</td>
                      )}
                      {canViewCosts && (
                        <td className="px-3 py-2 text-right font-bold">
                          {brl(it.quantity * it.unit_cost)}
                        </td>
                      )}
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => setItems(items.filter((_, i) => i !== idx))}
                          className="text-destructive hover:opacity-80 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {canViewCosts && (
            <div className="flex items-center justify-between rounded-xl bg-primary/10 px-4 py-3">
              <span className="text-xs font-bold uppercase">Total do Pedido de Compra</span>
              <span className="text-lg font-extrabold text-primary">{brl(totalOrder)}</span>
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving || !licenseCanWrite}>
              {saving ? "Salvando..." : "Salvar Pedido de Compra"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
