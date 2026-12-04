-- ==============================================================================
-- NEXAPDV v1.20.0 - MIGRAÇÃO BASELINE CONSOLIDADA (SCHEMA PUBLIC)
-- Fonte oficial de verdade do esquema multi-tenant, SaaS, Fiscal e Operações.
-- Idempotente (IF NOT EXISTS / OR REPLACE) para reconstrução limpa de ambientes.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$ BEGIN
  CREATE TYPE public.payment_method AS ENUM ('dinheiro', 'pix', 'debito', 'credito');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE SEQUENCE IF NOT EXISTS public.sales_number_seq;
CREATE SEQUENCE IF NOT EXISTS public.purchase_orders_order_number_seq;

-- 1. Empresas e Usuários
CREATE TABLE IF NOT EXISTS public.companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  logo_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  phone text,
  pix_key text,
  address text,
  city_state text,
  receipt_footer text DEFAULT 'Obrigado e volte sempre!',
  manager_pin text,
  business_segment text NOT NULL DEFAULT 'general_retail',
  enabled_modules jsonb NOT NULL DEFAULT '["pdv","products","purchases","sales","customers","cash","finance","reports"]'::jsonb,
  offline_enabled boolean NOT NULL DEFAULT true,
  offline_max_hours integer NOT NULL DEFAULT 72,
  offline_max_sales integer NOT NULL DEFAULT 500
);

CREATE TABLE IF NOT EXISTS public.company_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  slug text NOT NULL,
  name text NOT NULL,
  is_system boolean NOT NULL DEFAULT false,
  can_sell boolean NOT NULL DEFAULT false,
  can_manage_products boolean NOT NULL DEFAULT false,
  can_move_stock boolean NOT NULL DEFAULT false,
  can_view_costs boolean NOT NULL DEFAULT false,
  cancel_sale_mode text NOT NULL DEFAULT 'none',
  discount_mode text NOT NULL DEFAULT 'none',
  max_discount_percent numeric NOT NULL DEFAULT 0,
  close_cash_mode text NOT NULL DEFAULT 'none',
  can_view_profits boolean NOT NULL DEFAULT false,
  manage_users_mode text NOT NULL DEFAULT 'none',
  can_configure_company boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_profiles (
  id uuid PRIMARY KEY,
  company_id uuid REFERENCES public.companies(id) ON DELETE SET NULL,
  role text NOT NULL DEFAULT 'admin',
  status text NOT NULL DEFAULT 'pendente',
  created_at timestamptz NOT NULL DEFAULT now(),
  full_name text,
  email text,
  role_id uuid REFERENCES public.company_roles(id) ON DELETE SET NULL,
  is_superadmin boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS public.company_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  email text NOT NULL,
  full_name text,
  role_id uuid NOT NULL REFERENCES public.company_roles(id) ON DELETE CASCADE,
  token uuid NOT NULL DEFAULT gen_random_uuid(),
  invited_by uuid,
  status text NOT NULL DEFAULT 'pendente',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Funções auxiliares de sessão e isolamento
CREATE OR REPLACE FUNCTION public.current_company_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT company_id FROM public.user_profiles WHERE id = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.auth_company_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.current_company_id();
$$;

CREATE OR REPLACE FUNCTION public.get_my_company_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.current_company_id();
$$;

CREATE OR REPLACE FUNCTION public.is_superadmin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT is_superadmin FROM public.user_profiles WHERE id = auth.uid() LIMIT 1), false);
$$;

CREATE OR REPLACE FUNCTION public.is_nexapdv_superadmin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_superadmin();
$$;

