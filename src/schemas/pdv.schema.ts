import { z } from "zod";

export const paymentMethodSchema = z.enum(["dinheiro", "pix", "debito", "credito"], {
  errorMap: () => ({ message: "Forma de pagamento inválida." }),
});

export const finalizeSaleSchema = z
  .object({
    items: z
      .array(
        z.object({
          product_id: z.string().uuid("Produto inválido."),
          quantity: z.number().int().positive("Quantidade deve ser maior que zero."),
        }),
      )
      .min(1, "O carrinho está vazio."),
    payment: paymentMethodSchema,
    amountPaid: z.number().min(0, "Valor recebido inválido."),
    discount: z.number().min(0, "Desconto não pode ser negativo."),
    total: z.number().min(0, "Total inválido."),
    customerName: z.string().max(120).optional().default(""),
    customerAddress: z.string().max(200).optional().default(""),
    customerPhone: z.string().max(40).optional().default(""),
  })
  .refine((data) => data.payment !== "dinheiro" || data.amountPaid >= data.total, {
    message: "Valor recebido em dinheiro é menor que o total da venda.",
    path: ["amountPaid"],
  });

export const processRefundSchema = z
  .object({
    saleId: z.string().uuid("Venda inválida."),
    mode: z.enum(["integral", "parcial"]),
    reason: z
      .string()
      .trim()
      .min(3, "Informe o motivo do cancelamento/estorno (mínimo 3 caracteres)."),
    managerPin: z
      .string()
      .trim()
      .regex(/^\d{4,8}$/, "Digite um PIN numérico válido do gerente (4 a 8 dígitos)."),
    returnToStock: z.boolean(),
    items: z
      .array(
        z.object({
          sale_item_id: z.string().uuid(),
          quantity: z.number().int().positive(),
        }),
      )
      .nullable(),
  })
  .refine((data) => data.mode === "integral" || (data.items !== null && data.items.length > 0), {
    message: "Selecione pelo menos 1 item para o estorno parcial.",
    path: ["items"],
  });

export const managerPinSchema = z.object({
  newPin: z
    .string()
    .trim()
    .regex(/^\d{4,8}$/, "O PIN do gerente deve ter entre 4 e 8 números."),
  email: z.string().trim().email("Informe um e-mail válido."),
  password: z.string().min(6, "Informe sua senha de acesso."),
});
