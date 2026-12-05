# Auditoria Real de Ordem & Dependências das Migrações — Etapa 36.5

- **Total de migrations analisadas:** 15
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

## Detalhamento de Dependências Reais Fora de Ordem

_Nenhuma dependência quebrada! Toda a sequência de migrations pode ser executada do zero._
