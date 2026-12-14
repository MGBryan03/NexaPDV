# Relatório de Auditoria — Etapa 36.1 (Inventário Completo & Divergências)

- **Data da auditoria:** 2026-12-14T17:08:00.931Z
- **Exportação do Supabase Dev:** 2026-12-04T18:45:56.194025+00:00
- **Migrations Supabase encontradas:** 50 arquivos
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
- `account_transfers`
- `api_audit_logs`
- `api_idempotency_keys`
- `api_rate_limit_buckets`
- `bank_account_movements`
- `company_data_governance_policies`
- `company_sale_counters`
- `financial_settlements`
- `fiscal_document_events`
- `fiscal_number_voids`
- `fiscal_providers`
- `fiscal_secrets`
- `integration_outbox_deliveries`
- `integration_outbox_events`
- `loyalty_ledger`
- `offline_authorizations`
- `offline_stock_divergences`
- `offline_terminals`
- `offline_verification_keys`
- `omnichannel_order_history`
- `omnichannel_order_items`
- `omnichannel_orders`
- `payment_providers`
- `payment_reconciliations`
- `payment_refunds`
- `payment_state_history`
- `payment_transactions`
- `payment_webhook_events`
- `platform_staff`
- `private_security`
- `product_external_mappings`
- `purchase_receipts`
- `purchase_returns`
- `sale_refund_allocations`
- `sale_reversals`
- `stock_ledger`
- `stock_reservations`
- `support_access_sessions`
- `user_company_memberships`

### 3.3. Existem no Supabase Remoto, mas faltam nas tipagens (`types.ts` / `database.ts`)
_Nenhuma divergência encontrada._

### 3.4. Usadas no Frontend/Serviços (`.from(...)`), mas INEXISTENTES no Supabase Remoto
- `offline_stock_divergences`
- `omnichannel_orders`
- `stock_ledger`
- `vw_commercial_sale_facts`
- `vw_inventory_valuation`
- `vw_managerial_dre_summary`

### 3.5. Usadas no Frontend/Serviços (`.from(...)`), mas SEM tipagem TypeScript
_Nenhuma divergência encontrada._

---

## 4. Divergências de Funções SQL e RPCs

### 4.1. Existem no Supabase Remoto, mas NÃO aparecem em `supabase/migrations/`
- `apply_signup_segment_metadata`
- `audit_cash_movement`
- `audit_product_price_changes`
- `audit_sale_discount`
- `can_access_support_company`
- `finalize_sale`
- `finalize_sale_v2`
- `handle_new_user`
- `protect_ticket_admin_reply`
- `protect_user_profile_changes`
- `superadmin_list_companies`
- `text_eq_uuid`
- `trg_company_seed_roles`
- `trg_log_product_price_change`
- `uuid_eq_text`

