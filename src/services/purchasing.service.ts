import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";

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
  status: "draft" | "ordered" | "received" | "returned" | "cancelled";
  invoice_number: string | null;
  invoice_key: string | null;
  total_amount: number;
  due_date: string | null;
  notes: string | null;
  received_at: string | null;
  created_at: string;
  items?: PurchaseOrderItemRecord[];
}

export interface SupplierPayableRecord {
  id: string;
  purchase_order_id: string | null;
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
    supabase
      .from("purchase_order_items")
      .select("*")
      .eq("company_id", companyId),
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
    items: itemsByOrder.get(o.id) || [],
  }));
}

export async function createPurchaseOrder(params: {
  supplier_id?: string | null;
  supplier_name: string;
  invoice_number?: string;
  invoice_key?: string;
  due_date?: string | null;
  notes?: string;
  items: Array<{ product_id: string; product_name: string; quantity: number; unit_cost: number }>;
}) {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");
  if (!params.items.length) throw new Error("Adicione pelo menos 1 produto ao pedido.");

  const total = params.items.reduce((acc, it) => acc + it.quantity * it.unit_cost, 0);

  const { data: order, error: ordErr } = await supabase
    .from("purchase_orders")
    .insert({
      company_id: companyId,
      supplier_id: params.supplier_id || null,
      supplier_name: params.supplier_name.trim(),
      status: "ordered",
      invoice_number: params.invoice_number?.trim() || null,
      invoice_key: params.invoice_key?.trim() || null,
      total_amount: total,
      due_date: params.due_date || null,
      notes: params.notes?.trim() || null,
    })
    .select()
    .single();

  if (ordErr) throw ordErr;

  const rows = params.items.map((it) => ({
    company_id: companyId,
    purchase_order_id: order.id,
    product_id: it.product_id,
    product_name: it.product_name,
    quantity: Number(it.quantity),
    unit_cost: Number(it.unit_cost),
  }));

  const { error: itErr } = await supabase.from("purchase_order_items").insert(rows);
  if (itErr) throw itErr;
}

