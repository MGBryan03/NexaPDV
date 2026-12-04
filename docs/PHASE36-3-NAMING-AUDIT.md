# Auditoria de Nomenclatura — Etapa 36.3

## 1. Colunas Reais Instaladas no Supabase Dev

### Tabela `public.products`
- `id (uuid, nullable=NO, default=gen_random_uuid())`
- `company_id (uuid, nullable=YES, default=auth_company_id())`
- `name (text, nullable=NO, default=null)`
- `barcode (text, nullable=YES, default=null)`
- `category (text, nullable=NO, default='Bebidas'::text)`
- `price (numeric, nullable=NO, default=null)`
- `cost (numeric, nullable=NO, default=0)`
- `stock (numeric, nullable=NO, default=0)`
- `min_stock (numeric, nullable=NO, default=0)`
- `active (boolean, nullable=NO, default=true)`
- `is_demo (boolean, nullable=NO, default=false)`
- `image_url (text, nullable=YES, default=null)`
- `created_at (timestamp with time zone, nullable=NO, default=now())`
- `updated_at (timestamp with time zone, nullable=NO, default=now())`
- `is_favorite (boolean, nullable=NO, default=false)`
- `category_id (uuid, nullable=YES, default=null)`
- `subcategory (text, nullable=YES, default=null)`
- `brand_id (uuid, nullable=YES, default=null)`
- `brand_name (text, nullable=YES, default=null)`
- `sku (text, nullable=YES, default=null)`
- `unit (text, nullable=NO, default='UN'::text)`
- `is_weighted (boolean, nullable=NO, default=false)`
- `location (text, nullable=YES, default=null)`
- `ideal_stock (numeric, nullable=NO, default=0)`

### Tabela `public.product_variants`
- `id (uuid, nullable=NO, default=gen_random_uuid())`
- `company_id (uuid, nullable=NO, default=null)`
- `product_id (uuid, nullable=NO, default=null)`
- `name (text, nullable=NO, default=null)`
- `sku (text, nullable=YES, default=null)`
- `barcode (text, nullable=YES, default=null)`
- `price (numeric, nullable=YES, default=null)`
- `stock (numeric, nullable=NO, default=0)`
- `active (boolean, nullable=NO, default=true)`
- `created_at (timestamp with time zone, nullable=NO, default=now())`

### Tabela `public.companies`
- `id (uuid, nullable=NO, default=gen_random_uuid())`
- `name (text, nullable=NO, default=null)`
- `logo_url (text, nullable=YES, default=null)`
- `created_at (timestamp with time zone, nullable=NO, default=now())`
- `phone (text, nullable=YES, default=null)`
- `pix_key (text, nullable=YES, default=null)`
- `address (text, nullable=YES, default=null)`
- `city_state (text, nullable=YES, default=null)`
- `receipt_footer (text, nullable=YES, default='Obrigado e volte sempre!'::text)`
- `manager_pin (text, nullable=YES, default=null)`
- `business_segment (text, nullable=NO, default='general_retail'::text)`
- `enabled_modules (jsonb, nullable=NO, default='["pdv", "products", "purchases", "sales", "customers", "cash", "finance", "reports"]'::jsonb)`
- `offline_enabled (boolean, nullable=NO, default=true)`
- `offline_max_hours (integer, nullable=NO, default=72)`
- `offline_max_sales (integer, nullable=NO, default=500)`

### Tabela `public.user_profiles`
- `id (uuid, nullable=NO, default=null)`
- `company_id (uuid, nullable=YES, default=null)`
- `role (text, nullable=NO, default='admin'::text)`
- `status (text, nullable=NO, default='pendente'::text)`
- `created_at (timestamp with time zone, nullable=NO, default=now())`
- `full_name (text, nullable=YES, default=null)`
- `email (text, nullable=YES, default=null)`
- `role_id (uuid, nullable=YES, default=null)`
- `is_superadmin (boolean, nullable=NO, default=false)`

### Tabela `public.company_users`
_Tabela NÃO existe no Supabase Dev._

## 2. Ocorrências no Código, Migrations e Edge Functions

