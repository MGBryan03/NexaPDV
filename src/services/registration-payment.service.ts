import { supabase } from "@/integrations/supabase/client";

export interface RegistrationPayment {
  company_id: string;
  company_name: string;
  registration_status: string;
  rejection_reason: string | null;
  plan_code: string;
  plan_name: string;
  setup_fee: number;
  monthly_price: number;
  total: number;
  invoice_id: string | null;
  invoice_status: string | null;
  due_date: string | null;
  customer_note: string | null;
  proof_file_name: string | null;
  proof_submitted_at: string | null;
  payment_state: "awaiting_payment" | "awaiting_review" | "paid" | "approved" | "rejected";
  pix_key: string;
  pix_key_type: string;
  receiver_name: string;
  receiver_city: string;
  bank_name: string;
  support_whatsapp: string;
}

export async function getMyRegistrationPayment(): Promise<RegistrationPayment> {
  const { data, error } = await supabase.rpc("get_my_registration_payment");
  if (error) throw new Error(error.message);
  return data as unknown as RegistrationPayment;
}

export async function submitRegistrationProof(params: {
  payment: RegistrationPayment;
  file: File;
  note?: string;
}): Promise<void> {
  const { payment, file } = params;
  if (!payment.invoice_id) throw new Error("Fatura de ativação não encontrada.");
  if (file.size > 10 * 1024 * 1024) throw new Error("Comprovante maior que 10 MB.");
  if (!["application/pdf", "image/png", "image/jpeg", "image/webp"].includes(file.type))
    throw new Error("Envie o comprovante em PDF, PNG, JPG ou WebP.");
  const safeName = file.name.replace(/[^\w.-]+/g, "_").slice(-80) || "comprovante";
  const path = `${payment.company_id}/${payment.invoice_id}/${Date.now()}-${safeName}`;
  const { error: upErr } = await supabase.storage
    .from("payment-proofs")
    .upload(path, file, { contentType: file.type || undefined, upsert: false });
  if (upErr)
    throw new Error(
      "Não foi possível enviar o comprovante agora. Confira o arquivo e tente novamente; se persistir, fale com o suporte NexaPDV.",
    );
  const { error } = await supabase.rpc("submit_registration_payment_proof", {
    _invoice_id: payment.invoice_id,
    _proof_path: path,
    _file_name: file.name,
    _note: params.note?.trim() || undefined,
  });
  if (error) {
    await supabase.storage
      .from("payment-proofs")
      .remove([path])
      .catch(() => undefined);
    throw new Error(error.message);
  }
}

export async function getProofSignedUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from("payment-proofs").createSignedUrl(path, 300);
  if (error) throw new Error(error.message);
  return data.signedUrl;
}
