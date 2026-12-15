import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";
import { assertFeatureAccess } from "@/lib/feature-guard";
import {
  remainingToReceive,
  validatePurchaseReturn,
  validateReceipt,
  type PurchaseOrderStatus,
  type ReceiptLineInput,
} from "@/lib/purchasing-rules";

export type { PurchaseOrderStatus, ReceiptLineInput };

export interface SupplierRecord {
  id: string;
  company_id: string;
  name: string;
  trade_name: string | null;
  cnpj: string | null;
  phone: string | null;
  email: string | null;
  contact_name: string | null;
  category: string | null;
  payment_terms: string | null;
  notes: string | null;
  active: boolean;
  created_at: string;
}

export interface PurchaseOrderItemRecord {
  id: string;
  purchase_order_id: string;
  product_id: string;
  product_name: string;
  quantity: number;
  received_quantity: number;
  returned_quantity: number;
  unit_cost: number;
}

export interface PurchaseOrderRecord {
  id: string;
  company_id: string;
  order_number: number;
  supplier_id: string | null;
  supplier_name: string;
  status: PurchaseOrderStatus;
  invoice_number: string | null;
  invoice_key: string | null;
  total_amount: number;
  received_amount: number;
  due_date: string | null;
  notes: string | null;
  approved_by: string | null;
  approved_at: string | null;
  cancelled_by: string | null;
  cancelled_at: string | null;
  cancellation_reason: string | null;
  received_at: string | null;
  created_at: string;
  items?: PurchaseOrderItemRecord[];
}

export interface SupplierPayableRecord {
  id: string;
  purchase_order_id: string | null;
  purchase_receipt_id: string | null;
  supplier_name: string;
  document_number: string | null;
  description: string | null;
  amount: number;
  due_date: string | null;
  paid: boolean;
  paid_at: string | null;
  created_at: string;
}

export interface ReplenishmentSuggestion {
  product_id: string;
  name: string;
  category: string;
  current_stock: number;
  min_stock: number;
  sold_last_30d: number;
  suggested_qty: number;
  last_cost: number;
  best_supplier: string | null;
  best_cost: number | null;
}

export interface CostComparisonRow {
  product_id: string;
  product_name: string;
  current_avg_cost: number;
  min_cost: number;
  max_cost: number;
  last_cost: number;
  best_supplier: string;
  purchases_count: number;
}

export async function listSuppliers(): Promise<SupplierRecord[]> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const { data, error } = await supabase
    .from("suppliers")
    .select("*")
    .eq("company_id", companyId)
    .order("name", { ascending: true });

  if (error) throw error;
  return (data || []) as SupplierRecord[];
}

export async function upsertSupplier(payload: Partial<SupplierRecord> & { name: string }) {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const clean = {
    company_id: companyId,
    name: payload.name.trim(),
    trade_name: payload.trade_name?.trim() || null,
    cnpj: payload.cnpj?.trim() || null,
    phone: payload.phone?.trim() || null,
    email: payload.email?.trim() || null,
    contact_name: payload.contact_name?.trim() || null,
    category: payload.category?.trim() || null,
    payment_terms: payload.payment_terms?.trim() || null,
    notes: payload.notes?.trim() || null,
    active: payload.active ?? true,
  };

  if (payload.id) {
    const { error } = await supabase
      .from("suppliers")
      .update(clean)
      .eq("id", payload.id)
      .eq("company_id", companyId);
    if (error) throw error;
    return;
  }

  const { error } = await supabase.from("suppliers").insert(clean);
  if (error) throw error;
}
export async function listPurchaseOrders(): Promise<PurchaseOrderRecord[]> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const [ordersRes, itemsRes] = await Promise.all([
    supabase
      .from("purchase_orders")
      .select("*")
      .eq("company_id", companyId)
      .order("created_at", { ascending: false }),
    supabase.from("purchase_order_items").select("*").eq("company_id", companyId),
  ]);

  if (ordersRes.error) throw ordersRes.error;
  const itemsByOrder = new Map<string, PurchaseOrderItemRecord[]>();
  for (const it of (itemsRes.data || []) as PurchaseOrderItemRecord[]) {
    const arr = itemsByOrder.get(it.purchase_order_id) || [];
    arr.push({
      ...it,
      quantity: Number(it.quantity || 0),
      received_quantity: Number(it.received_quantity || 0),
      returned_quantity: Number(it.returned_quantity || 0),
      unit_cost: Number(it.unit_cost || 0),
    });
    itemsByOrder.set(it.purchase_order_id, arr);
  }

  return ((ordersRes.data || []) as PurchaseOrderRecord[]).map((o) => ({
    ...o,
    total_amount: Number(o.total_amount || 0),
    received_amount: Number(o.received_amount || 0),
    items: itemsByOrder.get(o.id) || [],
  }));
}

