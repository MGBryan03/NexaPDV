# Relatório de Auditoria — Etapa 36.1 (Inventário Completo & Divergências)

- **Data da auditoria:** 2026-12-04T18:51:12.494Z
- **Exportação do Supabase Dev:** 2026-12-04T18:45:56.194025+00:00
- **Migrations Supabase encontradas:** 8 arquivos
- **Arquivos Drizzle encontrados:** 2 arquivos
- **Arquivos de Tipos encontrados:** src\integrations\supabase\types.ts, src\types\database.ts

---

## 1. Resumo Quantitativo do Banco Remoto (Supabase Dev)

| Categoria | Quantidade |
| :--- | :---: |
| Tabelas (`public`) | 60 |
| Colunas (`public`) | 693 |
| Constraints (PK, FK, UNIQUE, CHECK) | 673 |
| Índices (`public`) | 104 |
| Triggers (`public`) | 13 |
| Funções SQL & RPCs (`public`) | 51 |
| Views (`public`) | 0 |
| Enums (`public`) | 1 |
| Políticas RLS (`public` + `storage`) | 117 |
| Buckets de Storage | 0 |
| Extensões PostgreSQL | 5 |

---

## 2. Alerta Crítico de Segurança: Tabelas Públicas SEM RLS Habilitado
_Todas as tabelas públicas possuem RLS habilitado._

---

## 3. Divergências de Tabelas

### 3.1. Existem no Supabase Remoto, mas NÃO aparecem em `supabase/migrations/`
*(Risco alto: estruturas criadas manualmente no painel que quebram a reprodutibilidade)*
_Nenhuma divergência encontrada._

### 3.2. Existem em `supabase/migrations/`, mas NÃO estão no Supabase Remoto
- `api_idempotency_keys`
- `financial_settlements`
- `fiscal_document_events`
- `fiscal_number_voids`
- `fiscal_providers`
- `integration_outbox_events`
- `loyalty_ledger`
- `offline_stock_divergences`
- `offline_terminals`
- `omnichannel_order_history`
- `omnichannel_order_items`
- `omnichannel_orders`
- `payment_providers`
- `payment_reconciliations`
- `payment_refunds`
- `payment_state_history`
- `payment_transactions`
- `payment_webhook_events`
- `product_external_mappings`
- `purchase_receipts`
- `sale_reversals`
- `stock_ledger`
- `stock_reservations`

### 3.3. Existem no Supabase Remoto, mas faltam nas tipagens (`types.ts` / `database.ts`)
- `api_keys`
- `audit_logs`
- `bank_accounts`
- `card_receivables`
- `cash_movements`
- `cash_registers`
- `cash_sessions`
- `companies`
- `company_invites`
- `company_roles`
- `cost_centers`
- `customer_credits`
- `customer_ledger`
- `customers`
- `discount_coupons`
- `financial_entries`
- `fiscal_documents`
- `fiscal_settings`
- `gift_cards`
- `hardware_profiles`
- `integration_connections`
- `offline_sync_logs`
- `payment_fee_configs`
- `pix_charges`
- `product_barcodes`
- `product_batches`
- `product_brands`
- `product_categories`
- `product_fiscal_profiles`
- `product_price_history`
- `product_variants`
- `products`
- `purchase_order_items`
- `purchase_orders`
- `rate_limits`
- `receipt_settings`
- `saas_announcements`
- `saas_billing_settings`
- `saas_changelog`
- `saas_coupons`
- `saas_feature_requests`
- `saas_invoices`
- `saas_plans`
- `saas_subscriptions`
- `saas_support_tickets`
- `saas_system_logs`
- `sale_payments`
- `sale_refund_items`
- `sale_refunds`
- `sales`
- `security_logs`
- `segment_orders`
- `stock_movements`
- `superadmin_audit_logs`
- `supplier_payables`
- `suppliers`
- `user_profiles`
- `webhook_deliveries`
- `webhook_endpoints`

### 3.4. Usadas no Frontend/Serviços (`.from(...)`), mas INEXISTENTES no Supabase Remoto
_Nenhuma divergência encontrada._

### 3.5. Usadas no Frontend/Serviços (`.from(...)`), mas SEM tipagem TypeScript
- `api_keys`
- `bank_accounts`
- `card_receivables`
- `cash_movements`
- `cash_registers`
- `cash_sessions`
- `companies`
- `company_invites`
- `cost_centers`
- `customer_credits`
- `customer_ledger`
- `customers`
- `discount_coupons`
- `financial_entries`
- `fiscal_documents`
- `fiscal_settings`
- `gift_cards`
- `hardware_profiles`
- `integration_connections`
- `payment_fee_configs`
- `pix_charges`
- `product_barcodes`
- `product_batches`
- `product_brands`
- `product_categories`
- `product_fiscal_profiles`
- `product_price_history`
- `product_variants`
- `products`
- `purchase_order_items`
- `purchase_orders`
- `receipt_settings`
- `saas_announcements`
- `saas_billing_settings`
- `saas_coupons`
- `saas_invoices`
- `saas_plans`
- `saas_subscriptions`
- `saas_support_tickets`
- `saas_system_logs`
- `sale_payments`
- `sales`
- `stock_movements`
- `supplier_payables`
- `suppliers`
- `user_profiles`
- `webhook_deliveries`
- `webhook_endpoints`