### Termo `cost_price` (18 ocorrências)
- **Arquivos (6):** `src/integrations/supabase/types.ts`, `src/routes/_authenticated/onboarding.tsx`, `src/services/financial-erp.service.ts`, `supabase/migrations/202612040007_phase32_commercial_financial_integrity.sql`, `supabase/tests/phase32_integrated_commercial_test.sql`, `supabase/tests/phase33_integration_concurrency_load.sql`
  - `src/integrations/supabase/types.ts:450` → `cost_price: number;`
  - `src/routes/_authenticated/onboarding.tsx:33` → `cost_price: number;`
  - `src/routes/_authenticated/onboarding.tsx:227` → `cost_price: Number(String(cols[3] || "0").replace(",", ".")) || 0,`
  - `src/routes/_authenticated/onboarding.tsx:247` → `cost_price: p.cost_price,`
  - `src/routes/_authenticated/onboarding.tsx:441` → `<td className="p-2 text-right">R$ {item.cost_price.toFixed(2)}</td>`
  - `src/services/financial-erp.service.ts:439` → `.select("quantity, cost_price, sale_id, created_at")`
  - `src/services/financial-erp.service.ts:449` → `(acc: number, item: any) => acc + Number(item.quantity || 0) * Number(item.cost_price || 0),`
  - `supabase/migrations/202612040007_phase32_commercial_financial_integrity.sql:9` → `ALTER COLUMN cost_price TYPE numeric(14,4) USING ROUND(COALESCE(cost_price, 0)::numeric, 4),`
  - `supabase/migrations/202612040007_phase32_commercial_financial_integrity.sql:20` → `SET unit_cost_at_sale = COALESCE(p.cost_price, 0)`
  - `supabase/migrations/202612040007_phase32_commercial_financial_integrity.sql:24` → `AND COALESCE(p.cost_price, 0) > 0;`
  - `supabase/migrations/202612040007_phase32_commercial_financial_integrity.sql:104` → `SELECT COALESCE(stock, 0), COALESCE(cost_price, 0)`
  - `supabase/migrations/202612040007_phase32_commercial_financial_integrity.sql:146` → `cost_price = v_new_cost,`
  - `supabase/migrations/202612040007_phase32_commercial_financial_integrity.sql:155` → `'cost_price', v_new_cost`
  - `supabase/tests/phase32_integrated_commercial_test.sql:23` → `INSERT INTO public.products (id, company_id, name, price, cost_price, stock, active)`
  - `supabase/tests/phase32_integrated_commercial_test.sql:25` → `ON CONFLICT (id) DO UPDATE SET stock = 10, cost_price = 10.00, price = 30.00;`
  - `supabase/tests/phase32_integrated_commercial_test.sql:37` → `SELECT stock, cost_price INTO v_stock_after, v_cost_after`
  - `supabase/tests/phase33_integration_concurrency_load.sql:24` → `INSERT INTO public.products (id, company_id, name, sku, barcode, price, cost_price, stock, active)`
  - `supabase/tests/phase33_integration_concurrency_load.sql:54` → `INSERT INTO public.products (company_id, name, sku, barcode, price, cost_price, stock, active)`