-- 2. Catálogo, Estoque e Fornecedores
CREATE TABLE IF NOT EXISTS public.product_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  parent_id uuid REFERENCES public.product_categories(id) ON DELETE SET NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.product_brands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid DEFAULT public.auth_company_id() REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  barcode text,
  category text NOT NULL DEFAULT 'Bebidas',
  price numeric NOT NULL,
  cost numeric NOT NULL DEFAULT 0,
  stock numeric NOT NULL DEFAULT 0,
  min_stock numeric NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  is_demo boolean NOT NULL DEFAULT false,
  image_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  is_favorite boolean NOT NULL DEFAULT false,
  category_id uuid REFERENCES public.product_categories(id) ON DELETE SET NULL,
  subcategory text,
  brand_id uuid REFERENCES public.product_brands(id) ON DELETE SET NULL,
  brand_name text,
  sku text,
  unit text NOT NULL DEFAULT 'UN',
  is_weighted boolean NOT NULL DEFAULT false,
  location text,
  ideal_stock numeric NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.product_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  name text NOT NULL,
  sku text,
  barcode text,
  price numeric,
  stock numeric NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.product_barcodes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  barcode text NOT NULL,
  label text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.product_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  batch_number text NOT NULL,
  expiration_date date,
  quantity numeric NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.product_price_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  changed_by uuid,
  old_price numeric,
  new_price numeric,
  old_cost numeric,
  new_cost numeric,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  trade_name text,
  cnpj text,
  phone text,
  email text,
  contact_name text,
  category text,
  payment_terms text,
  notes text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.purchase_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  order_number integer NOT NULL DEFAULT nextval('public.purchase_orders_order_number_seq'),
  supplier_id uuid REFERENCES public.suppliers(id) ON DELETE SET NULL,
  supplier_name text NOT NULL,
  status text NOT NULL DEFAULT 'draft',
  invoice_number text,
  invoice_key text,
  total_amount numeric NOT NULL DEFAULT 0,
  due_date date,
  notes text,
  received_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.purchase_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  purchase_order_id uuid NOT NULL REFERENCES public.purchase_orders(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  product_name text NOT NULL,
  quantity numeric NOT NULL DEFAULT 0,
  received_quantity numeric NOT NULL DEFAULT 0,
  returned_quantity numeric NOT NULL DEFAULT 0,
  unit_cost numeric NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- 3. Caixa, Vendas e Devoluções
CREATE TABLE IF NOT EXISTS public.cash_registers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  terminal_code text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.cash_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid DEFAULT public.auth_company_id() REFERENCES public.companies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid(),
  opened_at timestamptz NOT NULL DEFAULT now(),
  opening_amount numeric NOT NULL DEFAULT 0,
  closed_at timestamptz,
  counted_amount numeric,
  expected_amount numeric,
  difference_amount numeric,
  status text NOT NULL DEFAULT 'aberto',
  notes text,
  register_id uuid REFERENCES public.cash_registers(id) ON DELETE SET NULL,
  terminal_name text,
  shift_label text NOT NULL DEFAULT 'Integral',
  blind_closing boolean NOT NULL DEFAULT false,
  difference_justification text,
  manager_reviewed_by uuid,
  manager_reviewed_at timestamptz,
  manager_review_notes text
);

CREATE TABLE IF NOT EXISTS public.cash_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.cash_sessions(id) ON DELETE CASCADE,
  kind text NOT NULL,
  amount numeric NOT NULL,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  user_id uuid
);

CREATE TABLE IF NOT EXISTS public.sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number bigint NOT NULL DEFAULT nextval('public.sales_number_seq'),
  company_id uuid DEFAULT public.auth_company_id() REFERENCES public.companies(id) ON DELETE CASCADE,
  session_id uuid REFERENCES public.cash_sessions(id) ON DELETE SET NULL,
  user_id uuid NOT NULL DEFAULT auth.uid(),
  subtotal numeric NOT NULL DEFAULT 0,
  discount numeric NOT NULL DEFAULT 0,
  total numeric NOT NULL DEFAULT 0,
  total_amount numeric NOT NULL DEFAULT 0,
  payment_method text NOT NULL,
  amount_paid numeric NOT NULL DEFAULT 0,
  change_amount numeric NOT NULL DEFAULT 0,
  customer_name text,
  customer_address text,
  customer_phone text,
  status text NOT NULL DEFAULT 'concluida',
  created_at timestamptz NOT NULL DEFAULT now(),
  cash_session_id uuid,
  idempotency_key uuid,
  surcharge_amount numeric NOT NULL DEFAULT 0,
  delivery_fee numeric NOT NULL DEFAULT 0,
  service_fee numeric NOT NULL DEFAULT 0,
  remaining_balance numeric NOT NULL DEFAULT 0,
  split_people integer NOT NULL DEFAULT 1,
  receipt_number bigint,
  print_count integer NOT NULL DEFAULT 0,
  last_printed_at timestamptz,
  surcharge numeric NOT NULL DEFAULT 0,
  remaining_amount numeric NOT NULL DEFAULT 0,
  client_operation_id uuid,
  synced_from_offline boolean NOT NULL DEFAULT false,
  offline_created_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.sale_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id uuid NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  product_name text NOT NULL DEFAULT '',
  quantity numeric NOT NULL,
  unit_price numeric NOT NULL DEFAULT 0,
  price numeric NOT NULL DEFAULT 0,
  total numeric NOT NULL DEFAULT 0,
  refunded_qty integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.sale_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  sale_id uuid NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  payment_method text,
  amount numeric NOT NULL,
  installments integer NOT NULL DEFAULT 1,
  card_fee_percent numeric NOT NULL DEFAULT 0,
  card_fee_amount numeric NOT NULL DEFAULT 0,
  net_amount numeric NOT NULL DEFAULT 0,
  reference_code text,
  reconciled boolean NOT NULL DEFAULT false,
  reconciled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  method text
);