---

## 4. Divergências de Funções SQL e RPCs

### 4.1. Existem no Supabase Remoto, mas NÃO aparecem em `supabase/migrations/`
- `adjust_stock`
- `allocate_next_receipt_number`
- `apply_signup_segment_metadata`
- `audit_cash_movement`
- `audit_product_price_changes`
- `audit_sale_discount`
- `can_access_support_company`
- `cancel_sale`
- `check_rate_limit`
- `checkout_sale_v2`
- `finalize_sale`
- `finalize_sale_v2`
- `get_company_cash_registers`
- `get_company_payment_fees`
- `get_my_permissions`
- `get_top_selling_products`
- `handle_new_user`
- `invite_company_member`
- `list_company_roles`
- `list_company_team`
- `prevent_permanent_record_delete`
- `process_sale_refund`
- `protect_company_plan_fields`
- `protect_ticket_admin_reply`
- `protect_user_profile_changes`
- `protect_user_profile_critical_fields`
- `register_receipt_print`
- `review_cash_session`
- `revoke_member_sessions`
- `seed_default_company_roles`
- `set_manager_pin`
- `superadmin_create_announcement`
- `superadmin_get_overview`
- `superadmin_inspect_company`
- `superadmin_list_companies`
- `superadmin_set_company_segment`
- `superadmin_update_subscription`
- `text_eq_uuid`
- `toggle_product_favorite`
- `trg_company_seed_roles`
- `trg_log_product_price_change`
- `update_company_member`
- `upsert_company_role`
- `uuid_eq_text`

### 4.2. Existem em `supabase/migrations/`, mas NÃO estão no Supabase Remoto
- `apply_fiscal_provider_result_tx`
- `apply_stock_movement_tx`
- `create_omnichannel_order_tx`
- `create_payment_refund_tx`
- `enforce_same_company_purchase_item`
- `enforce_same_company_sale_item`
- `enforce_tenant_company_id`
- `enforce_verified_fiscal_authorization`
- `enqueue_product_outbox_event`
- `generate_payment_reconciliation`
- `guard_closed_cash_register_session`
- `guard_direct_product_stock_update`
- `guard_user_profile_security`
- `has_company_permission`
- `payment_status_rank`
- `prepare_fiscal_document_tx`
- `process_verified_pix_webhook_tx`
- `record_offline_stock_divergence`
- `record_sale_payments_tx`
- `release_expired_stock_reservations`
- `run_commercial_integrity_audit`
- `transition_omnichannel_order_tx`

### 4.3. Chamadas no Código (`.rpc(...)`), mas INEXISTENTES no Supabase Remoto
- `apply_stock_movement_tx`
- `record_offline_stock_divergence`
- `run_commercial_integrity_audit`

### 4.4. Chamadas no Código (`.rpc(...)`), mas SEM tipagem TypeScript
- `allocate_next_receipt_number`
- `apply_stock_movement_tx`
- `cancel_sale`
- `checkout_sale_v2`
- `finalize_sale`
- `get_company_cash_registers`
- `get_company_payment_fees`
- `get_my_permissions`
- `get_top_selling_products`
- `invite_company_member`
- `list_company_roles`
- `list_company_team`
- `process_sale_refund`
- `record_offline_stock_divergence`
- `register_receipt_print`
- `review_cash_session`
- `revoke_member_sessions`
- `run_commercial_integrity_audit`
- `set_manager_pin`
- `superadmin_create_announcement`
- `superadmin_get_overview`
- `superadmin_inspect_company`
- `superadmin_update_subscription`
- `toggle_product_favorite`
- `update_company_member`
- `upsert_company_role`

---

## 5. Views, Enums, Storage & Extensões (Remoto vs Migrations)
- **Views no Remoto:** Nenhuma
- **Views nas Migrations:** vw_managerial_dre_summary
- **Enums no Remoto:** payment_method
- **Enums nas Migrations:** payment_method
- **Buckets Storage:** Nenhum
- **Extensões Instaladas:** pg_stat_statements@1.11, pgcrypto@1.3, plpgsql@1.0, supabase_vault@0.3.2, uuid-ossp@1.1
- **Tabelas mapeadas no Drizzle:** Nenhum schema Drizzle ativo
