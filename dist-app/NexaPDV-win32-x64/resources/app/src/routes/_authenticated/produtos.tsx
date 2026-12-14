import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { Plus, Pencil, PackagePlus } from "lucide-react";
import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";
import { productsQuery } from "@/lib/data";
import { brl, errMsg } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";

export const Route = createFileRoute("/_authenticated/produtos")({
  head: () => ({ meta: [{ title: "Produtos — Bar do Naldo" }, { name: "description", content: "Cadastro de produtos e estoque." }] }),
  component: Produtos,
});

// Lista fixa e definitiva de categorias do Bar do Naldo
const CATEGORIES = ["Cervejas", "Refrigerantes", "Águas / Sucos", "Destilados", "Porções", "Petiscos / Petisquetes", "Cigarros / Tabacaria"];

const schema = z.object({
  name: z.string().trim().min(2, "Nome muito curto").max(100),
  barcode: z.string().trim().max(50).optional().transform((v) => v || null),
  category: z.string().trim().min(1, "Informe a categoria").max(50),
  price: z.coerce.number().min(0, "Preço inválido"),
  cost: z.coerce.number().min(0),
  stock: z.coerce.number().int(),
  min_stock: z.coerce.number().int().min(0),
  active: z.boolean(),
});
type Form = { id?: string; name: string; barcode: string; category: string; price: string; cost: string; stock: string; min_stock: string; active: boolean };
const empty: Form = { name: "", barcode: "", category: "Cervejas", price: "", cost: "0", stock: "0", min_stock: "0", active: true };

function Produtos() {
  const qc = useQueryClient();
  const { data: products = [] } = useQuery(productsQuery);
  const [form, setForm] = useState<Form | null>(null);
  const [adj, setAdj] = useState<{ id: string; name: string; kind: "entrada" | "saida" | "ajuste"; qty: string; reason: string } | null>(null);
  const [q, setQ] = useState("");

  const list = products.filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase()) || p.barcode?.includes(q));

  async function save() {
    if (!form) return;
    const parsed = schema.safeParse({ ...form, price: form.price.replace(",", "."), cost: form.cost.replace(",", ".") });
    if (!parsed.success) return void toast.error(parsed.error.issues?.message ?? "Dados inválidos");
    
    const companyId = await getCurrentCompanyId();
    if (!companyId) return void toast.error("Empresa não identificada.");

    // Insere o company_id no objeto enviado ao banco de dados
    const payload = { 
      ...parsed.data, 
      updated_at: new Date().toISOString(),
      company_id: companyId // <-- Vincula o produto à empresa correspondente!
    };

    const { error } = form.id
      ? await supabase.from("products").update((({ stock: _s, ...rest }) => rest)(payload)).eq("id", form.id)
      : await supabase.from("products").insert(payload);

    if (error) return void toast.error(error.code === "23505" ? "Código de barras já cadastrado" : errMsg(error));
    toast.success("Produto salvo"); setForm(null); qc.invalidateQueries({ queryKey: ["products"] });
  }

  async function saveAdj() {
    if (!adj) return;
    const n = parseInt(adj.qty, 10);
    if (!n) return void toast.error("Quantidade inválida");
    const { error } = await supabase.rpc("adjust_stock", { _product: adj.id, _kind: adj.kind, _qty: n, _reason: adj.reason || "" });
    if (error) return void toast.error(errMsg(error));
    toast.success("Estoque atualizado"); setAdj(null); qc.invalidateQueries({ queryKey: ["products"] });
  }

  const f = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((s) => s && { ...s, [k]: e.target.value });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-4xl font-bold uppercase">Produtos</h1>
        <div className="flex gap-2">
          <Input placeholder="Buscar nome ou código" value={q} onChange={(e) => setQ(e.target.value)} className="w-64" />
          <Button onClick={() => setForm(empty)}><Plus className="h-4 w-4" />Novo</Button>
        </div>
      </div>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="text-left text-muted-foreground">
            <tr className="border-b"><th className="p-3">Produto</th><th>Código</th><th>Categoria</th><th className="text-right">Preço</th><th className="text-right">Estoque</th><th></th></tr>
          </thead>
          <tbody>
            {list.map((p) => (
              <tr key={p.id} className="border-b last:border-0">
                <td className="p-3 font-medium">{p.name} {!p.active && <Badge variant="secondary">inativo</Badge>}</td>
                <td className="font-mono text-xs">{p.barcode ?? "—"}</td>
                <td>{p.category}</td>
                <td className="text-right">{brl(p.price)}</td>
                <td className={`text-right font-mono ${p.stock <= p.min_stock ? "text-destructive" : ""}`}>{p.stock}</td>
                <td className="space-x-1 p-2 text-right">
                  <Button size="icon" variant="ghost" title="Movimentar estoque" onClick={() => setAdj({ id: p.id, name: p.name, kind: "entrada", qty: "", reason: "" })}><PackagePlus className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" title="Editar" onClick={() => setForm({ id: p.id, name: p.name, barcode: p.barcode ?? "", category: p.category, price: String(p.price), cost: String(p.cost), stock: String(p.stock), min_stock: String(p.min_stock), active: p.active })}><Pencil className="h-4 w-4" /></Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{form?.id ? "Editar produto" : "Novo produto"}</DialogTitle></DialogHeader>
          {form && (
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2 space-y-1"><Label>Nome</Label><Input value={form.name} onChange={f("name")} /></div>
              <div className="space-y-1"><Label>Código de barras</Label><Input value={form.barcode} onChange={f("barcode")} placeholder="Leia com o leitor" /></div>
              
              {/* CAMPO DE SELEÇÃO AJUSTADO: Agora exibe uma caixinha de clique nativa muito mais estável */}
              <div className="space-y-1">
                <Label>Categoria</Label>
                <select 
                  value={form.category} 
                  onChange={f("category")} 
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1"><Label>Preço de venda</Label><Input inputMode="decimal" value={form.price} onChange={f("price")} /></div>
              <div className="space-y-1"><Label>Custo</Label><Input inputMode="decimal" value={form.cost} onChange={f("cost")} /></div>
              {!form.id && <div className="space-y-1"><Label>Estoque inicial</Label><Input inputMode="numeric" value={form.stock} onChange={f("stock")} /></div>}
              <div className="space-y-1"><Label>Estoque mínimo</Label><Input inputMode="numeric" value={form.min_stock} onChange={f("min_stock")} /></div>
              <div className="col-span-2 flex items-center gap-2"><Switch checked={form.active} onCheckedChange={(v) => setForm({ ...form, active: v })} /><Label>Ativo no PDV</Label></div>
            </div>
          )}
          <DialogFooter><Button onClick={save}>Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!adj} onOpenChange={(o) => !o && setAdj(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Estoque — {adj?.name}</DialogTitle></DialogHeader>
          {adj && (
            <div className="space-y-3">
              <div className="flex gap-2">
                {(["entrada", "saida", "ajuste"] as const).map((k) => (
                  <Button key={k} variant={adj.kind === k ? "default" : "secondary"} onClick={() => setAdj({ ...adj, kind: k })} className="flex-1 capitalize">{k === "saida" ? "Saída/Perda" : k}</Button>
                ))}
              </div>
              <Input inputMode="numeric" placeholder={adj.kind === "ajuste" ? "Diferença (+/-)" : "Quantidade"} value={adj.qty} onChange={(e) => setAdj({ ...adj, qty: e.target.value })} />
              <Input placeholder="Motivo" value={adj.reason} onChange={(e) => setAdj({ ...adj, reason: e.target.value })} />
            </div>
          )}
          <DialogFooter><Button onClick={saveAdj}>Registrar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}