CREATE TABLE IF NOT EXISTS public.sale_refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  sale_id uuid NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  operator_id uuid NOT NULL DEFAULT auth.uid(),
  authorized_by_role text NOT NULL DEFAULT 'gerente',
  refund_type text NOT NULL,
  refunded_amount numeric NOT NULL,
  refund_reason text NOT NULL,
  idempotency_key uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.sale_refund_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  refund_id uuid NOT NULL REFERENCES public.sale_refunds(id) ON DELETE CASCADE,
  sale_item_id uuid NOT NULL REFERENCES public.sale_items(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  quantity integer NOT NULL,
  unit_price numeric NOT NULL,
  subtotal numeric NOT NULL,
  returned_to_stock boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS public.stock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  kind text NOT NULL,
  quantity integer NOT NULL,
  reason text,
  sale_id uuid REFERENCES public.sales(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 4. CRM, Clientes, Cupons e Pedidos por Segmento
CREATE TABLE IF NOT EXISTS public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  phone text,
  email text,
  document text,
  birth_date date,
  address text,
  neighborhood text,
  city text,
  delivery_notes text,
  preferences text,
  points_balance integer NOT NULL DEFAULT 0,
  cashback_balance numeric NOT NULL DEFAULT 0,
  credit_limit numeric NOT NULL DEFAULT 0,
  fiado_balance numeric NOT NULL DEFAULT 0,
  consent_marketing boolean NOT NULL DEFAULT true,
  anonymized_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.customer_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  kind text NOT NULL,
  amount numeric NOT NULL DEFAULT 0,
  points integer NOT NULL DEFAULT 0,
  description text,
  due_date date,
  settled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.customer_credits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  customer_key text NOT NULL,
  customer_name text NOT NULL,
  balance numeric NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.discount_coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code text NOT NULL,
  description text,
  discount_type text NOT NULL DEFAULT 'percent',
  discount_value numeric NOT NULL DEFAULT 0,
  min_order_value numeric NOT NULL DEFAULT 0,
  max_uses integer,
  used_count integer NOT NULL DEFAULT 0,
  expires_at date,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.gift_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code text NOT NULL,
  initial_balance numeric NOT NULL,
  current_balance numeric NOT NULL,
  customer_name text,
  active boolean NOT NULL DEFAULT true,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.segment_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  segment text NOT NULL DEFAULT 'meal_prep',
  order_type text NOT NULL DEFAULT 'marmita',
  reference_label text NOT NULL,
  customer_name text,
  customer_phone text,
  delivery_address text,
  delivery_mode text NOT NULL DEFAULT 'pickup',
  size_or_variant text,
  items_summary text NOT NULL,
  total_amount numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- 5. Financeiro, Fiscal, Hardware e Integrações
CREATE TABLE IF NOT EXISTS public.bank_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  bank_name text,
  initial_balance numeric NOT NULL DEFAULT 0,
  current_balance numeric NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.cost_centers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  type text NOT NULL DEFAULT 'expense',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payment_fee_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  payment_method text NOT NULL,
  fee_percent numeric NOT NULL DEFAULT 0,
  extra_installment_percent numeric NOT NULL DEFAULT 0,
  settlement_days integer NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS public.card_receivables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  sale_id uuid REFERENCES public.sales(id) ON DELETE SET NULL,
  brand text NOT NULL DEFAULT 'Cartão',
  modality text NOT NULL DEFAULT 'credit',
  installments integer NOT NULL DEFAULT 1,
  gross_amount numeric NOT NULL DEFAULT 0,
  fee_percent numeric NOT NULL DEFAULT 0,
  net_amount numeric NOT NULL DEFAULT 0,
  expected_date date NOT NULL DEFAULT CURRENT_DATE,
  settled boolean NOT NULL DEFAULT false,
  settled_at timestamptz,
  bank_account_id uuid REFERENCES public.bank_accounts(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.financial_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'expense',
  expense_type text NOT NULL DEFAULT 'variable',
  category text NOT NULL DEFAULT 'Geral',
  cost_center_id uuid REFERENCES public.cost_centers(id) ON DELETE SET NULL,
  bank_account_id uuid REFERENCES public.bank_accounts(id) ON DELETE SET NULL,
  description text NOT NULL,
  party_name text,
  document_number text,
  amount numeric NOT NULL DEFAULT 0,
  due_date date NOT NULL DEFAULT CURRENT_DATE,
  paid boolean NOT NULL DEFAULT false,
  paid_at timestamptz,
  reconciled boolean NOT NULL DEFAULT false,
  reconciled_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.supplier_payables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  purchase_order_id uuid REFERENCES public.purchase_orders(id) ON DELETE SET NULL,
  supplier_name text NOT NULL,
  document_number text,
  description text,
  amount numeric NOT NULL DEFAULT 0,
  due_date date,
  paid boolean NOT NULL DEFAULT false,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.pix_charges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  sale_id uuid REFERENCES public.sales(id) ON DELETE SET NULL,
  txid text NOT NULL,
  provider text NOT NULL DEFAULT 'efi_asaas_mp',
  amount numeric NOT NULL,
  copy_paste text NOT NULL,
  qr_code_base64 text,
  status text NOT NULL DEFAULT 'pending',
  payer_name text,
  payer_document text,
  expires_at timestamptz NOT NULL,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.fiscal_settings (
  company_id uuid PRIMARY KEY REFERENCES public.companies(id) ON DELETE CASCADE,
  fiscal_enabled boolean NOT NULL DEFAULT false,
  environment text NOT NULL DEFAULT 'homologation',
  provider text NOT NULL DEFAULT 'focus_nfe',
  provider_token_hint text,
  cnpj text,
  ie text,
  im text,
  legal_name text,
  trade_name text,
  uf bpchar NOT NULL DEFAULT 'SP',
  city_ibge_code text,
  zip_code text,
  street text,
  street_number text,
  neighborhood text,
  tax_regime text NOT NULL DEFAULT 'simples_nacional',
  nfce_enabled boolean NOT NULL DEFAULT true,
  nfce_series integer NOT NULL DEFAULT 1,
  nfce_next_number integer NOT NULL DEFAULT 1,
  nfce_csc_id text,
  nfce_csc_token text,
  nfe_enabled boolean NOT NULL DEFAULT false,
  nfe_series integer NOT NULL DEFAULT 1,
  nfe_next_number integer NOT NULL DEFAULT 1,
  cert_subject text,
  cert_expires_at date,
  cert_status text NOT NULL DEFAULT 'missing',
  accountant_validated boolean NOT NULL DEFAULT false,
  accountant_name text,
  accountant_crc text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.product_fiscal_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  ncm text NOT NULL DEFAULT '22021000',
  cest text,
  cfop_internal text NOT NULL DEFAULT '5102',
  cfop_interstate text NOT NULL DEFAULT '6102',
  origin_code smallint NOT NULL DEFAULT 0,
  csosn text DEFAULT '102',
  cst_icms text DEFAULT '00',
  icms_rate numeric NOT NULL DEFAULT 0,
  pis_cst text NOT NULL DEFAULT '49',
  cofins_cst text NOT NULL DEFAULT '49',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.fiscal_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  sale_id uuid REFERENCES public.sales(id) ON DELETE SET NULL,
  doc_model text NOT NULL,
  environment text NOT NULL DEFAULT 'homologation',
  series integer NOT NULL DEFAULT 1,
  doc_number integer NOT NULL,
  access_key bpchar,
  protocol_number text,
  status text NOT NULL DEFAULT 'draft',
  rejection_reason text,
  customer_document text,
  customer_name text,
  total_amount numeric NOT NULL DEFAULT 0,
  xml_authorized text,
  xml_cancellation text,
  cancellation_reason text,
  cancellation_protocol text,
  cancelled_at timestamptz,
  issued_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.hardware_profiles (
  company_id uuid PRIMARY KEY REFERENCES public.companies(id) ON DELETE CASCADE,
  scale_enabled boolean NOT NULL DEFAULT false,
  scale_protocol text NOT NULL DEFAULT 'toledo_prix',
  scale_baud_rate integer NOT NULL DEFAULT 9600,
  scale_barcode_mode text NOT NULL DEFAULT 'weight',
  drawer_enabled boolean NOT NULL DEFAULT false,
  drawer_open_on_cash boolean NOT NULL DEFAULT true,
  drawer_escpos_hex text NOT NULL DEFAULT '1B700019FA',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.receipt_settings (
  company_id uuid PRIMARY KEY REFERENCES public.companies(id) ON DELETE CASCADE,
  store_name text NOT NULL DEFAULT 'SUA EMPRESA',
  cnpj text,
  address text,
  phone text,
  logo_url text,
  paper_width text NOT NULL DEFAULT '58mm',
  footer_message text NOT NULL DEFAULT 'Obrigado pela preferência!',
  show_barcode boolean NOT NULL DEFAULT true,
  printer_name text,
  silent_print boolean NOT NULL DEFAULT false,
  auto_print_on_sale boolean NOT NULL DEFAULT true,
  next_receipt_number bigint NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now(),
  pix_key text,
  city text
);
CREATE TABLE IF NOT EXISTS public.api_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  key_prefix text NOT NULL,
  key_hash text NOT NULL,
  scopes text[] NOT NULL DEFAULT ARRAY['products:read','stock:write','orders:write','sales:read'],
  active boolean NOT NULL DEFAULT true,
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.integration_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  provider text NOT NULL,
  category text NOT NULL,
  display_name text NOT NULL,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  active boolean NOT NULL DEFAULT false,
  last_sync_at timestamptz,
  last_sync_status text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.webhook_endpoints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  url text NOT NULL,
  secret text NOT NULL,
  events text[] NOT NULL DEFAULT ARRAY['sale.created','stock.updated','order.created','pix.paid'],
  active boolean NOT NULL DEFAULT true,
  failure_count integer NOT NULL DEFAULT 0,
  last_triggered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.webhook_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  endpoint_id uuid REFERENCES public.webhook_endpoints(id) ON DELETE SET NULL,
  event_type text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  response_status integer,
  response_body text,
  success boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.offline_sync_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  terminal_id text NOT NULL,
  client_operation_id uuid NOT NULL,
  operation_type text NOT NULL DEFAULT 'sale',
  status text NOT NULL DEFAULT 'synced',
  payload jsonb NOT NULL,
  conflict_details text,
  resolved_by uuid,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- 6. SaaS, Assinaturas, Suporte, Auditoria e Blindagem RLS
CREATE TABLE IF NOT EXISTS public.saas_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  monthly_price numeric NOT NULL DEFAULT 0,
  max_registers integer NOT NULL DEFAULT 1,
  max_users integer NOT NULL DEFAULT 3,
  fiscal_included boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  setup_fee numeric NOT NULL DEFAULT 0,
  badge_label text,
  ideal_for text,
  sort_order integer NOT NULL DEFAULT 1,
  price_suffix text NOT NULL DEFAULT '/mês',
  setup_fee_label text,
  features jsonb NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS public.saas_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  plan_code text NOT NULL DEFAULT 'essencial',
  status text NOT NULL DEFAULT 'pending_activation',
  expires_at timestamptz,
  notes text,
  app_version text NOT NULL DEFAULT 'v1.20.0',
  last_seen_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  owner_name text,
  owner_document text,
  owner_phone text,
  owner_email text,
  contract_address text,
  billing_cycle text NOT NULL DEFAULT 'monthly',
  auto_renew boolean NOT NULL DEFAULT true,
  trial_ends_at timestamptz,
  grace_until timestamptz,
  applied_coupon text,
  discount_percent numeric NOT NULL DEFAULT 0,
  gateway_customer_id text,
  gateway_subscription_id text
);

CREATE TABLE IF NOT EXISTS public.saas_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  plan_code text NOT NULL,
  amount numeric NOT NULL,
  discount_amount numeric NOT NULL DEFAULT 0,
  final_amount numeric NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  payment_method text NOT NULL DEFAULT 'pix',
  gateway_event_id text,
  due_date timestamptz NOT NULL DEFAULT (now() + interval '3 days'),
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.saas_billing_settings (
  id integer PRIMARY KEY DEFAULT 1,
  receiver_name text NOT NULL DEFAULT 'NEXAPDV TECNOLOGIA',
  receiver_city text NOT NULL DEFAULT 'SAO PAULO',
  bank_name text NOT NULL DEFAULT 'Banco / Instituição',
  pix_key_type text NOT NULL DEFAULT 'cnpj',
  pix_key text NOT NULL DEFAULT '',
  gateway_provider text NOT NULL DEFAULT 'pix_manual',
  webhook_active boolean NOT NULL DEFAULT false,
  support_whatsapp text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.saas_coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  description text NOT NULL,
  discount_percent numeric NOT NULL DEFAULT 10,
  max_uses integer,
  used_count integer NOT NULL DEFAULT 0,
  valid_until timestamptz,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.saas_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  message text NOT NULL,
  severity text NOT NULL DEFAULT 'info',
  target_company_id uuid,
  active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.saas_changelog (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version text NOT NULL,
  title text NOT NULL,
  summary text NOT NULL,
  release_type text NOT NULL DEFAULT 'novidade',
  published_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.saas_feature_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL,
  votes integer NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'em_analise',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.saas_support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  user_email text NOT NULL,
  category text NOT NULL DEFAULT 'duvida',
  subject text NOT NULL,
  description text NOT NULL,
  priority text NOT NULL DEFAULT 'normal',
  status text NOT NULL DEFAULT 'aberto',
  admin_reply text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.saas_system_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid,
  log_type text NOT NULL DEFAULT 'error',
  app_version text NOT NULL DEFAULT 'v1.20.0',
  title text NOT NULL,
  details text,
  resolved boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid,
  user_id uuid DEFAULT auth.uid(),
  entity_type text NOT NULL,
  entity_id uuid,
  action text NOT NULL,
  old_data jsonb,
  new_data jsonb,
  details text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.security_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid DEFAULT auth.uid(),
  company_id uuid,
  event_type text NOT NULL,
  details text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.superadmin_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id uuid NOT NULL,
  admin_email text NOT NULL,
  target_company_id uuid,
  action text NOT NULL,
  justification text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.rate_limits (
  user_id uuid NOT NULL,
  action text NOT NULL,
  window_start timestamptz NOT NULL DEFAULT now(),
  request_count integer NOT NULL DEFAULT 1,
  PRIMARY KEY (user_id, action)
);

-- ==============================================================================
-- BLINDAGEM RLS (100% DAS TABELAS COM RLS ATIVO + CORREÇÃO DA AUDITORIA FASE 26)
-- ==============================================================================
DO $$ DECLARE tbl text; BEGIN
  FOR tbl IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
  END LOOP;
END $$;

-- Correção da política permissiva detectada na auditoria da Fase 26:
DROP POLICY IF EXISTS "features_admin_manage" ON public.saas_feature_requests;
CREATE POLICY "features_admin_manage" ON public.saas_feature_requests
  FOR UPDATE TO authenticated
  USING ((company_id = public.current_company_id()) OR public.is_superadmin())
  WITH CHECK ((company_id = public.current_company_id()) OR public.is_superadmin());

-- Proteção da tabela rate_limits (somente o próprio usuário ou service_role)
DROP POLICY IF EXISTS "rate_limits_self_access" ON public.rate_limits;
CREATE POLICY "rate_limits_self_access" ON public.rate_limits
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());