export interface PurchaseOrderTxResult {
  ok: boolean;
  idempotent_replay?: boolean;
  order_id: string;
  order_number?: number;
  status: PurchaseOrderStatus;
  total_amount?: number;
  received_amount?: number;
}

export interface ReceivePurchaseResult {
  ok: boolean;
  idempotent_replay: boolean;
  receipt_id: string;
  order_id: string;
  status: PurchaseOrderStatus;
  total_received: number;
  payable_id: string | null;
}

export interface PurchaseReturnResult {
  ok: boolean;
  idempotent_replay: boolean;
  return_id: string;
  order_id: string;
  status: PurchaseOrderStatus;
  credit_amount: number;
  applied_credit_amount: number;
  unapplied_credit_amount: number;
}

/**
 * Cria o pedido como intenção (status "draft"): não movimenta estoque nem
 * gera obrigação. A aquisição só é autorizada em `approvePurchaseOrder` e a
 * entrada de estoque só acontece no recebimento efetivo (38.7).
 */
export async function createPurchaseOrder(params: {
  supplier_id?: string | null;
  supplier_name: string;
  invoice_number?: string;
  invoice_key?: string;
  due_date?: string | null;
  notes?: string;
  items: Array<{ product_id: string; product_name: string; quantity: number; unit_cost: number }>;
}): Promise<PurchaseOrderTxResult> {
  await assertFeatureAccess("compras");
  if (!params.items.length) throw new Error("Adicione pelo menos 1 produto ao pedido.");

  const { data, error } = await supabase.rpc("create_purchase_order_tx", {
    p_supplier_name: params.supplier_name.trim(),
    p_items: params.items.map((it) => ({
      product_id: it.product_id,
      quantity: Number(it.quantity),
      unit_cost: Number(it.unit_cost),
    })),
    p_supplier_id: params.supplier_id || undefined,
    p_invoice_number: params.invoice_number?.trim() || undefined,
    p_invoice_key: params.invoice_key?.trim() || undefined,
    p_due_date: params.due_date || undefined,
    p_notes: params.notes?.trim() || undefined,
  });
  if (error) throw new Error(error.message);
  return data as unknown as PurchaseOrderTxResult;
}

/** Aprova o pedido (draft → ordered), autorizando a aquisição. */
export async function approvePurchaseOrder(orderId: string): Promise<PurchaseOrderTxResult> {
  await assertFeatureAccess("compras");
  const { data, error } = await supabase.rpc("approve_purchase_order_tx", {
    p_purchase_order_id: orderId,
  });
  if (error) throw new Error(error.message);
  return data as unknown as PurchaseOrderTxResult;
}

/**
 * Cancela o que ainda é reversível: pedido sem recebimento cancela inteiro;
 * parcialmente recebido cancela só o saldo (o que entrou permanece).
 */
export async function cancelPurchaseOrder(
  orderId: string,
  reason: string,
): Promise<PurchaseOrderTxResult> {
  if (!reason.trim()) throw new Error("Informe o motivo do cancelamento do pedido.");
  const { data, error } = await supabase.rpc("cancel_purchase_order_tx", {
    p_purchase_order_id: orderId,
    p_reason: reason.trim(),
  });
  if (error) throw new Error(error.message);
  return data as unknown as PurchaseOrderTxResult;
}