### Termo `.cost` (34 ocorrências)
- **Arquivos (10):** `src/features/purchasing/PurchaseOrderModal.tsx`, `src/routes/_authenticated/onboarding.tsx`, `src/routes/_authenticated/produtos.tsx`, `src/services/catalog.service.ts`, `src/services/dashboard.service.ts`, `src/services/financial-erp.service.ts`, `src/services/purchasing.service.ts`, `src/services/reports.service.ts`, `supabase/migrations/202612040001_baseline_schema_v1_20.sql`, `supabase/migrations/202612040007_phase32_commercial_financial_integrity.sql`
  - `src/features/purchasing/PurchaseOrderModal.tsx:87` → `const c = Number((itemCost || String(prod.cost || 0)).replace(",", "."));`
  - `src/features/purchasing/PurchaseOrderModal.tsx:206` → `if (found) setItemCost(String(found.cost || ""));`
  - `src/features/purchasing/PurchaseOrderModal.tsx:213` → `{p.name} (Custo atual: {brl(p.cost || 0)})`
  - `src/routes/_authenticated/onboarding.tsx:247` → `cost_price: p.cost_price,`
  - `src/routes/_authenticated/onboarding.tsx:441` → `<td className="p-2 text-right">R$ {item.cost_price.toFixed(2)}</td>`
  - `src/routes/_authenticated/produtos.tsx:233` → `setCost(String(p.cost ?? 0));`
  - `src/routes/_authenticated/produtos.tsx:594` → `<td className="text-right font-mono text-xs">{brl(p.cost)}</td>`
  - `src/services/catalog.service.ts:55` → `String(p.cost ?? 0).replace(".", ","),`
  - `src/services/catalog.service.ts:124` → `const estimatedCost = Number((suggestedQty * Number(p.cost || 0)).toFixed(2));`
  - `src/services/dashboard.service.ts:151` → `products.forEach((p) => costMap.set(p.id, Number(p.cost || 0)));`
  - `src/services/dashboard.service.ts:285` → `cost: Number(p.cost || 0),`
  - `src/services/dashboard.service.ts:286` → `totalCost: Number(p.stock || 0) * Number(p.cost || 0),`
  - `src/services/financial-erp.service.ts:262` → `cost_center_id: params.cost_center_id || null,`
  - `src/services/financial-erp.service.ts:449` → `(acc: number, item: any) => acc + Number(item.quantity || 0) * Number(item.cost_price || 0),`
  - `src/services/financial-erp.service.ts:492` → `const label = e.cost_center_id`
  - `src/services/financial-erp.service.ts:493` → `? ccMap.get(e.cost_center_id) || "Sem Centro"`
  - `src/services/purchasing.service.ts:234` → `const oldCost = Math.max(0, Number(prod.cost || 0));`
  - `src/services/purchasing.service.ts:427` → `cost: Number(p.cost || 0),`
  - `src/services/purchasing.service.ts:462` → `current_avg_cost: p.cost,`
  - `src/services/purchasing.service.ts:494` → `last_cost: p.cost,`
  - `src/services/reports.service.ts:185` → `(prodsRes.data || []).forEach((p) => prodMap.set(p.id, { category: p.category || "Geral", cost: Number(p.cost || 0) }));`
  - `src/services/reports.service.ts:194` → `const c = q * info.cost;`
  - `src/services/reports.service.ts:253` → `const totalCostVal = list.reduce((a, p) => a + Number(p.stock || 0) * Number(p.cost || 0), 0);`
  - `src/services/reports.service.ts:278` → `valorCusto: canViewCosts ? brl(Number(p.stock || 0) * Number(p.cost || 0)) : "***",`
  - `src/services/reports.service.ts:430` → `(prodRes.data || []).forEach((p) => pMap.set(p.id, { name: p.name, cost: Number(p.cost || 0) }));`
  - _... e mais 9 ocorrências._

### Termo `cost:` (57 ocorrências)
- **Arquivos (13):** `src/features/purchasing/PurchaseOrderModal.tsx`, `src/integrations/supabase/types.ts`, `src/repositories/catalog.repository.ts`, `src/routes/_authenticated/compras.tsx`, `src/routes/_authenticated/produtos.tsx`, `src/services/catalog.service.ts`, `src/services/commercial-reconciliation.service.ts`, `src/services/dashboard.service.ts`, `src/services/demo-environment.service.ts`, `src/services/purchasing.service.ts`, `src/services/reports.service.ts`, `src/test/business-rules.test.ts`, `src/types/database.ts`
  - `src/features/purchasing/PurchaseOrderModal.tsx:19` → `unit_cost: number;`
  - `src/features/purchasing/PurchaseOrderModal.tsx:60` → `return (data || []) as Array<{ id: string; name: string; cost: number }>;`
  - `src/features/purchasing/PurchaseOrderModal.tsx:95` → `copy[idx] = { ...current, quantity: current.quantity + q, unit_cost: c };`
  - `src/features/purchasing/PurchaseOrderModal.tsx:98` → `return [...prev, { product_id: prod.id, product_name: prod.name, quantity: q, unit_cost: c }];`
  - `src/integrations/supabase/types.ts:426` → `old_cost: number | null;`
  - `src/integrations/supabase/types.ts:427` → `new_cost: number | null;`
  - `src/integrations/supabase/types.ts:449` → `cost: number;`
  - `src/integrations/supabase/types.ts:478` → `unit_cost: number;`
  - `src/repositories/catalog.repository.ts:50` → `old_cost: number | null;`
  - `src/repositories/catalog.repository.ts:51` → `new_cost: number | null;`
  - `src/routes/_authenticated/compras.tsx:399` → `unit_cost: s.best_cost || s.last_cost,`
  - `src/routes/_authenticated/produtos.tsx:268` → `cost: num(cost),`
  - `src/services/catalog.service.ts:16` → `cost: number;`
  - `src/services/catalog.service.ts:104` → `cost: parseNum(cols[9]),`
  - `src/services/commercial-reconciliation.service.ts:25` → `items_sold_below_cost: number;`
  - `src/services/commercial-reconciliation.service.ts:36` → `cmv_cost: number;`
  - `src/services/commercial-reconciliation.service.ts:66` → `p_unit_cost: params.unitCost ?? null,`
  - `src/services/commercial-reconciliation.service.ts:72` → `p_update_avg_cost: Boolean(params.updateAvgCost),`
  - `src/services/commercial-reconciliation.service.ts:123` → `cmv_cost: cmv,`
  - `src/services/dashboard.service.ts:22` → `stagnantProducts: { id: string; name: string; stock: number; cost: number; totalCost: number; daysSinceLastSale: number | null }[];`
  - `src/services/dashboard.service.ts:139` → `cost: number;`
  - `src/services/dashboard.service.ts:285` → `cost: Number(p.cost || 0),`
  - `src/services/demo-environment.service.ts:8` → `cost: number;`
  - `src/services/demo-environment.service.ts:62` → `{ id: "demo-p1", sku: "NEX-001", barcode: "7891000001011", name: "Café Especial Torrado 500g", category: "Mercearia", price: 24.9, cost: 14.`
  - `src/services/demo-environment.service.ts:63` → `{ id: "demo-p2", sku: "NEX-002", barcode: "7891000001028", name: "Água Mineral sem Gás 500ml", category: "Bebidas", price: 3.5, cost: 1.2, s`
  - _... e mais 32 ocorrências._

