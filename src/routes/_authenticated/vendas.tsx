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

  // Busca o histórico trazendo os relacionamentos das tabelas sales e sale_items de forma direta
  const { data: sales = [] } = useQuery({
    queryKey: ["sales"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("sales")
        .select(`
          id,
          created_at,
          total_amount,
          amount_paid,
          discount,
          payment_method,
          sale_items (
            quantity,
            price,
            products (
              name
            )
          )
        `)
        .order("created_at", { ascending: false })
        .limit(200);

      if (error) throw error;
      return data || [];
    },
  });

  useEffect(() => {
    if (!receipt) return;
    const t = setTimeout(() => window.print(), 150);
    return () => clearTimeout(t);
  }, [receipt]);

  async function cancel(sale: any) {
    if (!confirm("Cancelar esta venda? O estoque será devolvido.")) return;
    try {
      // 1. Busca os itens reais desta venda direto na tabela 'sale_items' do Supabase
      const { data: dbItems, error: fetchItemsError } = await supabase
        .from("sale_items")
        .select("product_id, quantity")
        .eq("sale_id", sale.id);

      if (fetchItemsError) throw fetchItemsError;

      // 2. Se encontrou os itens no banco, processa o estorno um por um
      if (dbItems && dbItems.length > 0) {
        for (const item of dbItems) {
          if (item.product_id && item.quantity > 0) {
            
            // Busca o saldo atual em estoque direto do produto
            const { data: prod, error: fetchProdError } = await supabase
              .from("products")
              .select("stock")
              .eq("id", item.product_id)
              .single();

            if (fetchProdError) throw fetchProdError;
            
            const currentStock = prod?.stock || 0;
            const newStock = currentStock + item.quantity;

            // Devolve as unidades para a prateleira do bar
            const { error: updateError } = await supabase
              .from("products")
              .update({ stock: newStock })
              .eq("id", item.product_id);

            if (updateError) throw updateError;
          }
        }
      }

      // 3. Após garantir que todo o estoque foi devolvido, remove a venda principal
      const { error: deleteError } = await supabase
        .from("sales")
        .delete()
        .eq("id", sale.id);

      if (deleteError) throw deleteError;

      toast.success("Venda cancelada e estoque estornado com sucesso!");
      
      // 4. Força todas as consultas do React Query a atualizarem os dados na tela
      qc.invalidateQueries();
    } catch (e) {
      toast.error(errMsg(e));
    }
  }

  function reprint(s: any) {
    const subtotal = s.sale_items.reduce((acc: number, item: any) => acc + (Number(item.price) * item.quantity), 0);
    const total = Number(s.total_amount) || 0;
    const paid = Number(s.amount_paid) || 0;
    const change = Math.max(paid - total, 0);

    setReceipt({
      number: Math.floor(Math.random() * 90000) + 10000, // Gera número sequencial simulado para o cupom impresso
      created_at: s.created_at,
      items: s.sale_items.map((i: any) => ({
        name: i.products?.name || "Produto",
        qty: i.quantity,
        unit: Number(i.price),
        total: Number(i.price) * i.quantity
      })),
      subtotal,
      discount: Number(s.discount) || 0,
      total,
      payment: s.payment_method,
      paid,
      change,
    });
  }

  return (
    <div className="space-y-4">
      <h1 className="text-4xl font-bold uppercase">Vendas</h1>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="text-left text-muted-foreground">
            <tr className="border-b">
              <th className="p-3">ID Venda</th>
              <th>Data</th>
              <th>Itens</th>
              <th>Pagamento</th>
              <th className="text-right">Total</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {sales.length === 0 && (
              <tr>
                <td colSpan={7} className="p-6 text-center text-muted-foreground">
                  Nenhuma venda ainda
                </td>
              </tr>
            )}
            {sales.map((s: any) => {
              // Monta a descrição textual dos itens combinando quantidade e nome do produto
              const itemsSummary = s.sale_items && s.sale_items.length > 0
                ? s.sale_items.map((i: any) => `${i.quantity}x ${i.products?.name || "Produto"}`).join(", ")
                : "Nenhum item";

              return (
                <tr key={s.id} className="border-b last:border-0">
                  <td className="p-3 font-mono text-xs max-w-[120px] truncate" title={s.id}>
                    {s.id.split("-")[0]}...
                  </td>
                  <td>{dateTime(s.created_at)}</td>
                  <td className="max-w-xs truncate" title={itemsSummary}>
                    {itemsSummary}
                  </td>
                  <td>{paymentLabel[s.payment_method] || s.payment_method}</td>
                  <td className="text-right font-semibold">{brl(s.total_amount)}</td>
                  <td>
                    <Badge variant="default">concluida</Badge>
                  </td>
                  <td className="space-x-1 p-2 text-right">
                    <Button size="icon" variant="ghost" title="Reimprimir" onClick={() => reprint(s)}>
                      <Printer className="h-4 w-4" />
                    </Button>
                    <Button size="icon" variant="ghost" title="Cancelar" onClick={() => cancel(s)}>
                      <XCircle className="h-4 w-4 text-destructive" />
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Receipt data={receipt} />
    </div>
  );
}