/**
 * Recebe mercadoria pela RPC transacional: entrada de estoque pelo núcleo
 * (custo médio recalculado), registro idempotente em purchase_receipts e
 * conta a pagar pelo valor efetivamente recebido — tudo ou nada.
 *
 * `receiptKey` deve ser gerada uma vez por tentativa de recebimento e
 * reutilizada em retry (ex.: resposta perdida): o banco reconhece a chave e
 * retorna o resultado anterior sem duplicar estoque nem conta a pagar.
 * Sem `items`, recebe o saldo restante de todos os itens.
 */
export async function receivePurchaseOrder(params: {
  order: PurchaseOrderRecord;
  items?: ReceiptLineInput[];
  receiptKey: string;
  invoice_number?: string;
  invoice_key?: string;
  due_date?: string | null;
  divergence_justification?: string;
}): Promise<ReceivePurchaseResult> {
  await assertFeatureAccess("compras");
  const items = params.order.items || [];
  const lines =
    params.items ??
    items
      .map((it) => ({ purchase_order_item_id: it.id, quantity: remainingToReceive(it) }))
      .filter((line) => line.quantity > 0);

  // Falha cedo com a mesma regra/mensagem da RPC; a validação definitiva,
  // com lock e dados atuais do banco, é a da função transacional.
  validateReceipt(params.order.status, items, lines, params.divergence_justification);

  const { data, error } = await supabase.rpc("receive_purchase_order_tx", {
    p_purchase_order_id: params.order.id,
    p_receipt_key: params.receiptKey,
    p_items: lines.map((line) => ({
      purchase_order_item_id: line.purchase_order_item_id,
      quantity: line.quantity,
    })),
    p_invoice_number: params.invoice_number?.trim() || undefined,
    p_invoice_key: params.invoice_key?.trim() || undefined,
    p_due_date: params.due_date || undefined,
    p_divergence_justification: params.divergence_justification?.trim() || undefined,
  });
  if (error) throw new Error(error.message);
  return data as unknown as ReceivePurchaseResult;
}

/**
 * Devolve mercadoria ao fornecedor pela RPC transacional: baixa de estoque
 * pelo núcleo com recálculo do custo médio e crédito aplicado às contas a
 * pagar abertas do pedido (excedente vira crédito registrado do fornecedor).
 * `returnKey` segue a mesma regra de idempotência do recebimento.
 */
export async function registerPurchaseReturn(params: {
  order: PurchaseOrderRecord;
  item: PurchaseOrderItemRecord;
  returnQty: number;
  reason: string;
  returnKey: string;
}): Promise<PurchaseReturnResult> {
  await assertFeatureAccess("compras");
  validatePurchaseReturn(params.item, params.returnQty, params.reason);

  const { data, error } = await supabase.rpc("register_purchase_return_tx", {
    p_purchase_order_id: params.order.id,
    p_purchase_order_item_id: params.item.id,
    p_quantity: Number(params.returnQty),
    p_reason: params.reason.trim(),
    p_return_key: params.returnKey,
  });
  if (error) throw new Error(error.message);
  return data as unknown as PurchaseReturnResult;
}

export async function listSupplierPayables(): Promise<SupplierPayableRecord[]> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const { data, error } = await supabase
    .from("supplier_payables")
    .select("*")
    .eq("company_id", companyId)
    .order("due_date", { ascending: true, nullsFirst: false });

  if (error) throw error;
  return ((data || []) as SupplierPayableRecord[]).map((p) => ({
    ...p,
    amount: Number(p.amount || 0),
  }));
}

export async function markPayableAsPaid(id: string) {
  // Baixa transacional oficial (38.16), mesma do financeiro: sem update
  // direto de paid/paid_at e com modalidade registrada.
  const { error } = await supabase.rpc("settle_supplier_payable_tx", {
    _payable_id: id,
    _payment_method: "transferencia",
    _idempotency_key: `payable-settle:${crypto.randomUUID()}`,
  });
  if (error) throw error;
}

