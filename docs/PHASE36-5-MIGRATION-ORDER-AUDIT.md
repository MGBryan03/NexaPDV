# Auditoria Real de Ordem & Dependências das Migrações — Etapa 36.5

- **Total de migrations analisadas:** 50
- **Total de dependências reais quebradas:** 0

| Ordem | Arquivo | Tabelas | Funções | Triggers | Policies | Alertas Reais |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: |
| 1 | `202612040001_baseline_schema_v1_20.sql` | 60 | 5 | 0 | 2 | ✅ 0 |
| 2 | `202612040002_phase27_security_rls_rbac_hardening.sql` | 0 | 5 | 3 | 5 | ✅ 0 |
| 3 | `202612040003_phase28_nexa_connect_omnichannel.sql` | 7 | 4 | 1 | 0 | ✅ 0 |
| 4 | `202612040004_phase29_payment_security_pix_reconciliation.sql` | 6 | 5 | 0 | 1 | ✅ 0 |
| 5 | `202612040005_phase30_fiscal_security_provider_architecture.sql` | 3 | 3 | 1 | 0 | ✅ 0 |
| 6 | `202612040006_phase31_offline_sync_reconciliation.sql` | 2 | 1 | 0 | 0 | ✅ 0 |
| 7 | `202612040007_phase32_commercial_financial_integrity.sql` | 5 | 4 | 2 | 0 | ✅ 0 |
| 8 | `202612040008_phase33_performance_indexes.sql` | 0 | 0 | 0 | 0 | ✅ 0 |
| 9 | `202612040009_phase36_3_naming_and_functions_consolidation.sql` | 0 | 10 | 0 | 0 | ✅ 0 |
| 10 | `202612040010_phase36_4_rpc_consolidation_and_hardening.sql` | 0 | 23 | 0 | 0 | ✅ 0 |
| 11 | `202612040011_phase36_6_tenant_relational_integrity.sql` | 0 | 11 | 12 | 0 | ✅ 0 |
| 12 | `202612040012_phase36_7_data_types_and_precision.sql` | 0 | 3 | 3 | 0 | ✅ 0 |
| 13 | `202612040013_phase36_8_tenant_uniqueness_and_dedup_audit.sql` | 0 | 2 | 1 | 0 | ✅ 0 |
| 14 | `202612040014_phase36_9_historical_sale_snapshots.sql` | 0 | 3 | 3 | 0 | ✅ 0 |
| 15 | `202612040015_phase36_13_fix_refund_stock_movement.sql` | 0 | 1 | 0 | 0 | ✅ 0 |
| 16 | `202612040016_phase37_1_auth_lifecycle_and_revocation.sql` | 0 | 9 | 1 | 0 | ✅ 0 |
| 17 | `202612040017_phase37_2_company_identity_and_tenant_lockdown.sql` | 1 | 7 | 1 | 2 | ✅ 0 |
| 18 | `202612040018_phase37_3_granular_rbac_rls_policies.sql` | 0 | 4 | 0 | 64 | ✅ 0 |
| 19 | `202612040019_phase37_4_definitive_permission_matrix.sql` | 0 | 3 | 1 | 0 | ✅ 0 |
| 20 | `202612040020_phase37_5_protect_sensitive_records.sql` | 0 | 13 | 15 | 0 | ✅ 0 |
| 21 | `202612040021_phase37_6_security_definer_hardening.sql` | 0 | 1 | 0 | 0 | ✅ 0 |
| 22 | `202612040022_phase37_7_server_only_functions.sql` | 0 | 1 | 0 | 0 | ✅ 0 |
| 23 | `202612050001_phase37_9_nexa_connect_hardening.sql` | 2 | 4 | 0 | 1 | ✅ 0 |
| 24 | `202612050002_fix_server_only_context_secret_keys.sql` | 0 | 1 | 0 | 0 | ✅ 0 |
| 25 | `202612050003_grant_service_role_schema_privileges.sql` | 0 | 0 | 0 | 0 | ✅ 0 |
| 26 | `202612050004_phase37_10_external_webhooks_hardening.sql` | 0 | 2 | 1 | 0 | ✅ 0 |
| 27 | `202612050005_phase37_11_superadmin_hardening.sql` | 2 | 13 | 3 | 2 | ✅ 0 |
| 28 | `202612050006_fix_superadmin_inspect_document_col.sql` | 0 | 1 | 0 | 0 | ✅ 0 |
| 29 | `202612050007_phase37_12_licensing_and_subscriptions.sql` | 0 | 10 | 3 | 0 | ✅ 0 |
| 30 | `202612050008_order_company_plan_modules_trigger.sql` | 0 | 0 | 1 | 0 | ✅ 0 |
| 31 | `202612050009_grant_cash_registers_rls.sql` | 0 | 0 | 0 | 2 | ✅ 0 |
| 32 | `202612050010_allow_offline_pending_sales_rls.sql` | 0 | 0 | 0 | 2 | ✅ 0 |
| 33 | `202612050011_phase37_13_offline_authorizations.sql` | 1 | 0 | 0 | 1 | ✅ 0 |
| 34 | `202612050012_private_offline_signing_keys.sql` | 2 | 0 | 0 | 1 | ✅ 0 |
| 35 | `202612060001_phase37_14_data_protection_and_immutable_audit.sql` | 2 | 9 | 5 | 2 | ✅ 0 |
| 36 | `202612060002_phase37_15_pix_charges_hardening.sql` | 0 | 1 | 1 | 0 | ✅ 0 |
| 37 | `202612130001_phase38_1_compras_transacionais.sql` | 1 | 11 | 4 | 1 | ✅ 0 |
| 38 | `202612130002_phase38_2_nucleo_estoque.sql` | 0 | 12 | 2 | 0 | ✅ 0 |
| 39 | `202612130003_phase38_3_checkout_pagamentos.sql` | 1 | 5 | 2 | 0 | ✅ 0 |
| 40 | `202612130004_phase38_4_reversao_unificada.sql` | 1 | 6 | 0 | 1 | ✅ 0 |
| 41 | `202612130005_phase38_5_pedidos_externos_whitelabel.sql` | 0 | 16 | 3 | 0 | ✅ 0 |
| 42 | `202612130006_phase38_6_caixa_financeiro_dre.sql` | 2 | 31 | 10 | 0 | ✅ 0 |
| 43 | `202612130007_phase38_7_relatorios_definicao_unica.sql` | 0 | 3 | 0 | 0 | ✅ 0 |
| 44 | `202612130008_phase38_8_outbox_automatica.sql` | 1 | 15 | 1 | 0 | ✅ 0 |
| 45 | `202612140001_phase38_10_fiscal_bloqueado_homologacao.sql` | 1 | 12 | 2 | 0 | ✅ 0 |
| 46 | `202612140002_phase38_11_homologacao_correcoes.sql` | 0 | 3 | 1 | 0 | ✅ 0 |
| 47 | `202612140003_phase38_12_cash_movements_kind.sql` | 0 | 0 | 0 | 0 | ✅ 0 |
| 48 | `202612140004_phase38_12_schedule_outbox_processor.sql` | 0 | 1 | 0 | 0 | ✅ 0 |
| 49 | `202612140005_phase38_13_company_purge_maintenance.sql` | 0 | 13 | 0 | 0 | ✅ 0 |
| 50 | `202612140006_phase38_14_company_purge_audit_fk.sql` | 0 | 2 | 0 | 0 | ✅ 0 |

## Detalhamento de Dependências Reais Fora de Ordem

_Nenhuma dependência quebrada! Toda a sequência de migrations pode ser executada do zero._
