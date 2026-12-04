-- ==============================================================================
-- NEXAPDV v1.20.0 - FASE 33: DESEMPENHO DE BANCO, ÍNDICES & BUSCA DE ALTA ESCALA
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 1. Índices compostos por company_id para catálogos de 10k a 50k produtos (PDV & Leitor de Barras)
CREATE INDEX IF NOT EXISTS idx_products_company_active_barcode
  ON public.products(company_id, barcode)
  WHERE active = true AND barcode IS NOT NULL AND barcode <> '';

CREATE INDEX IF NOT EXISTS idx_products_company_active_sku
  ON public.products(company_id, sku)
  WHERE active = true AND sku IS NOT NULL AND sku <> '';

CREATE INDEX IF NOT EXISTS idx_products_name_trgm
  ON public.products USING gin (name gin_trgm_ops);

-- 2. Índices para históricos extensos de vendas, itens e pagamentos (Dashboard, DRE & Auditoria)
CREATE INDEX IF NOT EXISTS idx_sales_company_status_created
  ON public.sales(company_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_sale_items_sale_product
  ON public.sale_items(sale_id, product_id);

CREATE INDEX IF NOT EXISTS idx_sale_payments_sale_id
  ON public.sale_payments(sale_id);

-- 3. Índices para filas offline, webhooks e reconciliação rápida
CREATE INDEX IF NOT EXISTS idx_offline_sync_logs_company_status_created
  ON public.offline_sync_logs(company_id, status, created_at DESC);

ANALYZE public.products;
ANALYZE public.sales;
ANALYZE public.sale_items;
