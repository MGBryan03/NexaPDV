import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";
import { openSessionQuery, sessionSummary } from "@/lib/data";
import { brl, dateTime, errMsg, paymentLabel } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/_authenticated/caixa")({
  head: () => ({ meta: [{ title: "Caixa — Bar do Naldo" }, { name: "description", content: "Abertura e fechamento de caixa." }] }),
  component: Caixa,
});

const num = (s: string) => Number(s.replace(",", ".")) || 0;

function Caixa() {
  const qc = useQueryClient();
  const { data: session, isLoading } = useQuery(openSessionQuery);
  const { data: sum } = useQuery({
    queryKey: ["session-summary", session?.id],
    enabled: !!session,
    queryFn: () => sessionSummary(session!.id, Number(session!.opening_amount)),
  });
  const [opening, setOpening] = useState("");
  const [mvAmount, setMvAmount] = useState("");
  const [mvReason, setMvReason] = useState("");
  const [counted, setCounted] = useState("");
  
  // Força o React Query a limpar o cache de todas as consultas e remapear as telas
  const refresh = () => qc.invalidateQueries();

  async function open() {
    const companyId = await getCurrentCompanyId();
    if (!companyId) return void toast.error("Empresa não identificada.");

    // Insere a nova sessão amarrada estritamente à empresa logada
    const { error } = await supabase
      .from("cash_sessions")
      .insert({ 
        opening_amount: num(opening), 
        status: "open",
        company_id: companyId // <-- Nova amarração de segurança!
      });

    if (error) return void toast.error(errMsg(error));
    toast.success("Caixa aberto"); setOpening(""); refresh();
  }

  async function movement(kind: "sangria" | "suprimento") {
    if (num(mvAmount) <= 0) return void toast.error("Informe um valor");
    const { error } = await supabase.from("cash_movements").insert({ session_id: session!.id, kind, amount: num(mvAmount), reason: mvReason || null });
    if (error) return void toast.error(errMsg(error));
    toast.success(kind === "sangria" ? "Sangria registrada" : "Suprimento registrado");
    setMvAmount(""); setMvReason(""); refresh();
  }

  async function close() {
    if (!counted) return void toast.error("Informe o valor contado em dinheiro");
    if (!confirm("Confirmar fechamento do caixa?")) return;
    
    // CORREÇÃO: Altera o status para 'closed', garantindo que o filtro remova essa sessão da tela ativa
    const { error } = await supabase.from("cash_sessions")
      .update({ 
        closed_at: new Date().toISOString(), 
        status: "closed",
        counted_amount: num(counted), 
        expected_amount: sum?.expectedCash ?? 0 
      })
      .eq("id", session!.id);
      
    if (error) return void toast.error(errMsg(error));
    
    const diff = num(counted) - (sum?.expectedCash ?? 0);
    toast.success(`Caixa fechado. Diferença: ${brl(diff)}`); 
    setCounted(""); 
    refresh();
  }

  if (isLoading) return null;

  if (!session) {
    return (
      <div className="mx-auto max-w-md space-y-4 rounded-xl border bg-card p-6">
        <h1 className="text-3xl font-bold uppercase">Abrir caixa</h1>
        <label className="text-sm text-muted-foreground">Fundo de troco (R\$)</label>
        <Input inputMode="decimal" value={opening} onChange={(e) => setOpening(e.target.value)} placeholder="0,00" className="h-12 text-xl" />
        <Button size="lg" className="w-full" onClick={open}>Abrir caixa</Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-4xl font-bold uppercase">Caixa aberto</h1>
        <p className="text-muted-foreground">Desde {dateTime(session.opened_at)} · Fundo {brl(session.opening_amount)}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Object.entries(sum?.byMethod ?? {}).map(([k, v]) => (
          <div key={k} className="rounded-lg border bg-card p-4">
            <div className="text-sm text-muted-foreground">{paymentLabel[k]}</div>
            <div className="font-display text-2xl font-bold">{brl(v)}</div>
          </div>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3 rounded-xl border bg-card p-5">
          <h2 className="text-2xl font-bold uppercase">Resumo</h2>
          <Line l="Vendas concluídas" r={String(sum?.count ?? 0)} />
          <Line l="Faturamento" r={brl(sum?.total)} />
          <Line l="Suprimentos" r={brl(sum?.sup)} />
          <Line l="Sangrias" r={`-${brl(sum?.san)}`} />
          <Line l="Dinheiro esperado na gaveta" r={brl(sum?.expectedCash)} strong />
        </div>
        <div className="space-y-3 rounded-xl border bg-card p-5">
          <h2 className="text-2xl font-bold uppercase">Sangria / Suprimento</h2>
          <Input inputMode="decimal" placeholder="Valor (R\$)" value={mvAmount} onChange={(e) => setMvAmount(e.target.value)} />
          <Input placeholder="Motivo (opcional)" value={mvReason} onChange={(e) => setMvReason(e.target.value)} />
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={() => movement("sangria")}>Sangria</Button>
            <Button variant="secondary" className="flex-1" onClick={() => movement("suprimento")}>Suprimento</Button>
          </div>
          <div className="max-h-40 space-y-1 overflow-auto text-sm">
            {sum?.movs.map((m) => (
              <div key={m.id} className="flex justify-between text-muted-foreground">
                <span>{dateTime(m.created_at)} · {m.kind} {m.reason ? `— ${m.reason}` : ""}</span>
                <span>{brl(m.amount)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="max-w-md space-y-3 rounded-xl border border-primary/40 bg-card p-5">
        <h2 className="text-2xl font-bold uppercase">Fechar caixa</h2>
        <Input inputMode="decimal" placeholder="Dinheiro contado na gaveta (R\$)" value={counted} onChange={(e) => setCounted(e.target.value)} />
        {counted && <Line l="Diferença" r={brl(num(counted) - (sum?.expectedCash ?? 0))} />}
        <Button variant="destructive" className="w-full" onClick={close}>Fechar caixa</Button>
      </div>
    </div>
  );
}

const Line = ({ l, r, strong }: { l: string; r: string; strong?: boolean }) => (
  <div className={`flex justify-between ${strong ? "border-t pt-2 text-lg font-bold text-primary" : ""}`}><span>{l}</span><span>{r}</span></div>
);