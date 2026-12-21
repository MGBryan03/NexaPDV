import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { brl, dateTime, formatCnpjBR, formatPhoneBR, paymentLabel } from "@/lib/format";
import { fetchReceiptSettings } from "@/repositories/receipt.repository";
import { getPos58Profile, resolvePaperWidth, thermalLayout } from "@/lib/receipt-paper";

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
  <table
    style={{
      width: "100%",
      borderCollapse: "collapse",
      tableLayout: "fixed",
      fontWeight: bold ? 800 : 700,
      fontSize: bold ? "12px" : undefined,
      margin: "2px 0",
    }}
  >
    <tbody>
      <tr>
        <td style={{ width: "45%", textAlign: "left", overflowWrap: "break-word", padding: 0 }}>
          {l}
        </td>
        <td
          style={{
            width: "55%",
            textAlign: "right",
            overflowWrap: "anywhere",
            padding: 0,
          }}
        >
          {r}
        </td>
      </tr>
    </tbody>
  </table>
);
const Hr = () => <div style={{ borderTop: "2px dashed #000", margin: "6px 0" }} />;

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

      const [{ data: comp }, { data: settings }] = await Promise.all([
        supabase.from("companies").select("name").eq("id", profile.company_id).maybeSingle(),
        supabase
          .from("receipt_settings")
          .select(
            "store_name, phone, pix_key, address, city, cnpj, footer_message, paper_width, printer_name",
          )
          .eq("company_id", profile.company_id)
          .maybeSingle(),
      ]);

      return { companyName: comp?.name || null, companyId: profile.company_id, settings };
    },
  });

  const { data: receiptSettings } = useQuery({
    queryKey: ["receipt-settings"],
    enabled: Boolean(data),
    queryFn: fetchReceiptSettings,
  });

  if (!data) return null;

  const effectiveSettings = receiptSettings || {
    company_id: company?.companyId || "",
    paper_width: company?.settings?.paper_width as "58mm" | "80mm" | undefined,
    printer_name: company?.settings?.printer_name,
  };
  const paperWidth = resolvePaperWidth(effectiveSettings);
  const layout = thermalLayout(paperWidth, getPos58Profile(effectiveSettings));

  return (
    <div
      className={`receipt-print receipt-print-${paperWidth === "58mm" ? "58" : "80"}`}
      data-paper-width={paperWidth}
      style={{
        color: "#000",
        background: "#fff",
        fontFamily: "Arial, Helvetica, sans-serif",
        fontSize: layout.fontBase,
        fontWeight: 700,
        lineHeight: 1.35,
        width: layout.contentMm,
        maxWidth: layout.contentMm,
        margin: `0 0 0 ${layout.leftMm}`,
        padding: "2.5mm 1mm",
        WebkitPrintColorAdjust: "exact",
        printColorAdjust: "exact",
        boxSizing: "border-box",
      }}
    >
      {/* Cabeçalho da empresa logada (receipt_settings); sem dado fixo
          de nenhum cliente — campo vazio simplesmente não imprime. */}
      <div
        style={{
          textAlign: "center",
          fontWeight: 700,
          fontSize: "12px",
          overflowWrap: "break-word",
          textTransform: "uppercase",
          letterSpacing: "0",
        }}
      >
        {company?.settings?.store_name || company?.companyName || "NEXAPDV"}
      </div>
      {company?.settings?.cnpj && (
        <div style={{ textAlign: "center", fontSize: "10px" }}>
          CNPJ {formatCnpjBR(company.settings.cnpj)}
        </div>
      )}
      {company?.settings?.phone && (
        <div style={{ textAlign: "center", fontSize: "10px", margin: "3px 0 2px 0" }}>
          Tel/WhatsApp: {formatPhoneBR(company.settings.phone)}
        </div>
      )}
      {company?.settings?.pix_key && (
        <div style={{ textAlign: "center", fontSize: "10px", margin: "2px 0 4px 0" }}>
          <span style={{ fontWeight: 700 }}>Pix:</span> {company.settings.pix_key}
        </div>
      )}
      {company?.settings?.address && (
        <div style={{ textAlign: "center", fontSize: "10px", textTransform: "uppercase" }}>
          {company.settings.address}
        </div>
      )}
      {company?.settings?.city && (
        <div
          style={{
            textAlign: "center",
            fontSize: "10px",
            textTransform: "uppercase",
            fontWeight: 700,
            margin: "1px 0 3px 0",
          }}
        >
          {company.settings.city}
        </div>
      )}

      <div style={{ textAlign: "center", fontSize: "9px", color: "#000" }}>Cupom não fiscal</div>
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
        style={{
          textAlign: "center",
          fontSize: "10px",
          fontWeight: 700,
          margin: "4px 0 2px 0",
        }}
      >
        {company?.settings?.footer_message || "Obrigado e volte sempre!"}
      </div>
      <div style={{ textAlign: "center", fontSize: "9px", color: "#000" }}>
        Documento sem valor fiscal
      </div>
    </div>
  );
}