export async function receivePurchaseOrder(params: {
  order: PurchaseOrderRecord;
  invoice_number?: string;
  invoice_key?: string;
  due_date?: string | null;
  createPayable: boolean;
}) {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");
  if (params.order.status === "received") throw new Error("Este pedido já foi recebido.");

  const items = params.order.items || [];
  for (const item of items) {
    const { data: prod } = await supabase
      .from("products")
      .select("id, stock, cost")
      .eq("id", item.product_id)
      .eq("company_id", companyId)
      .single();

    if (prod) {
      const oldStock = Math.max(0, Number(prod.stock || 0));
      const oldCost = Math.max(0, Number(prod.cost || 0));
      const inQty = Number(item.quantity || 0);
      const inCost = Number(item.unit_cost || 0);
      const newStock = oldStock + inQty;
      // Cálculo do Custo Médio Ponderado
      const avgCost =
        newStock > 0 ? Number(((oldStock * oldCost + inQty * inCost) / newStock).toFixed(2)) : inCost;

      await supabase
        .from("products")
        .update({ stock: newStock, cost: avgCost })
        .eq("id", prod.id)
        .eq("company_id", companyId);

      await supabase.from("stock_movements").insert({
        company_id: companyId,
        product_id: prod.id,
        kind: "in",
        quantity: inQty,
        reason: `Compra #${params.order.order_number} - ${params.order.supplier_name}${
          params.invoice_number ? ` (NF ${params.invoice_number})` : ""
        }`,
      });
    }

    await supabase
      .from("purchase_order_items")
      .update({ received_quantity: item.quantity })
      .eq("id", item.id)
      .eq("company_id", companyId);
  }

  const finalDueDate = params.due_date || params.order.due_date || null;
  const finalInvoice = params.invoice_number?.trim() || params.order.invoice_number || null;

  const { error: upErr } = await supabase
    .from("purchase_orders")
    .update({
      status: "received",
      invoice_number: finalInvoice,
      invoice_key: params.invoice_key?.trim() || params.order.invoice_key || null,
      due_date: finalDueDate,
      received_at: new Date().toISOString(),
    })
    .eq("id", params.order.id)
    .eq("company_id", companyId);
  if (upErr) throw upErr;

  if (params.createPayable && params.order.total_amount > 0) {
    await supabase.from("supplier_payables").insert({
      company_id: companyId,
      purchase_order_id: params.order.id,
      supplier_name: params.order.supplier_name,
      document_number: finalInvoice || `PC-${params.order.order_number}`,
      description: `Pedido de Compra #${params.order.order_number} (${params.order.supplier_name})`,
      amount: params.order.total_amount,
      due_date: finalDueDate,
      paid: false,
    });
  }
}
export async function registerPurchaseReturn(params: {
  order: PurchaseOrderRecord;
  item: PurchaseOrderItemRecord;
  returnQty: number;
  reason: string;
}) {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const qty = Number(params.returnQty || 0);
  const maxReturnable = Number(params.item.received_quantity || params.item.quantity) - Number(params.item.returned_quantity || 0);
  if (qty <= 0 || qty > maxReturnable) {
    throw new Error(`Quantidade inválida para devolução (máximo disponível: ${maxReturnable}).`);
  }

  const { data: prod } = await supabase
    .from("products")
    .select("id, stock")
    .eq("id", params.item.product_id)
    .eq("company_id", companyId)
    .single();

  if (prod) {
    const nextStock = Math.max(0, Number(prod.stock || 0) - qty);
    await supabase
      .from("products")
      .update({ stock: nextStock })
      .eq("id", prod.id)
      .eq("company_id", companyId);

    await supabase.from("stock_movements").insert({
      company_id: companyId,
      product_id: prod.id,
      kind: "out",
      quantity: qty,
      reason: `Devolução Compra #${params.order.order_number} (${params.order.supplier_name}): ${params.reason}`,
    });
  }

  await supabase
    .from("purchase_order_items")
    .update({ returned_quantity: Number(params.item.returned_quantity || 0) + qty })
    .eq("id", params.item.id)
    .eq("company_id", companyId);

  const returnCredit = qty * Number(params.item.unit_cost || 0);
  if (returnCredit > 0) {
    const { data: openPayables } = await supabase
      .from("supplier_payables")
      .select("id, amount")
      .eq("company_id", companyId)
      .eq("purchase_order_id", params.order.id)
      .eq("paid", false)
      .limit(1);

    if (openPayables && openPayables.length > 0) {
      const p = openPayables[0];
      const nextAmt = Math.max(0, Number(p.amount || 0) - returnCredit);
      await supabase
        .from("supplier_payables")
        .update({ amount: nextAmt, paid: nextAmt === 0 })
        .eq("id", p.id);
    }
  }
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
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const { error } = await supabase
    .from("supplier_payables")
    .update({ paid: true, paid_at: new Date().toISOString() })
    .eq("id", id)
    .eq("company_id", companyId);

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
    supabase.from("purchase_orders").select("id, supplier_name, created_at").eq("company_id", companyId),
    supabase
      .from("sales")
      .select("sale_items(product_id, quantity)")
      .eq("company_id", companyId)
      .eq("status", "completed")
      .gte("created_at", thirtyDaysAgo.toISOString()),
  ]);

  const orderSupplierMap = new Map<string, string>();
  (ordersRes.data || []).forEach((o) => orderSupplierMap.set(o.id, o.supplier_name));

  const prodMap = new Map<string, { name: string; category: string; stock: number; min_stock: number; cost: number }>();
  (prodsRes.data || []).forEach((p) =>
    prodMap.set(p.id, {
      name: p.name,
      category: p.category || "Geral",
      stock: Number(p.stock || 0),
      min_stock: Number(p.min_stock || 0),
      cost: Number(p.cost || 0),
    })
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