export async function fetchCostComparisonAndSuggestions(): Promise<{
  comparisons: CostComparisonRow[];
  suggestions: ReplenishmentSuggestion[];
}> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const [prodsRes, poItemsRes, ordersRes, salesRes] = await Promise.all([
    supabase
      .from("products")
      .select("id, name, category, stock, min_stock, cost, active")
      .eq("company_id", companyId)
      .eq("active", true),
    supabase.from("purchase_order_items").select("*").eq("company_id", companyId),
    supabase
      .from("purchase_orders")
      .select("id, supplier_name, created_at")
      .eq("company_id", companyId),
    supabase
      .from("sales")
      .select("sale_items(product_id, quantity)")
      .eq("company_id", companyId)
      .eq("status", "completed")
      .gte("created_at", thirtyDaysAgo.toISOString()),
  ]);

  const orderSupplierMap = new Map<string, string>();
  (ordersRes.data || []).forEach((o) => orderSupplierMap.set(o.id, o.supplier_name));

  const prodMap = new Map<
    string,
    { name: string; category: string; stock: number; min_stock: number; cost: number }
  >();
  (prodsRes.data || []).forEach((p) =>
    prodMap.set(p.id, {
      name: p.name,
      category: p.category || "Geral",
      stock: Number(p.stock || 0),
      min_stock: Number(p.min_stock || 0),
      cost: Number(p.cost || 0),
    }),
  );

  // Comparação de custos históricos por produto
  const costAgg = new Map<
    string,
    { min: number; max: number; last: number; bestSupplier: string; count: number }
  >();

  for (const it of poItemsRes.data || []) {
    const cost = Number(it.unit_cost || 0);
    if (cost <= 0) continue;
    const sup = orderSupplierMap.get(it.purchase_order_id) || "Fornecedor";
    const cur = costAgg.get(it.product_id);
    if (!cur) {
      costAgg.set(it.product_id, { min: cost, max: cost, last: cost, bestSupplier: sup, count: 1 });
    } else {
      if (cost < cur.min) {
        cur.min = cost;
        cur.bestSupplier = sup;
      }
      if (cost > cur.max) cur.max = cost;
      cur.last = cost;
      cur.count += 1;
    }
  }

  const comparisons: CostComparisonRow[] = [];
  costAgg.forEach((stats, prodId) => {
    const p = prodMap.get(prodId);
    if (!p) return;
    comparisons.push({
      product_id: prodId,
      product_name: p.name,
      current_avg_cost: p.cost,
      min_cost: stats.min,
      max_cost: stats.max,
      last_cost: stats.last,
      best_supplier: stats.bestSupplier,
      purchases_count: stats.count,
    });
  });

  // Giro de vendas nos últimos 30 dias para sugestão de reposição
  const sold30d = new Map<string, number>();
  for (const s of salesRes.data || []) {
    const items = Array.isArray(s.sale_items) ? s.sale_items : [];
    for (const it of items) {
      sold30d.set(it.product_id, (sold30d.get(it.product_id) || 0) + Number(it.quantity || 0));
    }
  }

  const suggestions: ReplenishmentSuggestion[] = [];
  prodMap.forEach((p, prodId) => {
    const sold = sold30d.get(prodId) || 0;
    const targetStock = Math.max(p.min_stock * 2, Math.ceil(sold * 0.5));
    if (p.stock <= p.min_stock || p.stock < targetStock) {
      const stats = costAgg.get(prodId);
      suggestions.push({
        product_id: prodId,
        name: p.name,
        category: p.category,
        current_stock: p.stock,
        min_stock: p.min_stock,
        sold_last_30d: sold,
        suggested_qty: Math.max(1, targetStock - p.stock),
        last_cost: p.cost,
        best_supplier: stats?.bestSupplier || null,
        best_cost: stats?.min || null,
      });
    }
  });

  suggestions.sort((a, b) => a.current_stock - b.current_stock);
  return { comparisons, suggestions };
}