### 4.2. Existem em `supabase/migrations/`, mas NÃO estão no Supabase Remoto
- `adjust_stock_external_tx`
- `apply_bank_account_movement`
- `apply_fiscal_provider_result_tx`
- `apply_settlement_cash_effect`
- `apply_stock_movement_tx`
- `approve_fiscal_production_tx`
- `approve_purchase_order_tx`
- `assert_fiscal_config_permission`
- `assert_omnichannel_actor`
- `assert_same_tenant_fk`
- `assert_server_only_context`
- `audit_saas_config_changes`
- `audit_tenant_duplicates`
- `cancel_purchase_order_tx`
- `capture_and_protect_sale_item_snapshot`
- `capture_and_protect_sale_snapshot`
- `cash_close_mode`
- `cash_session_summary_data`
- `claim_outbox_deliveries`
- `close_cash_session_tx`
- `commercial_indicators_json`
- `company_purge_delete_authorized`
- `compensate_omnichannel_cancellation`
- `complete_outbox_delivery`
- `configure_fiscal_provider_tx`
- `confirm_omnichannel_payment_tx`
- `consume_api_rate_limit_tx`
- `create_bank_account_tx`
- `create_financial_entry_tx`
- `create_omnichannel_order_tx`
- `create_payment_refund_tx`
- `create_product_variant_tx`
- `create_products_with_opening_stock_tx`
- `create_purchase_order_tx`
- `create_sale_remaining_title_tx`
- `create_webhook_endpoint`
- `enforce_active_license_for_write`
- `enforce_company_plan_modules`
- `enforce_plan_branch_limit`
- `enforce_plan_register_limit`
- `enforce_plan_user_limit`
- `enforce_sale_item_precision`
- `enforce_sale_payment_precision`
- `enforce_sale_precision`
- `enforce_same_company_purchase_item`
- `enforce_same_company_sale_item`
- `enforce_tenant_company_id`
- `enforce_verified_fiscal_authorization`
- `enforce_verified_pix_confirmation`
- `enforce_webhook_endpoint_url_safety`
- `enqueue_channel_price_outbox_event`
- `enqueue_outbox_test_event`
- `enqueue_product_outbox_event`
- `export_customer_personal_data`
- `financial_actor_company`
- `fiscal_document_transition_allowed`
- `generate_payment_reconciliation`
- `get_cash_flow_realized`
- `get_cash_session_summary`
- `get_commercial_indicators`
- `get_company_license_state`
- `get_dashboard_indicators`
- `get_dre_report`
- `get_fiscal_config_tx`
- `get_platform_role`
- `guard_bank_account_mutation`
- `guard_card_receivable_settlement`
- `guard_cash_movement_mutation`
- `guard_cash_session_mutation`
- `guard_closed_cash_register_session`
- `guard_company_timezone`
- `guard_direct_product_stock_update`
- `guard_direct_variant_stock_update`
- `guard_financial_entry_mutation`
- `guard_financial_ledger_mutation`
- `guard_fiscal_providers_direct_write`
- `guard_fiscal_settings_sensitive`
- `guard_immutable_audit_logs`
- `guard_immutable_cash_movements`
- `guard_immutable_stock_history`
- `guard_omnichannel_order_mutation`
- `guard_product_opening_stock`
- `guard_purchase_order_item_mutation`
- `guard_purchase_order_mutation`
- `guard_purchase_receipt_mutation`
- `guard_segment_order_transition`
- `guard_sensitive_cash_session_mutation`
- `guard_sensitive_membership_mutation`
- `guard_sensitive_payment_mutation`
- `guard_sensitive_sale_mutation`
- `guard_sensitive_stock_reservation_mutation`
- `guard_sensitive_subscription_mutation`
- `guard_supplier_payable_receipt_link`
- `guard_supplier_payable_settlement`
- `guard_user_profile_security`
- `has_company_module`
- `has_company_permission`
- `is_company_operational`
- `is_nexa_admin`
- `is_nexa_staff`
- `is_own_company_cash_session`
- `is_own_company_product`
- `is_own_company_refund`
- `is_own_company_sale`
- `is_trusted_mutation`
- `list_pending_reconciliations`
- `mask_pii_value`
- `materialize_outbox_deliveries`
- `materialize_outbox_deliveries_impl`
- `omnichannel_dimensions`
- `omnichannel_order_response`
- `open_cash_session_tx`
- `outbox_backoff_seconds`
- `outbox_endpoint_subscribes`
- `outbox_is_permanent_failure`
- `outbox_queue_health`
- `outbox_recent_events`
- `payment_status_rank`
- `prepare_fiscal_document_tx`
- `prevent_ambiguous_company_barcode`
- `prevent_audit_log_mutation`
- `prevent_delete_with_commercial_history`
- `prevent_superadmin_flag_escalation`
- `process_customer_lgpd_erasure`
- `process_verified_pix_webhook_tx`
- `provision_default_company_roles`
- `purchasing_actor_company_id`
- `purge_company_tx`
- `receive_purchase_order_tx`
- `recompute_outbox_event_status`
- `record_audit_event`
- `record_offline_stock_divergence`
- `record_omnichannel_event`
- `record_sale_payments_tx`
- `recover_customer_snapshot`
- `redact_sensitive_text`
- `register_cash_movement_tx`
- `register_purchase_return_tx`
- `release_expired_stock_reservations`
- `reprocess_outbox_event`
- `request_support_access_session`
- `reverse_sale_tx`
- `revoke_support_access_session`
- `rotate_api_key_tx`
- `run_commercial_integrity_audit`
- `sale_reversal_authorization_mode`
- `sale_reversal_result`
- `sanitize_audit_jsonb`
- `save_fiscal_settings_tx`
- `schedule_outbox_processor`
- `set_financial_entry_reconciled_tx`
- `set_fiscal_emission_enabled_tx`
- `settle_card_receivable_tx`
- `settle_financial_entry_tx`
- `settle_omnichannel_receipt_entry`
- `settle_pending_provider_refund_tx`
- `settle_supplier_payable_tx`
- `superadmin_verify_access`
- `switch_active_company`
- `sync_profile_to_memberships`
- `sync_sale_payment_methods_snapshot`
- `sync_user_profile_auth_lifecycle`
- `touch_webhook_endpoint_updated_at`
- `transfer_between_accounts_tx`
- `transition_omnichannel_order_tx`
- `trg_audit_logs_before_insert`
- `trg_companies_provision_roles`
- `trg_security_logs_before_insert`
- `trg_settle_omnichannel_receipt`
- `validate_integration_license`
- `validate_online_order_tenant_links`
- `validate_product_tenant_links`
- `validate_product_variant_tenant_links`
- `validate_purchase_order_tenant_links`
- `validate_sale_payment_tenant_links`
- `validate_sale_tenant_links`
- `validate_stock_movement_tenant_links`
- `validate_stock_reservation_tenant_links`
- `validate_user_profile_tenant_links`
- `verify_fiscal_homologation_tx`

