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
  // Campos dinâmicos do cliente vindos do formulário de finalização
  customer_name?: string;
  customer_address?: string;
  customer_phone?: string;
};

const Row = ({ l, r, bold }: { l: string; r: string; bold?: boolean }) => (
  <div style={{ display: "flex", justifyContent: "space-between", fontWeight: bold ? 700 : 400, margin: "2px 0" }}>
    <span>{l}</span><span>{r}</span>
  </div>
);
const Hr = () => <div style={{ borderTop: "1px dashed #000", margin: "6px 0" }} />;

export function Receipt({ data }: { data: ReceiptData | null }) {
  if (!data) return null;

  // Busca do nome dinâmico da empresa ativa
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
    <div className="receipt-print" style={{ color: "#000", fontFamily: "monospace", fontSize: "12px", width: "100%", maxWidth: "80mm", padding: "0 2px" }}>
      
      {/* 1. NOME MANTER MESTRE */}
      <div style={{ textAlign: "center", fontWeight: 700, fontSize: "15px", textTransform: "uppercase", letterSpacing: "0.5px" }}>
        {company?.name || "BAR DO NALDO"}
      </div>
      
      {/* 2. LINHA DO TELEFONE FIXO COM SÍMBOLO */}
      <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: "4px", fontSize: "11px", margin: "3px 0 2px 0" }}>
        <span>📞</span> <span>4181-8377</span>
      </div>
      
      {/* 3. LINHA DO PIX + NÚMERO CELULAR + WHATSAPP */}
      <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: "5px", fontSize: "11px", margin: "2px 0 4px 0" }}>
        {/* Ícone Pix em Vetor Puro */}
        <svg viewBox="0 0 100 100" style={{ width: "14px", height: "14px" }}>
          <path d="M50 5L95 50L50 95L5 50L50 5Z" fill="none" stroke="#000" strokeWidth="8"/>
          <path d="M50 25L75 50L50 75L25 50L50 25Z" fill="#000"/>
        </svg>
        <span style={{ fontWeight: 700 }}>Pix:</span>
        <span>98580-9651</span>
        {/* Ícone WhatsApp em Vetor Puro */}
        <svg viewBox="0 0 24 24" style={{ width: "13px", height: "13px" }}>
          <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946C.003 5.324 5.328 0 11.822 0c3.148.012 6.107 1.242 8.33 3.465 2.223 2.223 3.453 5.181 3.447 8.328-.013 6.497-5.338 11.821-11.83 11.821-1.999-.001-3.963-.51-5.702-1.48L0 24zm6.59-4.846c1.63.967 3.23 1.462 4.88 1.463 5.342 0 9.69-4.343 9.695-9.685.003-2.587-1.002-5.02-2.834-6.855-1.83-1.834-4.26-2.839-6.848-2.84-5.348 0-9.695 4.345-9.7 9.69-.001 1.737.463 3.431 1.346 4.93L1.93 21.03l4.717-1.876z" fill="#000"/>
        </svg>
      </div>

      {/* 4. LINHA DO ENDEREÇO (RUA E NÚMERO) */}
      <div style={{ textAlign: "center", fontSize: "11px", textTransform: "uppercase" }}>
        RUA FLORA RICA, 63
      </div>

      {/* 5. LINHA DA CIDADE ISOLADA */}
      <div style={{ textAlign: "center", fontSize: "11px", textTransform: "uppercase", fontWeight: 700, margin: "1px 0 3px 0" }}>
        ARISTON / CARAPICUIBA
      </div>

      <div style={{ textAlign: "center", fontSize: "10px", color: "#333" }}>Cupom não fiscal</div>
      <div style={{ textAlign: "center", fontSize: "11px" }}>{dateTime(data.created_at)} · Venda #{data.number}</div>
      
      <Hr />
      
      {/* SEÇÃO DINÂMICA DE CLIENTE: SÓ MOSTRA SE FOR PREENCHIDO */}
      <div style={{ fontSize: "11px", lineHeight: "1.4" }}>
        {data.customer_name && data.customer_name.trim() !== "" && (
          <div><strong>Cliente:</strong> <span style={{ textTransform: "uppercase" }}>{data.customer_name}</span></div>
        )}
        {data.customer_address && data.customer_address.trim() !== "" && (
          <div><strong>Endereço:</strong> <span style={{ textTransform: "uppercase" }}>{data.customer_address}</span></div>
        )}
        {data.customer_phone && data.customer_phone.trim() !== "" && (
          <div><strong>Tel/Cel:</strong> {data.customer_phone}</div>
        )}
      </div>

      {/* SÓ ADICIONA UMA LINHA TRACEJADA SE TIVER ALGUM DADO DE CLIENTE EXIBIDO */}
      {(data.customer_name?.trim() || data.customer_address?.trim() || data.customer_phone?.trim()) && <Hr />}

      {/* LISTAGEM DE PRODUTOS FORMATO ORIGINAL (IMAGEM 2 E 3) */}
      {data.items.map((it, i) => (
        <div key={i} style={{ fontSize: "11px", margin: "5px 0" }}>
          <div style={{ textTransform: "uppercase", fontWeight: 500 }}>{it.name}</div>
          <Row l={`  ${it.qty} x ${brl(it.unit)}`} r={brl(it.total)} />
        </div>
      ))}
      
      <Hr />
      
      {/* TOTAIS EXATOS CONFORME PADRÃO EXIGIDO */}
      <Row l="Subtotal" r={brl(data.subtotal)} />
      {data.discount > 0 && <Row l="Desconto" r={`-${brl(data.discount)}`} />}
      <Row l="TOTAL" r={brl(data.total)} bold />
      
      <Hr />
      
      {/* MEIO DE PAGAMENTO E FLUXO DE TROCO */}
      <Row l="Pagamento" r={paymentLabel[data.payment] ?? data.payment} />
      <Row l="Valor pago" r={brl(data.paid)} />
      <Row l="Troco" r={brl(data.change)} />
      
      <Hr />
      
      {/* RODAPÉ PADRÃO DE MERCADO */}
      <div style={{ textAlign: "center", fontSize: "12px", fontWeight: 700, margin: "4px 0 2px 0" }}>
        Obrigado e volte sempre!
      </div>
      <div style={{ textAlign: "center", fontSize: "9px", color: "#444" }}>
        Documento sem valor fiscal
      </div>
    </div>
  );
}