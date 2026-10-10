import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Printer, XCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { brl, dateTime, errMsg, paymentLabel } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Receipt, type ReceiptData } from "@/components/Receipt";

export const Route = createFileRoute("/_authenticated/vendas")({
  head: () => ({ meta: [{ title: "Vendas — Bar do Naldo" }, { name: "description", content: "Histórico de vendas." }] }),
  component: Vendas,
});

function Vendas() {
  const qc = useQueryClient();
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const { data: sales = [] } = useQuery({
    queryKey: ["sales"],
    queryFn: async () => {
      const { data, error } = await supabase.from("sales").select("*, sale_items(*)").order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    if (!receipt) return;
    const t = setTimeout(() => window.print(), 150);
    return () => clearTimeout(t);
  }, [receipt]);

  async function cancel(id: string) {
    if (!confirm("Cancelar esta venda? O estoque será devolvido.")) return;
    const { error } = await supabase.rpc("cancel_sale", { _sale: id });
    if (error) return void toast.error(errMsg(error));
    toast.success("Venda cancelada"); qc.invalidateQueries();
  }

  function reprint(s: (typeof sales)[number]) {
    setReceipt({
      number: s.number, created_at: s.created_at,
      items: s.sale_items.map((i) => ({ name: i.product_name, qty: i.quantity, unit: Number(i.unit_price), total: Number(i.total) })),
      subtotal: Number(s.subtotal), discount: Number(s.discount), total: Number(s.total),
      payment: s.payment_method, paid: Number(s.amount_paid), change: Number(s.change_amount),
    });
  }

  return (
    <div className="space-y-4">
      <h1 className="text-4xl font-bold uppercase">Vendas</h1>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="text-left text-muted-foreground">
            <tr className="border-b"><th className="p-3">#</th><th>Data</th><th>Itens</th><th>Pagamento</th><th className="text-right">Total</th><th>Status</th><th></th></tr>
          </thead>
          <tbody>
            {sales.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">Nenhuma venda ainda</td></tr>}
            {sales.map((s) => (
              <tr key={s.id} className="border-b last:border-0">
                <td className="p-3 font-mono">{s.number}</td>
                <td>{dateTime(s.created_at)}</td>
                <td className="max-w-xs truncate">{s.sale_items.map((i) => `${i.quantity}x ${i.product_name}`).join(", ")}</td>
                <td>{paymentLabel[s.payment_method]}</td>
                <td className="text-right font-semibold">{brl(s.total)}</td>
                <td><Badge variant={s.status === "concluida" ? "default" : "destructive"}>{s.status}</Badge></td>
                <td className="space-x-1 p-2 text-right">
                  <Button size="icon" variant="ghost" title="Reimprimir" onClick={() => reprint(s)}><Printer className="h-4 w-4" /></Button>
                  {s.status === "concluida" && <Button size="icon" variant="ghost" title="Cancelar" onClick={() => cancel(s.id)}><XCircle className="h-4 w-4 text-destructive" /></Button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Receipt data={receipt} />
    </div>
  );
}
