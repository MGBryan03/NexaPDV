import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { brl, dateTime, paymentLabel } from "@/lib/format";

export type ReceiptData = {
  number: number;
  created_at: string;
  items: { name: string; qty: number; unit: number; total: number }[];
  subtotal: number;
  discount: number;
  total: number;
  payment: string;
  paid: number;
  change: number;
};

const Row = ({ l, r, bold }: { l: string; r: string; bold?: boolean }) => (
  <div style={{ display: "flex", justifyContent: "space-between", fontWeight: bold ? 700 : 400 }}>
    <span>{l}</span><span>{r}</span>
  </div>
);
const Hr = () => <div style={{ borderTop: "1px dashed #000", margin: "4px 0" }} />;

export function Receipt({ data }: { data: ReceiptData | null }) {
  if (!data) return null;

  // BUSCA EM TEMPO REAL: Puxa o nome da empresa ativa direto do Supabase
  const { data: company } = useQuery({
    queryKey: ["current-company-receipt"],
    queryFn: async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) return null;
      
      const { data: profile } = await supabase
        .from("user_profiles")
        .select("company_id")
        .eq("id", session.user.id)
        .maybeSingle();
        
      if (!profile?.company_id) return null;
      
      const { data: comp } = await supabase
        .from("companies")
        .select("name")
        .eq("id", profile.company_id)
        .maybeSingle();
        
      return comp;
    }
  });

  return (
    <div className="receipt-print">
      {/* CORREÇÃO DO CUPOM: Exibe o nome dinâmico da loja cadastrada ou o nome NexaPDV por segurança */}
      <div style={{ textAlign: "center", fontWeight: 700, fontSize: 14, textTransform: "uppercase" }}>
        {company?.name || "NexaPDV"}
      </div>
      <div style={{ textAlign: "center" }}>Cupom não fiscal</div>
      <div style={{ textAlign: "center" }}>{dateTime(data.created_at)} · Venda #{data.number}</div>
      <Hr />
      {data.items.map((it, i) => (
        <div key={i}>
          <div>{it.name}</div>
          <Row l={`  ${it.qty} x ${brl(it.unit)}`} r={brl(it.total)} />
        </div>
      ))}
      <Hr />
      <Row l="Subtotal" r={brl(data.subtotal)} />
      {data.discount > 0 && <Row l="Desconto" r={`-${brl(data.discount)}`} />}
      <Row l="TOTAL" r={brl(data.total)} bold />
      <Hr />
      <Row l="Pagamento" r={paymentLabel[data.payment] ?? data.payment} />
      <Row l="Valor pago" r={brl(data.paid)} />
      <Row l="Troco" r={brl(data.change)} />
      <Hr />
      <div style={{ textAlign: "center" }}>Obrigado e volte sempre!</div>
      <div style={{ textAlign: "center", fontSize: 9 }}>Documento sem valor fiscal</div>
    </div>
  );
}