### Termo `"cost"` (0 ocorrências)
_Nenhuma ocorrência._

### Termo `'cost'` (0 ocorrências)
_Nenhuma ocorrência._

### Termo `stock_qty` (1 ocorrências)
- **Arquivos (1):** `supabase/tests/phase27_isolation_tests.sql`
  - `supabase/tests/phase27_isolation_tests.sql:13` → `INSERT INTO public.products (id, company_id, name, price, stock_qty) VALUES`

### Termo `.stock` (107 ocorrências)
- **Arquivos (20):** `src/features/pdv/CatalogSelectorsModal.tsx`, `src/repositories/catalog.repository.ts`, `src/routes/_authenticated/dashboard.tsx`, `src/routes/_authenticated/onboarding.tsx`, `src/routes/_authenticated/pdv.tsx`, `src/routes/_authenticated/produtos.tsx`, `src/services/catalog.service.ts`, `src/services/dashboard.service.ts`, `src/services/offline-sync.service.ts`, `src/services/pdv.service.ts`, `src/services/purchasing.service.ts`, `src/services/reports.service.ts`, `src/test/phase35-e2e-homologation.test.ts`, `supabase/functions/nexapdv-api/index.ts`, `supabase/migrations/202612040001_baseline_schema_v1_20.sql`, `supabase/migrations/202612040003_phase28_nexa_connect_omnichannel.sql`, `supabase/migrations/202612040007_phase32_commercial_financial_integrity.sql`, `supabase/tests/phase28_omnichannel_tests.sql`, `supabase/tests/phase32_integrated_commercial_test.sql`, `supabase/tests/phase33_integration_concurrency_load.sql`
  - `src/features/pdv/CatalogSelectorsModal.tsx:43` → `Preço base: {brl(product.price)} / {product.unit || "KG"} · Disponível: {product.stock} {product.unit || "KG"}`
  - `src/features/pdv/CatalogSelectorsModal.tsx:68` → `disabled={qty <= 0 || qty > Number(product.stock)}`
  - `src/features/pdv/CatalogSelectorsModal.tsx:108` → `disabled={Number(v.stock) <= 0}`
  - `src/features/pdv/CatalogSelectorsModal.tsx:115` → `{v.sku ? `SKU: ${v.sku} · ` : ""}Estoque: {v.stock}`
  - `src/repositories/catalog.repository.ts:161` → `stock: params.stock,`
  - `src/routes/_authenticated/dashboard.tsx:346` → `{p.stock} un. em estoque ·{" "}`
  - `src/routes/_authenticated/onboarding.tsx:248` → `stock: p.stock,`
  - `src/routes/_authenticated/onboarding.tsx:442` → `<td className="p-2 text-right">{item.stock}</td>`
  - `src/routes/_authenticated/pdv.tsx:291` → `stock: Number(p.stock),`
  - `src/routes/_authenticated/pdv.tsx:313` → `stock: Number(v.stock),`
  - `src/routes/_authenticated/pdv.tsx:821` → `({m.stock} {m.unit || "UN"})`
  - `src/routes/_authenticated/pdv.tsx:879` → `onClick={() => p.stock > 0 && handleAddProduct(p)}`
  - `src/routes/_authenticated/pdv.tsx:881` → `if (e.key === "Enter" && p.stock > 0) handleAddProduct(p);`
  - `src/routes/_authenticated/pdv.tsx:883` → `className={`relative flex flex-col justify-between rounded-xl border bg-card p-3.5 text-left transition cursor-pointer ${p.stock <= 0 ? "opa`
  - `src/routes/_authenticated/pdv.tsx:920` → `<span className="text-xs text-muted-foreground">Est: {p.stock}</span>`
  - `src/routes/_authenticated/pdv.tsx:964` → `onBlur={() => commitManualQty(c.id, c.stock)}`
  - `src/routes/_authenticated/pdv.tsx:966` → `if (e.key === "Enter") commitManualQty(c.id, c.stock);`
  - `src/routes/_authenticated/produtos.tsx:176` → `() => products.filter((p) => p.active && Number(p.stock) <= Number(p.min_stock)),`
  - `src/routes/_authenticated/produtos.tsx:185` → `if (onlyCritical && Number(p.stock) > Number(p.min_stock)) return false;`
  - `src/routes/_authenticated/produtos.tsx:235` → `setStock(String(p.stock ?? 0));`
  - `src/routes/_authenticated/produtos.tsx:560` → `const isLow = Number(p.stock) <= Number(p.min_stock);`
  - `src/routes/_authenticated/produtos.tsx:601` → `{Number(p.stock)} {p.unit}`
  - `src/routes/_authenticated/produtos.tsx:872` → `{Number(p.stock)} {p.unit}`
  - `src/routes/_authenticated/produtos.tsx:877` → `placeholder={String(p.stock)}`
  - `src/routes/_authenticated/produtos.tsx:922` → `{item.stock} {item.unit}`
  - _... e mais 82 ocorrências._

### Termo `stock:` (75 ocorrências)
- **Arquivos (21):** `src/features/usuarios/RoleEditorModal.tsx`, `src/integrations/supabase/types.ts`, `src/repositories/catalog.repository.ts`, `src/repositories/sales.repository.ts`, `src/repositories/team.repository.ts`, `src/routes/_authenticated/integracoes.tsx`, `src/routes/_authenticated/onboarding.tsx`, `src/routes/_authenticated/pdv.tsx`, `src/routes/_authenticated/produtos.tsx`, `src/services/catalog.service.ts`, `src/services/dashboard.service.ts`, `src/services/demo-environment.service.ts`, `src/services/offline-sync.service.ts`, `src/services/pdv.service.ts`, `src/services/purchasing.service.ts`, `src/test/business-rules.test.ts`, `src/test/phase35-e2e-homologation.test.ts`, `src/types/database.ts`, `src/types/permissions.ts`, `supabase/functions/nexapdv-api/index.ts`, `supabase/migrations/202612040001_baseline_schema_v1_20.sql`
  - `src/features/usuarios/RoleEditorModal.tsx:82` → `can_move_stock: canMoveStock,`
  - `src/integrations/supabase/types.ts:148` → `can_move_stock: boolean;`
  - `src/integrations/supabase/types.ts:438` → `stock: number;`
  - `src/integrations/supabase/types.ts:451` → `stock: number;`
  - `src/integrations/supabase/types.ts:452` → `min_stock: number;`
  - `src/integrations/supabase/types.ts:467` → `ideal_stock: number;`
  - `src/integrations/supabase/types.ts:723` → `returned_to_stock: boolean;`
  - `src/integrations/supabase/types.ts:886` → `adjust_stock: { Args: Record<string, unknown>; Returns: undefined };`
  - `src/repositories/catalog.repository.ts:32` → `stock: number;`
  - `src/repositories/catalog.repository.ts:150` → `stock: number;`
  - `src/repositories/catalog.repository.ts:161` → `stock: params.stock,`
  - `src/repositories/sales.repository.ts:76` → `_return_to_stock: params.returnToStock,`
  - `src/repositories/team.repository.ts:43` → `_can_move_stock: params.can_move_stock,`
  - `src/routes/_authenticated/integracoes.tsx:164` → `["products:read", "stock:write", "orders:write", "sales:read"]`
  - `src/routes/_authenticated/integracoes.tsx:870` → `Envia pedidos vindos de e-commerce ou plataformas de delivery para o caixa e realiza a baixa automática de estoque (<code className="font-mo`
  - `src/routes/_authenticated/onboarding.tsx:34` → `stock: number;`
  - `src/routes/_authenticated/onboarding.tsx:228` → `stock: Number(String(cols[4] || "0").replace(",", ".")) || 0,`
  - `src/routes/_authenticated/onboarding.tsx:248` → `stock: p.stock,`
  - `src/routes/_authenticated/pdv.tsx:291` → `stock: Number(p.stock),`
  - `src/routes/_authenticated/pdv.tsx:313` → `stock: Number(v.stock),`
  - `src/routes/_authenticated/produtos.tsx:270` → `stock: num(stock),`
  - `src/routes/_authenticated/produtos.tsx:271` → `min_stock: num(minStock),`
  - `src/routes/_authenticated/produtos.tsx:272` → `ideal_stock: num(idealStock),`
  - `src/routes/_authenticated/produtos.tsx:345` → `stock: num(varStock),`
  - `src/services/catalog.service.ts:17` → `stock: number;`
  - _... e mais 50 ocorrências._

### Termo `"stock"` (2 ocorrências)
- **Arquivos (2):** `src/lib/observability.ts`, `src/routes/_authenticated/integracoes.tsx`
  - `src/lib/observability.ts:64` → `domain: "pdv" | "stock" | "finance" | "sync" | "edge" | "auth";`
  - `src/routes/_authenticated/integracoes.tsx:864` → `<code className="font-mono">{`{"items":[{"sku":"BEB-001","stock":42}]}`}</code>`

### Termo `'stock'` (0 ocorrências)
_Nenhuma ocorrência._

### Termo `business_segment` (23 ocorrências)
- **Arquivos (8):** `src/integrations/supabase/types.ts`, `src/routes/auth.tsx`, `src/routes/_authenticated/onboarding.tsx`, `src/routes/_authenticated/operacao.tsx`, `src/routes/_authenticated/route.tsx`, `src/routes/_authenticated/superadmin.tsx`, `src/services/segment-orders.service.ts`, `supabase/migrations/202612040001_baseline_schema_v1_20.sql`
  - `src/integrations/supabase/types.ts:123` → `business_segment: string;`
  - `src/routes/auth.tsx:125` → `business_segment: segDef.id,`
  - `src/routes/_authenticated/onboarding.tsx:101` → `if ((comp as any)?.business_segment) {`
  - `src/routes/_authenticated/onboarding.tsx:102` → `setSegment((comp as any).business_segment as BusinessSegmentId);`
  - `src/routes/_authenticated/onboarding.tsx:152` → `business_segment: segDef.id,`
  - `src/routes/_authenticated/operacao.tsx:91` → `!getSegmentDefinition(cfg.business_segment).operationNavTitle`
  - `src/routes/_authenticated/operacao.tsx:98` → `setSegmentId(cfg.business_segment);`
  - `src/routes/_authenticated/operacao.tsx:100` → `if (cfg.business_segment === "bars_cellars") {`
  - `src/routes/_authenticated/operacao.tsx:102` → `} else if (cfg.business_segment === "meal_prep") {`
  - `src/routes/_authenticated/route.tsx:133` → `.select("id, name, manager_pin, business_segment, enabled_modules")`
  - `src/routes/_authenticated/route.tsx:139` → `const segDef = getSegmentDefinition((comp as any).business_segment);`
  - `src/routes/_authenticated/superadmin.tsx:222` → `setEditSegment(((c as any).business_segment as BusinessSegmentId) || "general_retail");`
  - `src/routes/_authenticated/superadmin.tsx:235` → `.select("business_segment")`
  - `src/routes/_authenticated/superadmin.tsx:239` → `if (compRow?.business_segment) {`
  - `src/routes/_authenticated/superadmin.tsx:240` → `setEditSegment(compRow.business_segment as BusinessSegmentId);`
  - `src/routes/_authenticated/superadmin.tsx:266` → `business_segment: segDef.id,`
  - `src/services/segment-orders.service.ts:31` → `business_segment: BusinessSegmentId;`
  - `src/services/segment-orders.service.ts:37` → `return { business_segment: def.id, enabled_modules: def.defaultModules };`
  - `src/services/segment-orders.service.ts:42` → `.select("business_segment, enabled_modules")`
  - `src/services/segment-orders.service.ts:46` → `const def = getSegmentDefinition((data as any)?.business_segment);`
  - `src/services/segment-orders.service.ts:52` → `business_segment: def.id,`
  - `src/services/segment-orders.service.ts:67` → `business_segment: segment,`
  - `supabase/migrations/202612040001_baseline_schema_v1_20.sql:29` → `business_segment text NOT NULL DEFAULT 'general_retail',`

### Termo `segment` (95 ocorrências)
- **Arquivos (23):** `src/config/business-segments.ts`, `src/config/manual-articles.ts`, `src/integrations/supabase/types.ts`, `src/routes/auth.tsx`, `src/routes/site.tsx`, `src/routes/_authenticated/minha-assinatura.tsx`, `src/routes/_authenticated/onboarding.tsx`, `src/routes/_authenticated/operacao.tsx`, `src/routes/_authenticated/produtos.tsx`, `src/routes/_authenticated/route.tsx`, `src/routes/_authenticated/superadmin.tsx`, `src/routes/_authenticated/suporte.tsx`, `src/services/demo-environment.service.ts`, `src/services/segment-orders.service.ts`, `supabase/migrations/202612040001_baseline_schema_v1_20.sql`, `supabase/migrations/202612040002_phase27_security_rls_rbac_hardening.sql`, `supabase/tests/phase27_isolation_tests.sql`, `supabase/tests/phase28_omnichannel_tests.sql`, `supabase/tests/phase29_payment_security_tests.sql`, `supabase/tests/phase30_fiscal_security_tests.sql`, `supabase/tests/phase31_offline_sync_tests.sql`, `supabase/tests/phase32_integrated_commercial_test.sql`, `supabase/tests/phase33_integration_concurrency_load.sql`
  - `src/config/business-segments.ts:19` → `| "segment_ops";`
  - `src/config/business-segments.ts:34` → `{ id: "segment_ops", label: "Operação Especializada do Segmento" },`
  - `src/config/business-segments.ts:56` → `defaultModules: ["pdv", "segment_ops", "products", "purchases", "sales", "customers", "cash", "finance", "reports"],`
  - `src/config/business-segments.ts:73` → `defaultModules: ["pdv", "segment_ops", "products", "purchases", "sales", "customers", "cash", "finance", "reports"],`
  - `src/config/business-segments.ts:83` → `defaultModules: ["pdv", "segment_ops", "products", "purchases", "sales", "customers", "cash", "finance", "reports"],`
  - `src/config/business-segments.ts:100` → `defaultModules: ["pdv", "segment_ops", "products", "purchases", "sales", "customers", "cash", "finance", "reports"],`
  - `src/config/business-segments.ts:110` → `export function getSegmentDefinition(segmentId?: string | null): BusinessSegmentDefinition {`
  - `src/config/business-segments.ts:111` → `if (segmentId && segmentId in BUSINESS_SEGMENTS) {`
  - `src/config/business-segments.ts:112` → `return BUSINESS_SEGMENTS[segmentId as BusinessSegmentId];`
  - `src/config/manual-articles.ts:200` → `title: "Como usar o painel especializado do seu segmento (Mesas, Cozinha, Marmitas ou Padaria)",`
  - `src/config/manual-articles.ts:271` → `"Na aba Chamados, visualize de qual estabelecimento veio cada solicitação (incluindo pedidos de troca de segmento), escreva a resposta ofici`
  - `src/integrations/supabase/types.ts:123` → `business_segment: string;`
  - `src/integrations/supabase/types.ts:781` → `segment_orders: TableDef<{`
  - `src/integrations/supabase/types.ts:784` → `segment: string;`
  - `src/integrations/supabase/types.ts:916` → `superadmin_set_company_segment: { Args: Record<string, unknown>; Returns: undefined };`
  - `src/routes/auth.tsx:11` → `} from "@/config/business-segments";`
  - `src/routes/auth.tsx:125` → `business_segment: segDef.id,`
  - `src/routes/site.tsx:97` → `"Módulo específico do segmento",`
  - `src/routes/_authenticated/minha-assinatura.tsx:135` → `"Módulo específico do segmento",`
  - `src/routes/_authenticated/onboarding.tsx:19` → `import { BUSINESS_SEGMENT_LIST, getSegmentDefinition, type BusinessSegmentId } from "@/config/business-segments";`
  - `src/routes/_authenticated/onboarding.tsx:46` → `{ stepNumber: 2, title: "2. Seleção do segmento", description: "Perfil operacional do ramo de atividade." },`
  - `src/routes/_authenticated/onboarding.tsx:69` → `const [segment, setSegment] = useState<BusinessSegmentId>("general_retail");`
  - `src/routes/_authenticated/onboarding.tsx:101` → `if ((comp as any)?.business_segment) {`
  - `src/routes/_authenticated/onboarding.tsx:102` → `setSegment((comp as any).business_segment as BusinessSegmentId);`
  - `src/routes/_authenticated/onboarding.tsx:147` → `const segDef = getSegmentDefinition(segment);`
  - _... e mais 70 ocorrências._

### Termo `company_users` (3 ocorrências)
- **Arquivos (3):** `supabase/functions/nexapdv-fiscal/index.ts`, `supabase/migrations/202612040005_phase30_fiscal_security_provider_architecture.sql`, `supabase/tests/phase30_fiscal_security_tests.sql`
  - `supabase/functions/nexapdv-fiscal/index.ts:124` → `.from("company_users")`
  - `supabase/migrations/202612040005_phase30_fiscal_security_provider_architecture.sql:185` → `SELECT 1 FROM public.company_users cu`
  - `supabase/tests/phase30_fiscal_security_tests.sql:28` → `INSERT INTO public.company_users (company_id, user_id, role, active, permissions) VALUES`

### Termo `user_profiles` (19 ocorrências)
- **Arquivos (12):** `src/components/Receipt.tsx`, `src/hooks/usePermissions.ts`, `src/integrations/supabase/client.ts`, `src/integrations/supabase/types.ts`, `src/lib/data.ts`, `src/routes/auth.tsx`, `src/routes/_authenticated/route.tsx`, `src/routes/_authenticated/suporte.tsx`, `src/services/dashboard.service.ts`, `src/services/reports.service.ts`, `supabase/migrations/202612040001_baseline_schema_v1_20.sql`, `supabase/migrations/202612040002_phase27_security_rls_rbac_hardening.sql`
  - `src/components/Receipt.tsx:37` → `.from("user_profiles")`
  - `src/hooks/usePermissions.ts:46` → `.from("user_profiles")`
  - `src/integrations/supabase/client.ts:22` → `.from("user_profiles")`
  - `src/integrations/supabase/types.ts:847` → `user_profiles: TableDef<{`
  - `src/lib/data.ts:5` → `* Verifica na tabela 'user_profiles' se o status do cliente é estritamente 'ativo'.`
  - `src/lib/data.ts:12` → `.from("user_profiles")`
  - `src/routes/auth.tsx:58` → `.from("user_profiles")`
  - `src/routes/_authenticated/route.tsx:122` → `.from("user_profiles")`
  - `src/routes/_authenticated/suporte.tsx:73` → `.from("user_profiles")`
  - `src/services/dashboard.service.ts:108` → `.from("user_profiles")`
  - `src/services/reports.service.ts:294` → `supabase.from("user_profiles").select("id, full_name, email").eq("company_id", companyId),`
  - `src/services/reports.service.ts:334` → `supabase.from("user_profiles").select("id, full_name, email").eq("company_id", companyId),`
  - `supabase/migrations/202612040001_baseline_schema_v1_20.sql:56` → `CREATE TABLE IF NOT EXISTS public.user_profiles (`
  - `supabase/migrations/202612040001_baseline_schema_v1_20.sql:83` → `SELECT company_id FROM public.user_profiles WHERE id = auth.uid() LIMIT 1;`
  - `supabase/migrations/202612040001_baseline_schema_v1_20.sql:98` → `SELECT COALESCE((SELECT is_superadmin FROM public.user_profiles WHERE id = auth.uid() LIMIT 1), false);`
  - `supabase/migrations/202612040002_phase27_security_rls_rbac_hardening.sql:135` → `-- 4. Impedir auto-promoção de cargo, status ou superadmin em user_profiles`
  - `supabase/migrations/202612040002_phase27_security_rls_rbac_hardening.sql:163` → `DROP TRIGGER IF EXISTS trg_guard_user_profile_security ON public.user_profiles;`
  - `supabase/migrations/202612040002_phase27_security_rls_rbac_hardening.sql:165` → `BEFORE UPDATE ON public.user_profiles`
  - `supabase/migrations/202612040002_phase27_security_rls_rbac_hardening.sql:182` → `FROM public.user_profiles`

