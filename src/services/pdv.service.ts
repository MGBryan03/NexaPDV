import { finalizeSaleRpc } from "@/repositories/pdv.repository";
import { finalizeSaleSchema } from "@/schemas/pdv.schema";
import { roundMoney } from "@/utils/format";
import { availableStock } from "@/lib/stock-rules";
import type { FinalizeSaleResult, PaymentMethod, Product } from "@/types/database";
import type { ReceiptData } from "@/components/Receipt";

export interface CartItem {
  id: string;
  name: string;
  price: number;
  qty: number;
  stock: number;
  /** Variação vendida (38.5): baixa o saldo da variação e o físico do pai. */
  variant_id?: string | null;
  variant_name?: string | null;
}

/** Identidade da linha do carrinho: produto + variação. */
export function cartItemKey(item: Pick<CartItem, "id" | "variant_id">): string {
  return `${item.id}:${item.variant_id || ""}`;
}

export function parseCurrencyInput(raw: string): number {
  // Formato pt-BR com milhar ("1.234,56"): ponto é milhar, vírgula é decimal.
  const text = String(raw || "").trim();
  const normalized = Number(text.includes(",") ? text.replace(/\./g, "").replace(",", ".") : text);
  return Number.isFinite(normalized) ? roundMoney(normalized) : 0;
}

export function calculateCartTotals(
  cart: CartItem[],
  rawDiscount: string,
  method: PaymentMethod,
  rawPaid: string,
) {
  const subtotal = roundMoney(cart.reduce((acc, item) => acc + item.price * item.qty, 0));
  const parsedDiscount = parseCurrencyInput(rawDiscount);
  const discount = roundMoney(Math.min(Math.max(parsedDiscount, 0), subtotal));
  const total = roundMoney(subtotal - discount);
  const amountPaid = method === "dinheiro" ? parseCurrencyInput(rawPaid) : total;
  const change = roundMoney(Math.max(amountPaid - total, 0));

  return { subtotal, discount, total, amountPaid, change };
}

export function addProductToCart(
  cart: CartItem[],
  product: Product,
  variant?: { id: string; name: string; price?: number | null; stock: number } | null,
): CartItem[] {
  const key = cartItemKey({ id: product.id, variant_id: variant?.id ?? null });
  const existing = cart.find((item) => cartItemKey(item) === key);
  const nextQty = (existing?.qty ?? 0) + 1;
  // 38.3: o PDV vende contra o disponível (físico - reservado - avariado),
  // nunca contra o físico puro — reserva online não é consumida no balcão.
  const available = variant
    ? Number(variant.stock || 0)
    : availableStock({
        physical: Number(product.stock || 0),
        reserved: Number(product.reserved_stock || 0),
        damaged: Number(product.damaged_stock || 0),
      });

  if (nextQty > available) {
    throw new Error(`Estoque insuficiente: ${product.name} (${available} un disponíveis)`);
  }

  if (existing) {
    return cart.map((item) => (cartItemKey(item) === key ? { ...item, qty: nextQty } : item));
  }

  return [
    ...cart,
    {
      id: product.id,
      name: variant ? `${product.name} — ${variant.name}` : product.name,
      price: variant?.price != null ? Number(variant.price) : Number(product.price),
      qty: 1,
      stock: available,
      variant_id: variant?.id ?? null,
      variant_name: variant?.name ?? null,
    },
  ];
}

export function updateCartItemQty(
  cart: CartItem[],
  productIdOrKey: string,
  nextQty: number,
): CartItem[] {
  return cart.flatMap((item) => {
    if (cartItemKey(item) !== productIdOrKey && item.id !== productIdOrKey) return [item];
    if (item.variant_id && item.id === productIdOrKey) return [item];
    // Quantidade não finita (NaN de input vazio/inválido) remove a linha,
    // como zero — nunca grava NaN no carrinho.
    if (!Number.isFinite(nextQty) || nextQty <= 0) return [];
    if (nextQty > item.stock) {
      throw new Error(`Estoque insuficiente (${item.stock} un disponíveis)`);
    }
    return [{ ...item, qty: nextQty }];
  });
}

export async function checkoutSale(params: {
  cart: CartItem[];
  payment: PaymentMethod;
  amountPaid: number;
  discount: number;
  total: number;
  idempotencyKey: string;
  customerName: string;
  customerAddress: string;
  customerPhone: string;
}): Promise<FinalizeSaleResult> {
  const items = params.cart.map((item) => ({
    product_id: item.id,
    quantity: item.qty,
  }));

  const validated = finalizeSaleSchema.parse({
    items,
    payment: params.payment,
    amountPaid: params.amountPaid,
    discount: params.discount,
    total: params.total,
    customerName: params.customerName,
    customerAddress: params.customerAddress,
    customerPhone: params.customerPhone,
  });

  return await finalizeSaleRpc({
    items: validated.items,
    payment: validated.payment,
    amountPaid: validated.amountPaid,
    discount: validated.discount,
    idempotencyKey: params.idempotencyKey || crypto.randomUUID(),
    customerName: validated.customerName,
    customerAddress: validated.customerAddress,
    customerPhone: validated.customerPhone,
  });
}

export function buildPdvReceipt(params: {
  saleInfo: FinalizeSaleResult;
  items: CartItem[];
  subtotal: number;
  discount: number;
  total: number;
  payment: PaymentMethod;
  amountPaid: number;
  change: number;
  customerName: string;
  customerAddress: string;
  customerPhone: string;
}): ReceiptData {
  return {
    number: params.saleInfo.number ?? 0,
    created_at: params.saleInfo.created_at ?? new Date().toISOString(),
    items: params.items.map((i) => ({
      name: i.name,
      qty: i.qty,
      unit: i.price,
      total: roundMoney(i.price * i.qty),
    })),
    subtotal: params.subtotal,
    discount: params.discount,
    total: params.total,
    payment: params.payment,
    paid: params.amountPaid || params.total,
    change: params.change,
    customer_name: params.customerName,
    customer_address: params.customerAddress,
    customer_phone: params.customerPhone,
  };
}
