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
  customer_name?: string;
  customer_address?: string;
  customer_phone?: string;
};

const Row = ({ l, r, bold }: { l: string; r: string; bold?: boolean }) => (
  <div
    style={{
      display: "flex",
      justifyContent: "space-between",
      fontWeight: bold ? 700 : 400,
      margin: "2px 0",
    }}
  >
    <span>{l}</span>
    <span>{r}</span>
  </div>
);
const Hr = () => <div style={{ borderTop: "1px dashed #000", margin: "6px 0" }} />;

export function Receipt({ data }: { data: ReceiptData | null }) {
  const { data: company } = useQuery({
    queryKey: ["current-company-receipt"],
    enabled: Boolean(data),
    queryFn: async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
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
    },
  });

  if (!data) return null;

  return (
    /* 
      👉 AQUI ESTÁ O SEGREDO: 
      - Mudamos a largura máxima para 54mm (padrão físico da POS58)
      - Adicionamos padding-left de 14px para empurrar o texto e não comer mais letras do lado esquerdo!
    */
    <div
      className="receipt-print"
      style={{
        color: "#000",
        fontFamily: "monospace",
        fontSize: "11px",
        width: "100%",
        maxWidth: "54mm",
        paddingLeft: "14px",
        paddingRight: "4px",
        boxSizing: "border-box",
      }}
    >
      {/* 1. NOME MESTRE */}
      <div
        style={{
          textAlign: "center",
          fontWeight: 700,
          fontSize: "13px",
          textTransform: "uppercase",
          letterSpacing: "0.5px",
        }}
      >
        {company?.name || "NEXAPDV"}
      </div>

      {/* 2. LINHA DO TELEFONE FIXO COM SÍMBOLO */}
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          gap: "4px",
          fontSize: "10px",
          margin: "3px 0 2px 0",
        }}
      >
        <span>📞</span> <span>4181-8377</span>
      </div>

      {/* 3. LINHA DO PIX + CELULAR + WHATSAPP */}
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          gap: "4px",
          fontSize: "10px",
          margin: "2px 0 4px 0",
        }}
      >
        <span>❖</span> <span style={{ fontWeight: 700 }}>Pix:</span>
        <span>98580-9651</span>
        <span style={{ marginLeft: "2px" }}>💬</span>
      </div>

      {/* 4. LINHA DO ENDEREÇO */}
      <div style={{ textAlign: "center", fontSize: "10px", textTransform: "uppercase" }}>
        RUA FLORA RICA, 63
      </div>

      {/* 5. LINHA DA CIDADE ISOLADA */}
      <div
        style={{
          textAlign: "center",
          fontSize: "10px",
          textTransform: "uppercase",
          fontWeight: 700,
          margin: "1px 0 3px 0",
        }}
      >
        ARISTON / CARAPICUIBA
      </div>

      <div style={{ textAlign: "center", fontSize: "9px", color: "#333" }}>Cupom não fiscal</div>
      <div style={{ textAlign: "center", fontSize: "10px" }}>{dateTime(data.created_at)}</div>
      <div style={{ textAlign: "center", fontSize: "10px", fontWeight: 700 }}>
        Venda #{data.number}
      </div>

      <Hr />

      {/* SEÇÃO DINÂMICA DE CLIENTE */}
      <div style={{ fontSize: "10px", lineHeight: "1.4" }}>
        {data.customer_name && data.customer_name.trim() !== "" && (
          <div>
            <strong>Cliente:</strong>{" "}
            <span style={{ textTransform: "uppercase" }}>{data.customer_name}</span>
          </div>
        )}
        {data.customer_address && data.customer_address.trim() !== "" && (
          <div>
            <strong>Endereço:</strong>{" "}
            <span style={{ textTransform: "uppercase" }}>{data.customer_address}</span>
          </div>
        )}
        {data.customer_phone && data.customer_phone.trim() !== "" && (
          <div>
            <strong>Tel/Cel:</strong> {data.customer_phone}
          </div>
        )}
      </div>

      {(data.customer_name?.trim() ||
        data.customer_address?.trim() ||
        data.customer_phone?.trim()) && <Hr />}

      {/* LISTAGEM DE PRODUTOS */}
      {data.items.map((it, i) => (
        <div key={i} style={{ fontSize: "10px", margin: "5px 0" }}>
          <div style={{ textTransform: "uppercase", fontWeight: 700 }}>{it.name}</div>
          <Row l={`  ${it.qty} x ${brl(it.unit)}`} r={brl(it.total)} />
        </div>
      ))}

      <Hr />

      {/* TOTAIS */}
      <Row l="Subtotal" r={brl(data.subtotal)} />
      {data.discount > 0 && <Row l="Desconto" r={`-${brl(data.discount)}`} />}
      <Row l="TOTAL" r={brl(data.total)} bold />

      <Hr />

      {/* MEIO DE PAGAMENTO */}
      <Row l="Pagamento" r={paymentLabel[data.payment] ?? data.payment} />
      <Row l="Valor pago" r={brl(data.paid)} />
      <Row l="Troco" r={brl(data.change)} />

      <Hr />

      {/* RODAPÉ */}
      <div
        style={{ textAlign: "center", fontSize: "11px", fontWeight: 700, margin: "4px 0 2px 0" }}
      >
        Obrigado e volte sempre!
      </div>
      <div style={{ textAlign: "center", fontSize: "9px", color: "#444" }}>
        Documento sem valor fiscal
      </div>
    </div>
  );
}