### 4.3. Chamadas no Código (`.rpc(...)`), mas INEXISTENTES no Supabase Remoto
- `apply_stock_movement_tx`
- `approve_purchase_order_tx`
- `cancel_purchase_order_tx`
- `close_cash_session_tx`
- `confirm_omnichannel_payment_tx`
- `create_bank_account_tx`
- `create_financial_entry_tx`
- `create_product_variant_tx`
- `create_products_with_opening_stock_tx`
- `create_purchase_order_tx`
- `create_sale_remaining_title_tx`
- `create_webhook_endpoint`
- `enqueue_outbox_test_event`
- `export_customer_personal_data`
- `get_cash_flow_realized`
- `get_cash_session_summary`
- `get_commercial_indicators`
- `get_company_license_state`
- `get_dashboard_indicators`
- `get_dre_report`
- `get_fiscal_config_tx`
- `list_pending_reconciliations`
- `open_cash_session_tx`
- `outbox_queue_health`
- `outbox_recent_events`
- `process_customer_lgpd_erasure`
- `receive_purchase_order_tx`
- `record_audit_event`
- `recover_customer_snapshot`
- `register_cash_movement_tx`
- `register_purchase_return_tx`
- `reprocess_outbox_event`
- `request_support_access_session`
- `reverse_sale_tx`
- `revoke_support_access_session`
- `run_commercial_integrity_audit`
- `save_fiscal_settings_tx`
- `set_financial_entry_reconciled_tx`
- `settle_card_receivable_tx`
- `settle_financial_entry_tx`
- `settle_pending_provider_refund_tx`
- `settle_supplier_payable_tx`
- `superadmin_verify_access`
- `transfer_between_accounts_tx`
- `transition_omnichannel_order_tx`

### 4.4. Chamadas no Código (`.rpc(...)`), mas SEM tipagem TypeScript
- `allocate_next_receipt_number`
- `apply_stock_movement_tx`
- `approve_purchase_order_tx`
- `cancel_purchase_order_tx`
- `checkout_sale_v2`
- `close_cash_session_tx`
- `confirm_omnichannel_payment_tx`
- `create_bank_account_tx`
- `create_financial_entry_tx`
- `create_product_variant_tx`
- `create_products_with_opening_stock_tx`
- `create_purchase_order_tx`
- `create_sale_remaining_title_tx`
- `create_webhook_endpoint`
- `enqueue_outbox_test_event`
- `export_customer_personal_data`
- `get_cash_flow_realized`
- `get_cash_session_summary`
- `get_commercial_indicators`
- `get_company_cash_registers`
- `get_company_license_state`
- `get_company_payment_fees`
- `get_dashboard_indicators`
- `get_dre_report`
- `get_fiscal_config_tx`
- `get_my_permissions`
- `get_top_selling_products`
- `invite_company_member`
- `list_company_roles`
- `list_company_team`
- `list_pending_reconciliations`
- `open_cash_session_tx`
- `outbox_queue_health`
- `outbox_recent_events`
- `process_customer_lgpd_erasure`
- `receive_purchase_order_tx`
- `record_audit_event`
- `recover_customer_snapshot`
- `register_cash_movement_tx`
- `register_purchase_return_tx`
- `register_receipt_print`
- `reprocess_outbox_event`
- `request_support_access_session`
- `reverse_sale_tx`
- `review_cash_session`
- `revoke_member_sessions`
- `revoke_support_access_session`
- `run_commercial_integrity_audit`
- `save_fiscal_settings_tx`
- `set_financial_entry_reconciled_tx`
- `set_manager_pin`
- `settle_card_receivable_tx`
- `settle_financial_entry_tx`
- `settle_pending_provider_refund_tx`
- `settle_supplier_payable_tx`
- `superadmin_create_announcement`
- `superadmin_get_overview`
- `superadmin_inspect_company`
- `superadmin_update_subscription`
- `superadmin_verify_access`
- `toggle_product_favorite`
- `transfer_between_accounts_tx`
- `transition_omnichannel_order_tx`
- `update_company_member`
- `upsert_company_role`

---

## 5. Views, Enums, Storage & Extensões (Remoto vs Migrations)
- **Views no Remoto:** Nenhuma
- **Views nas Migrations:** vw_managerial_dre_summary, vw_product_availability, vw_commercial_sale_facts, vw_inventory_valuation
- **Enums no Remoto:** payment_method
- **Enums nas Migrations:** payment_method
- **Buckets Storage:** Nenhum
- **Extensões Instaladas:** pg_stat_statements@1.11, pgcrypto@1.3, plpgsql@1.0, supabase_vault@0.3.2, uuid-ossp@1.1
- **Tabelas mapeadas no Drizzle:** Nenhum schema Drizzle ativo
