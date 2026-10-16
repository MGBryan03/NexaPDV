import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Minus, Plus, Trash2, ScanBarcode, Banknote, QrCode, CreditCard } from "lucide-react";
import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";
import { productsQuery, openSessionQuery } from "@/lib/data";
import { brl, errMsg } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Receipt, type ReceiptData } from "@/components/Receipt";

export const Route = createFileRoute("/_authenticated/pdv")({
  head: () => ({ meta: [{ title: "PDV — Bar do Naldo" }, { name: "description", content: "Frente de caixa." }] }),
  component: PDV,
});

type CartItem = { id: string; name: string; price: number; qty: number; stock: number };
type Method = "dinheiro" | "pix" | "debito" | "credito";
const methods: { k: Method; label: string; icon: typeof Banknote; key: string }[] = [
  { k: "dinheiro", label: "Dinheiro", icon: Banknote, key: "F1" },
  { k: "pix", label: "PIX", icon: QrCode, key: "F2" },
  { k: "debito", label: "Débito", icon: CreditCard, key: "F3" },
  { k: "credito", label: "Crédito", icon: CreditCard, key: "F4" },
];
function PDV() {
  const qc = useQueryClient();
  const { data: products = [] } = useQuery(productsQuery);
  const { data: session, isLoading } = useQuery(openSessionQuery);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [code, setCode] = useState("");
  const [payOpen, setPayOpen] = useState(false);
  const [method, setMethod] = useState<Method>("dinheiro");
  const [paid, setPaid] = useState("");
  const [discount, setDiscount] = useState("");
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [customerName, setCustomerName] = useState("");
  const [customerAddress, setCustomerAddress] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const scanRef = useRef<HTMLInputElement>(null);

  const active = products.filter((p) => p.active);
  const matches = code.trim() && !/^\d+$/.test(code.trim())
    ? active.filter((p) => p.name.toLowerCase().includes(code.toLowerCase())).slice(0, 6) : [];

  const subtotal = useMemo(() => cart.reduce((a, i) => a + i.price * i.qty, 0), [cart]);
  const disc = Math.min(Math.max(Number(discount.replace(",", ".")) || 0, 0), subtotal);
  const total = subtotal - disc;
  const paidNum = method === "dinheiro" ? Number(paid.replace(",", ".")) || 0 : total;
  const change = Math.max(paidNum - total, 0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "F9" && cart.length) { e.preventDefault(); openPay(); }
      if (payOpen) {
        const m = methods.find((x) => x.key === e.key);
        if (m) { e.preventDefault(); setMethod(m.k); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    if (!receipt) return;
    const t = setTimeout(() => {
      window.print();
      setReceipt(null);
    }, 150);
    return () => clearTimeout(t);
  }, [receipt]);
  function add(p: (typeof products)[number]) {
    setCart((c) => {
      const ex = c.find((i) => i.id === p.id);
      const q = (ex?.qty ?? 0) + 1;
      if (q > p.stock) { toast.error(`Estoque insuficiente: ${p.name} (${p.stock})`); return c; }
      if (ex) return c.map((i) => (i.id === p.id ? { ...i, qty: q } : i));
      return [...c, { id: p.id, name: p.name, price: Number(p.price), qty: 1, stock: p.stock }];
    });
    setCode("");
    scanRef.current?.focus();
  }

  function onScan(e: React.FormEvent) {
    e.preventDefault();
    const v = code.trim();
    if (!v) return;
    const p = active.find((x) => x.barcode === v) ?? (matches.length === 1 ? matches[0] : undefined);
    if (p) add(p);
    else toast.error("Produto não encontrado");
  }

  function setQty(id: string, q: number) {
    setCart((c) => c.flatMap((i) => {
      if (i.id !== id) return [i];
      if (q <= 0) return [];
      if (q > i.stock) { toast.error("Estoque insuficiente"); return [i]; }
      return [{ ...i, qty: q }];
    }));
  }

  function openPay() { setMethod("dinheiro"); setPaid(""); setPayOpen(true); }
  async function finalize() {
    if (method === "dinheiro" && paidNum < total) { toast.error("Valor pago insuficiente"); return; }
    setBusy(true);
    try {
      // Busca o ID da empresa vinculada ao usuário logado
      const companyId = await getCurrentCompanyId();
      if (!companyId) throw new Error("Empresa não identificada.");

      // 1. Salva a Venda Principal com o vínculo da empresa e do caixa atual
      const { data: saleData, error: saleError } = await supabase
        .from("sales")
        .insert({
          total_amount: total,
          amount_paid: paidNum,
          discount: disc,
          payment_method: method,
          cash_session_id: session.id,
          company_id: companyId, // <-- Nova amarração adicionada!
          customer_name: customerName,
          customer_address: customerAddress,
          customer_phone: customerPhone
        })
        .select()
        .single();

      if (saleError) throw saleError;
      const saleId = saleData.id;

      for (const item of cart) {
        const { error: itemError } = await supabase
          .from("sale_items")
          .insert({
            sale_id: saleId,
            product_id: item.id,
            quantity: item.qty,
            price: item.price
          });

        if (itemError) throw itemError;

        const { error: stockError } = await supabase
          .from("products")
          .update({ stock: item.stock - item.qty })
          .eq("id", item.id);

        if (stockError) throw stockError;
      }

      const itemsForReceipt = [...cart];

      setCart([]);
      setDiscount("");
      setPayOpen(false);
      setCustomerName("");
      setCustomerAddress("");
      setCustomerPhone("");
      toast.success("Venda concluída com sucesso!");
      qc.invalidateQueries({ queryKey: ["products"] });

      setTimeout(() => {
        setReceipt({
          number: saleData?.id ? Math.floor(Math.random() * 90000) + 10000 : 0,
          created_at: saleData?.created_at ?? new Date().toISOString(),
          items: itemsForReceipt.map((i) => ({ name: i.name, qty: i.qty, unit: i.price, total: i.price * i.qty })),
          subtotal, discount: disc, total, payment: method, paid: paidNum, change,
          paid: paidNum || total,
          change,
          customer_name: customerName,
          customer_address: customerAddress,
          customer_phone: customerPhone
        });
      }, 100);

    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
      scanRef.current?.focus();
    }
  }
  if (isLoading) return null;
  if (!session) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
        <h1 className="text-4xl font-bold uppercase">Caixa fechado</h1>
        <p className="text-muted-foreground">Abra o caixa para começar a vender.</p>
        <Button asChild size="lg"><Link to="/caixa">Abrir caixa</Link></Button>
      </div>
    );
  }

  return (
    <div className="grid h-full gap-4 lg:grid-cols-[1fr_400px]">
      <section className="space-y-4">
        <form onSubmit={onScan} className="relative">
          <ScanBarcode className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-primary" />
          <Input ref={scanRef} autoFocus value={code} onChange={(e) => setCode(e.target.value)}
            placeholder="Leia o código de barras ou digite o nome do produto"
            className="h-14 pl-11 text-lg" />
          {matches.length > 0 && (
            <div className="absolute z-10 mt-1 w-full rounded-md border bg-popover">
              {matches.map((p) => (
                <button type="button" key={p.id} onClick={() => add(p)} className="flex w-full justify-between px-4 py-2 text-left hover:bg-accent">
                  <span>{p.name}</span><span className="text-primary">{brl(p.price)}</span>
                </button>
              ))}
            </div>
          )}
        </form>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {active.map((p) => (
            <button key={p.id} onClick={() => add(p)} disabled={p.stock <= 0}
              className="rounded-lg border bg-card p-3 text-left transition hover:border-primary disabled:opacity-40">
              <div className="text-xs uppercase text-muted-foreground">{p.category}</div>
              <div className="font-semibold leading-tight">{p.name}</div>
              <div className="mt-2 flex items-end justify-between">
                <span className="font-display text-xl font-bold text-primary">{brl(p.price)}</span>
                <span className={`text-xs ${p.stock <= p.min_stock ? "text-destructive" : "text-muted-foreground"}`}>{p.stock} un</span>
              </div>
            </button>
          ))}
        </div>
      </section>

      <aside className="flex flex-col rounded-xl border bg-card">
        <div className="border-b p-4"><h2 className="text-2xl font-bold uppercase">Venda atual</h2></div>
        <div className="flex-1 space-y-2 overflow-auto p-4">
          {cart.length === 0 && <p className="text-center text-muted-foreground">Nenhum item</p>}
          {cart.map((i) => (
            <div key={i.id} className="flex items-center gap-2 rounded-md bg-muted p-2">
              <div className="flex-1">
                <div className="text-sm font-medium">{i.name}</div>
                <div className="text-xs text-muted-foreground">{brl(i.price)}</div>
              </div>
              <Button size="icon" variant="ghost" onClick={() => setQty(i.id, i.qty - 1)}><Minus className="h-4 w-4" /></Button>
              <span className="w-6 text-center font-mono">{i.qty}</span>
              <Button size="icon" variant="ghost" onClick={() => setQty(i.id, i.qty + 1)}><Plus className="h-4 w-4" /></Button>
              <span className="w-20 text-right font-mono text-sm">{brl(i.price * i.qty)}</span>
              <Button size="icon" variant="ghost" onClick={() => setQty(i.id, 0)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
            </div>
          ))}
        </div>
        <div className="space-y-3 border-t p-4">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="text-muted-foreground">Desconto (R\$)</span>
            <Input value={discount} onChange={(e) => setDiscount(e.target.value)} inputMode="decimal" className="h-8 w-28 text-right" placeholder="0,00" />
          </div>
          <div className="flex items-end justify-between">
            <span className="text-muted-foreground">Total</span>
            <span className="font-display text-4xl font-bold text-primary">{brl(total)}</span>
          </div>
          <Button size="lg" className="h-14 w-full text-lg" disabled={!cart.length} onClick={openPay}>Finalizar venda (F9)</Button>
        </div>
      </aside>

      <Dialog open={payOpen} onOpenChange={setPayOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle className="text-2xl uppercase">Pagamento — {brl(total)}</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-2">
            {methods.map((m) => (
              <Button key={m.k} variant={method === m.k ? "default" : "secondary"} className="h-16 flex-col" onClick={() => setMethod(m.k)}>
                <m.icon className="h-5 w-5" />{m.label} <span className="text-[10px] opacity-70">{m.key}</span>
              </Button>
            ))}
          </div>
          <div className="space-y-3 p-3 bg-zinc-900 border border-zinc-800 rounded-lg mt-3 text-white">
            <h4 className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Dados do Cliente (Opcional)</h4>

            <div className="space-y-1">
              <label className="text-[11px] text-zinc-400">Nome do Cliente:</label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full p-2 bg-zinc-950 border border-zinc-800 rounded text-sm text-white focus:outline-none focus:border-zinc-600"
                placeholder="Ex: Nome ou Apelido"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] text-zinc-400">Endereço de Entrega:</label>
              <input
                type="text"
                value={customerAddress}
                onChange={(e) => setCustomerAddress(e.target.value)}
                className="w-full p-2 bg-zinc-950 border border-zinc-800 rounded text-sm text-white focus:outline-none focus:border-zinc-600"
                placeholder="Ex: Rua, número, bairro"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] text-zinc-400">Telefone / Celular:</label>
              <input
                type="text"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                className="w-full p-2 bg-zinc-950 border border-zinc-800 rounded text-sm text-white focus:outline-none focus:border-zinc-600"
                placeholder="Ex: (11) 99999-9999"
              />
            </div>
          </div>
          {method === "dinheiro" && (
            <div className="space-y-2">
              <label className="text-sm text-muted-foreground">Valor recebido</label>
              <Input autoFocus inputMode="decimal" value={paid} onChange={(e) => setPaid(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && finalize()} className="h-12 text-xl" placeholder="0,00" />
              <div className="flex gap-2">
                {[total, 20, 50, 100].map((v, i) => (
                  <Button key={i} size="sm" variant="outline" onClick={() => setPaid(v.toFixed(2))}>{i === 0 ? "Exato" : brl(v)}</Button>
                ))}
              </div>
              <div className="flex justify-between text-lg"><span>Troco</span><span className="font-bold text-success">{brl(change)}</span></div>
            </div>
          )}
          <DialogFooter>
            <Button size="lg" className="w-full" disabled={busy} onClick={finalize}>Confirmar e imprimir cupom</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Receipt data={receipt} />
    </div>
  );
}