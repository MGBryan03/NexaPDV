# Auditoria Completa de Funções RPC — Etapa 36.4

- **Total de RPCs distintas chamadas no código:** 73
- **Total de funções no Supabase Dev:** 51

| Função RPC | No Remoto? | Nas Migrations? | Assinatura Remota | Chamadas no Código |
| :--- | :---: | :---: | :--- | :---: |
| `adjust_stock` | ✅ | ✅ | `(_product uuid, _kind text, _qty numeric, _reason text) -> void / (_kind text, _product uuid, _qty numeric, _reason text) -> void` | 2 |
| `allocate_next_receipt_number` | ✅ | ✅ | `(_sale_id uuid) -> bigint` | 1 |
| `apply_stock_movement_tx` | ❌ | ✅ | `_Ausente_` | 1 |
| `approve_purchase_order_tx` | ❌ | ✅ | `_Ausente_` | 1 |
| `cancel_purchase_order_tx` | ❌ | ✅ | `_Ausente_` | 1 |
| `checkout_sale_v2` | ✅ | ✅ | `(_items jsonb, _payments jsonb, _discount numeric, _surcharge numeric, _delivery_fee numeric, _service_fee numeric, _split_people integer, _allow_partial boolean, _idempotency_key text, _customer_name text, _customer_address text, _customer_phone text) -> TABLE(sale_id uuid, number bigint)` | 2 |
| `claim_outbox_deliveries` | ❌ | ✅ | `_Ausente_` | 2 |
| `close_cash_session_tx` | ❌ | ✅ | `_Ausente_` | 1 |
| `complete_outbox_delivery` | ❌ | ✅ | `_Ausente_` | 1 |
| `confirm_omnichannel_payment_tx` | ❌ | ✅ | `_Ausente_` | 2 |
| `consume_api_rate_limit_tx` | ❌ | ✅ | `_Ausente_` | 1 |
| `create_bank_account_tx` | ❌ | ✅ | `_Ausente_` | 1 |
| `create_financial_entry_tx` | ❌ | ✅ | `_Ausente_` | 1 |
| `create_omnichannel_order_tx` | ❌ | ✅ | `_Ausente_` | 1 |
| `create_product_variant_tx` | ❌ | ✅ | `_Ausente_` | 1 |
| `create_products_with_opening_stock_tx` | ❌ | ✅ | `_Ausente_` | 3 |
| `create_purchase_order_tx` | ❌ | ✅ | `_Ausente_` | 1 |
| `create_sale_remaining_title_tx` | ❌ | ✅ | `_Ausente_` | 1 |
| `create_webhook_endpoint` | ❌ | ✅ | `_Ausente_` | 1 |
| `enqueue_outbox_test_event` | ❌ | ✅ | `_Ausente_` | 1 |
| `export_customer_personal_data` | ❌ | ✅ | `_Ausente_` | 1 |
| `get_cash_flow_realized` | ❌ | ✅ | `_Ausente_` | 1 |
| `get_cash_session_summary` | ❌ | ✅ | `_Ausente_` | 1 |
| `get_commercial_indicators` | ❌ | ✅ | `_Ausente_` | 1 |
| `get_company_cash_registers` | ✅ | ✅ | `() -> jsonb` | 1 |
| `get_company_license_state` | ❌ | ✅ | `_Ausente_` | 3 |
| `get_company_payment_fees` | ✅ | ✅ | `() -> jsonb` | 1 |
| `get_dashboard_indicators` | ❌ | ✅ | `_Ausente_` | 1 |
| `get_dre_report` | ❌ | ✅ | `_Ausente_` | 1 |
| `get_fiscal_config_tx` | ❌ | ✅ | `_Ausente_` | 1 |
| `get_my_permissions` | ✅ | ✅ | `() -> jsonb` | 1 |
| `get_top_selling_products` | ✅ | ✅ | `(_limit integer) -> TABLE(product_id uuid, total_qty bigint)` | 1 |
| `invite_company_member` | ✅ | ✅ | `(_email text, _full_name text, _role_id uuid) -> uuid` | 1 |
| `list_company_roles` | ✅ | ✅ | `() -> jsonb` | 1 |
| `list_company_team` | ✅ | ✅ | `() -> jsonb` | 1 |
| `list_pending_reconciliations` | ❌ | ✅ | `_Ausente_` | 1 |
| `open_cash_session_tx` | ❌ | ✅ | `_Ausente_` | 1 |
| `outbox_queue_health` | ❌ | ✅ | `_Ausente_` | 2 |
| `outbox_recent_events` | ❌ | ✅ | `_Ausente_` | 1 |
| `process_customer_lgpd_erasure` | ❌ | ✅ | `_Ausente_` | 1 |
| `process_verified_pix_webhook_tx` | ❌ | ✅ | `_Ausente_` | 2 |
| `receive_purchase_order_tx` | ❌ | ✅ | `_Ausente_` | 1 |
| `record_audit_event` | ❌ | ✅ | `_Ausente_` | 1 |
| `recover_customer_snapshot` | ❌ | ✅ | `_Ausente_` | 1 |
| `register_cash_movement_tx` | ❌ | ✅ | `_Ausente_` | 1 |
| `register_purchase_return_tx` | ❌ | ✅ | `_Ausente_` | 1 |
| `register_receipt_print` | ✅ | ✅ | `(_sale_id uuid) -> integer` | 1 |
| `release_expired_stock_reservations` | ❌ | ✅ | `_Ausente_` | 1 |
| `reprocess_outbox_event` | ❌ | ✅ | `_Ausente_` | 1 |
| `request_support_access_session` | ❌ | ✅ | `_Ausente_` | 1 |
| `reverse_sale_tx` | ❌ | ✅ | `_Ausente_` | 1 |
| `review_cash_session` | ✅ | ✅ | `(_session_id uuid, _notes text) -> void` | 1 |
| `revoke_member_sessions` | ✅ | ✅ | `(_member_id uuid) -> void` | 1 |
| `revoke_support_access_session` | ❌ | ✅ | `_Ausente_` | 1 |
| `run_commercial_integrity_audit` | ❌ | ✅ | `_Ausente_` | 1 |
| `save_fiscal_settings_tx` | ❌ | ✅ | `_Ausente_` | 1 |
| `set_financial_entry_reconciled_tx` | ❌ | ✅ | `_Ausente_` | 1 |
| `set_manager_pin` | ✅ | ✅ | `(_new_pin text) -> void` | 1 |
| `settle_card_receivable_tx` | ❌ | ✅ | `_Ausente_` | 1 |
| `settle_financial_entry_tx` | ❌ | ✅ | `_Ausente_` | 1 |
| `settle_pending_provider_refund_tx` | ❌ | ✅ | `_Ausente_` | 1 |
| `settle_supplier_payable_tx` | ❌ | ✅ | `_Ausente_` | 2 |
| `superadmin_create_announcement` | ✅ | ✅ | `(_title text, _message text, _severity text, _target_company_id uuid, _justification text) -> void` | 1 |
| `superadmin_get_overview` | ✅ | ✅ | `() -> jsonb` | 1 |
| `superadmin_inspect_company` | ✅ | ✅ | `(_company_id uuid, _justification text) -> jsonb` | 1 |
| `superadmin_update_subscription` | ✅ | ✅ | `(_company_id uuid, _status text, _plan_code text, _expires_at timestamp with time zone, _notes text, _justification text, _owner_name text, _owner_document text, _owner_phone text, _owner_email text, _contract_address text) -> void / (_company_id uuid, _status text, _plan_code text, _expires_at timestamp with time zone, _notes text, _justification text) -> void` | 1 |
| `superadmin_verify_access` | ❌ | ✅ | `_Ausente_` | 1 |
| `toggle_product_favorite` | ✅ | ✅ | `(_product_id uuid) -> boolean` | 1 |
| `transfer_between_accounts_tx` | ❌ | ✅ | `_Ausente_` | 1 |
| `transition_omnichannel_order_tx` | ❌ | ✅ | `_Ausente_` | 3 |
| `update_company_member` | ✅ | ✅ | `(_member_id uuid, _role_id uuid, _status text) -> void` | 1 |
| `upsert_company_role` | ✅ | ✅ | `(_role_id uuid, _name text, _can_sell boolean, _can_manage_products boolean, _can_move_stock boolean, _can_view_costs boolean, _cancel_sale_mode text, _discount_mode text, _max_discount_percent numeric, _close_cash_mode text, _can_view_profits boolean, _manage_users_mode text, _can_configure_company boolean) -> uuid` | 1 |
| `validate_integration_license` | ❌ | ✅ | `_Ausente_` | 1 |

## Detalhamento por Função RPC

### `adjust_stock`
- `src/routes/_authenticated/produtos.tsx:337` → ` const { error } = await supabase.rpc("adjust_stock", { _kind: mvKind, _product: stockModalProduct.id, _qty: q, _reason: reasonText, }); if (error) throw error; `
- `src/routes/_authenticated/produtos.tsx:416` → ` const { error } = await supabase.rpc("adjust_stock", { _kind: "adjust", _product: productId, _qty: countedVal, _reason: "Inventário físico em lote", }); if (error) throw error; }`

### `allocate_next_receipt_number`
- `src/repositories/receipt.repository.ts:78` → ` const { data, error } = await supabase.rpc("allocate_next_receipt_number", { _sale_id: saleId || undefined, }); if (error) throw error; return Number(data || 1); } export async fu`

### `apply_stock_movement_tx`
- `src/services/commercial-reconciliation.service.ts:68` → ` const { data, error } = await supabase.rpc("apply_stock_movement_tx", { p_company_id: companyId, p_product_id: params.productId, p_movement_type: params.movementType, p_quantity_d`

### `approve_purchase_order_tx`
- `src/services/purchasing.service.ts:246` → ` const { data, error } = await supabase.rpc("approve_purchase_order_tx", { p_purchase_order_id: orderId, }); if (error) throw new Error(error.message); return data as unknown as Pu`

### `cancel_purchase_order_tx`
- `src/services/purchasing.service.ts:262` → ` const { data, error } = await supabase.rpc("cancel_purchase_order_tx", { p_purchase_order_id: orderId, p_reason: reason.trim(), }); if (error) throw new Error(error.message); retu`

### `checkout_sale_v2`
- `src/repositories/pdv.repository.ts:14` → ` const { data, error } = await supabase.rpc("checkout_sale_v2", { _items: params.items.map((i) => ({ id: i.product_id, qty: Number(i.quantity || 1), ...(typeof i.price === "number"`
- `src/services/payments.service.ts:52` → ` const { data, error } = await supabase.rpc("checkout_sale_v2", { _items: safeItems.map((i) => ({ id: i.id, variant_id: i.variant_id || undefined, qty: Number(i.qty || 1), price: N`

### `claim_outbox_deliveries`
- `supabase/functions/nexapdv-api/index.ts:1174` → ` const { data, error } = await supabase.rpc("claim_outbox_deliveries", { p_worker_id: workerId, p_limit: 25, p_lease_seconds: 180, p_company_id: companyId, }); if (error) { return `
- `supabase/functions/nexapdv-outbox-processor/index.ts:106` → ` const { data, error } = await supabase.rpc("claim_outbox_deliveries", { p_worker_id: workerId, p_limit: BATCH_SIZE, p_lease_seconds: LEASE_SECONDS, p_company_id: null, }); if (err`

### `close_cash_session_tx`
- `src/repositories/cash.repository.ts:150` → ` const { data, error } = await supabase.rpc("close_cash_session_tx", { _session_id: params.session_id, _counted_amount: params.counted_amount, _justification: params.difference_jus`

### `complete_outbox_delivery`
- `supabase/functions/_shared/outbox.ts:210` → ` const { data, error } = await supabase.rpc("complete_outbox_delivery", { p_delivery_id: delivery.delivery_id, p_worker_id: workerId, p_success: result.success, p_response_status: `

### `confirm_omnichannel_payment_tx`
- `src/services/omnichannel-orders.service.ts:152` → ` const { data, error } = await supabase.rpc("confirm_omnichannel_payment_tx", { p_company_id: companyId, p_order_id: params.orderId, p_evidence: { source: "manual", provider: "manu`
- `supabase/functions/nexapdv-api/index.ts:1074` → ` const { data, error } = await supabase.rpc("confirm_omnichannel_payment_tx", { p_company_id: companyId, p_order_id: orderId, p_evidence: evidence, p_actor: "api", p_idempotency_ke`

### `consume_api_rate_limit_tx`
- `supabase/functions/nexapdv-api/index.ts:492` → ` const { data: rlData, error: rlError } = await supabase.rpc("consume_api_rate_limit_tx", { p_api_key_id: apiKey.id, p_limit_per_min: configuredLimit, }); const rlAllowed = rlError`

### `create_bank_account_tx`
- `src/services/financial-erp.service.ts:192` → ` const { error } = await supabase.rpc("create_bank_account_tx", { _name: params.name.trim(), _bank_name: params.bank_name?.trim() || undefined, _initial_balance: Number(params.init`

### `create_financial_entry_tx`
- `src/services/financial-erp.service.ts:336` → ` const { error } = await supabase.rpc("create_financial_entry_tx", { _kind: params.kind, _expense_type: params.expense_type, _category: params.category.trim(), _description: params`

### `create_omnichannel_order_tx`
- `supabase/functions/nexapdv-api/index.ts:888` → ` const { data: txResult, error: txError } = await supabase.rpc("create_omnichannel_order_tx", { p_company_id: companyId, p_provider: integrationId, p_channel: sanitizeString(body.c`

### `create_product_variant_tx`
- `src/repositories/catalog.repository.ts:158` → ` const { error } = await supabase.rpc("create_product_variant_tx", { _product_id: params.product_id, _name: params.name.trim(), _sku: params.sku?.trim() || undefined, _barcode: par`

### `create_products_with_opening_stock_tx`
- `src/routes/_authenticated/onboarding.tsx:322` → ` const { error } = await supabase.rpc("create_products_with_opening_stock_tx", { p_products: payload, }); if (error) throw error; markMilestonesDone([6, 7]); toast.success(`${paylo`
- `src/routes/_authenticated/produtos.tsx:308` → ` const { error } = await supabase.rpc("create_products_with_opening_stock_tx", { p_products: [{ ...payload, opening_stock: num(stock) }], }); if (error) throw error; toast.success(`
- `src/services/catalog.service.ts:125` → ` const { data, error } = await supabase.rpc("create_products_with_opening_stock_tx", { p_products: records, }); if (error) throw error; const created = (data as { created?: number `

### `create_purchase_order_tx`
- `src/services/purchasing.service.ts:227` → ` const { data, error } = await supabase.rpc("create_purchase_order_tx", { p_supplier_name: params.supplier_name.trim(), p_items: params.items.map((it) => ({ product_id: it.product_`

### `create_sale_remaining_title_tx`
- `src/services/financial-erp.service.ts:385` → ` const { data, error } = await supabase.rpc("create_sale_remaining_title_tx", { _sale_id: entry.id.replace("fiado_", ""), }); if (error) throw error; const created = (data || {}) a`

### `create_webhook_endpoint`
- `src/services/integrations.service.ts:187` → ` const { data, error } = await supabase.rpc("create_webhook_endpoint", { p_name: input.name.trim(), p_url: input.url.trim(), p_events: input.events, }); if (error) throw error; ret`

### `enqueue_outbox_test_event`
- `src/services/integrations.service.ts:207` → ` const { data, error } = await supabase.rpc("enqueue_outbox_test_event"); if (error) throw error; return data as unknown as { event_id: string; status: string }; } export async fun`

### `export_customer_personal_data`
- `src/services/crm.service.ts:313` → ` const { data, error } = await supabase.rpc("export_customer_personal_data", { p_customer_id: customerId, p_reason: reason, }); if (error) throw error; return data; } `

### `get_cash_flow_realized`
- `src/services/financial-erp.service.ts:455` → ` const { data, error } = await supabase.rpc("get_cash_flow_realized", { _from: fromIso, _to: toIso, }); if (error) throw error; const result = (data || {}) as Record<string, unknow`

### `get_cash_session_summary`
- `src/lib/data.ts:165` → ` const { data, error } = await supabase.rpc("get_cash_session_summary", { _session_id: sessionId, }); if (error) throw error; const summary = (data || {}) as Record<string, unknown`

### `get_commercial_indicators`
- `src/services/reporting.service.ts:13` → ` const { data, error } = await supabase.rpc("get_commercial_indicators", { _from: fromDate, _to: toDate, }); if (error) throw error; return data as unknown as CommercialIndicators;`

### `get_company_cash_registers`
- `src/repositories/cash.repository.ts:55` → ` const { data, error } = await supabase.rpc("get_company_cash_registers"); if (error) throw error; return (data || []) as unknown as CashRegister[]; } export async function createC`

### `get_company_license_state`
- `src/services/subscription.service.ts:585` → ` const { data, error } = await supabase.rpc("get_company_license_state", { _company_id: companyId, }); if (error || !data) return null; return data as unknown as CompanyLicenseStat`
- `supabase/functions/nexapdv-fiscal/index.ts:152` → ` const { data: licState } = await supabase.rpc("get_company_license_state", { _company_id: companyId, }); // Permite 'query' (consulta/exportação de XMLs já emitidos) mesmo se venc`
- `supabase/functions/nexapdv-offline-auth/index.ts:160` → ` const { data: licenseState } = await supabase.rpc("get_company_license_state", { _company_id: companyId, }); if (!licenseState?.can_write_operations) { return json( { error: "Lice`

### `get_company_payment_fees`
- `src/repositories/payments.repository.ts:77` → ` const { data, error } = await supabase.rpc("get_company_payment_fees"); if (error) throw error; return (data || []) as unknown as PaymentFeeConfig[]; } export async function updat`

### `get_dashboard_indicators`
- `src/services/reporting.service.ts:24` → ` const { data, error } = await supabase.rpc("get_dashboard_indicators", { _period: period, }); if (error) throw error; return data as unknown as CommercialIndicators; } export inte`

### `get_dre_report`
- `src/services/financial-erp.service.ts:555` → ` const { data, error } = await supabase.rpc("get_dre_report", { _month: monthYear }); if (error) throw error; const dre = (data || {}) as Record<string, unknown>; const num = (key:`

### `get_fiscal_config_tx`
- `src/services/fiscal.service.ts:197` → ` const { data, error } = await supabase.rpc("get_fiscal_config_tx", { p_company_id: companyId, }); if (error) throw new Error(error.message); return mapFiscalConfig(companyId, data`

### `get_my_permissions`
- `src/repositories/team.repository.ts:10` → ` const { data, error } = await supabase.rpc("get_my_permissions"); if (error) throw error; return (data as unknown as UserPermissions) ?? null; } export async function fetchCompany`

### `get_top_selling_products`
- `src/routes/_authenticated/pdv.tsx:291` → ` const { data, error } = await supabase.rpc("get_top_selling_products", { _limit: 12 }); if (error) return []; return (data || []) as { product_id: string; total_qty: number }[]; }`

### `invite_company_member`
- `src/repositories/team.repository.ts:68` → ` const { data, error } = await supabase.rpc("invite_company_member", { _email: params.email, _full_name: params.fullName, _role_id: params.roleId, }); if (error) throw error; retur`

### `list_company_roles`
- `src/repositories/team.repository.ts:16` → ` const { data, error } = await supabase.rpc("list_company_roles"); if (error) throw error; return (data || []) as unknown as CompanyRole[]; } export async function fetchCompanyTeam`

### `list_company_team`
- `src/repositories/team.repository.ts:22` → ` const { data, error } = await supabase.rpc("list_company_team"); if (error) throw error; return (data || []) as unknown as CompanyMember[]; } export async function fetchCompanyInv`

### `list_pending_reconciliations`
- `src/services/financial-erp.service.ts:430` → ` const { data, error } = await supabase.rpc("list_pending_reconciliations", {}); if (error) throw error; return ((data || []) as unknown as PendingReconciliation[]).map((item) => (`

### `open_cash_session_tx`
- `src/repositories/cash.repository.ts:111` → ` const { data, error } = await supabase.rpc("open_cash_session_tx", { _opening_amount: params.opening_amount, _register_id: params.register_id ?? undefined, _terminal_name: params.`

### `outbox_queue_health`
- `src/services/integrations.service.ts:213` → ` const { data, error } = await supabase.rpc("outbox_queue_health", { p_company_id: undefined }); if (error) throw error; return data as unknown as OutboxQueueHealth; } export async`
- `supabase/functions/nexapdv-outbox-processor/index.ts:136` → ` const { data: health } = await supabase.rpc("outbox_queue_health", { p_company_id: null }); return json({ ok: true, worker_id: workerId, released_expired_reservations: typeof rele`

### `outbox_recent_events`
- `src/services/integrations.service.ts:219` → ` const { data, error } = await supabase.rpc("outbox_recent_events", { p_limit: limit }); if (error) throw error; return (data as unknown as OutboxEventRecord[]) || []; } export asy`

### `process_customer_lgpd_erasure`
- `src/services/crm.service.ts:325` → ` const { data, error } = await supabase.rpc("process_customer_lgpd_erasure", { p_customer_id: customerId, p_reason: reason, }); if (error) throw error; return data; } `

### `process_verified_pix_webhook_tx`
- `supabase/functions/nexapdv-api/index.ts:284` → ` let { data: result, error } = await supabase.rpc("process_verified_pix_webhook_tx", rpcParams); let verifiedIndependently = false; if ( !error && result && result.ok === false && `
- `supabase/functions/nexapdv-api/index.ts:311` → ` const retry = await supabase.rpc("process_verified_pix_webhook_tx", { ...rpcParams, p_provider_verified: true, }); result = retry.data; error = retry.error; } `

### `receive_purchase_order_tx`
- `src/services/purchasing.service.ts:300` → ` const { data, error } = await supabase.rpc("receive_purchase_order_tx", { p_purchase_order_id: params.order.id, p_receipt_key: params.receiptKey, p_items: lines.map((line) => ({ p`

### `record_audit_event`
- `src/services/audit.service.ts:69` → ` const { data, error } = await supabase.rpc("record_audit_event", args); if (error) return null; return data || null; } catch { return null; } }`

### `recover_customer_snapshot`
- `src/services/crm.service.ts:334` → ` const { data, error } = await supabase.rpc("recover_customer_snapshot", { p_snapshot_id: snapshotId, p_reason: reason, }); if (error) throw error; return data; } `

### `register_cash_movement_tx`
- `src/repositories/cash.repository.ts:133` → ` const { error } = await supabase.rpc("register_cash_movement_tx", { _session_id: params.session_id, _kind: params.kind, _amount: params.amount, _reason: params.reason || undefined`

### `register_purchase_return_tx`
- `src/services/purchasing.service.ts:331` → ` const { data, error } = await supabase.rpc("register_purchase_return_tx", { p_purchase_order_id: params.order.id, p_purchase_order_item_id: params.item.id, p_quantity: Number(para`

### `register_receipt_print`
- `src/repositories/receipt.repository.ts:86` → ` const { data, error } = await supabase.rpc("register_receipt_print", { _sale_id: saleId, }); if (error) throw error; return Number(data || 1); } `

### `release_expired_stock_reservations`
- `supabase/functions/nexapdv-api/index.ts:1171` → ` await supabase.rpc("release_expired_stock_reservations"); const workerId = `api-dispatch:${apiKey.id}:${crypto.randomUUID()}`; const { data, error } = await supabase.rpc("claim_ou`

### `reprocess_outbox_event`
- `src/services/integrations.service.ts:227` → ` const { data, error } = await supabase.rpc("reprocess_outbox_event", { p_event_id: eventId, }); if (error) throw error; return data as unknown as { ok: boolean; status: string; de`

### `request_support_access_session`
- `src/services/superadmin.service.ts:328` → ` const { data, error } = await supabase.rpc("request_support_access_session", { _company_id: params.companyId, _reason: params.reason, _permissions: params.permissions, _duration_m`

### `reverse_sale_tx`
- `src/repositories/sales.repository.ts:116` → ` const { data, error } = await supabase.rpc("reverse_sale_tx", { _sale_id: params.saleId, _kind: params.kind, _reason: params.reason, _manager_pin: params.managerPin || undefined, `

### `review_cash_session`
- `src/repositories/cash.repository.ts:168` → ` const { error } = await supabase.rpc("review_cash_session", { _session_id: session_id, _notes: notes || "", }); if (error) throw error; } export async function fetchAllCompanyMove`

### `revoke_member_sessions`
- `src/repositories/team.repository.ts:102` → ` const { error } = await supabase.rpc("revoke_member_sessions", { _member_id: memberId, }); if (error) throw error; } export async function sendPasswordRecoveryEmail(email: string)`

### `revoke_support_access_session`
- `src/services/superadmin.service.ts:339` → ` const { error } = await supabase.rpc("revoke_support_access_session", { _session_id: sessionId, }); if (error) throw new Error(error.message); } export async function getAdminMfaS`

### `run_commercial_integrity_audit`
- `src/services/commercial-reconciliation.service.ts:95` → ` const { data, error } = await supabase.rpc("run_commercial_integrity_audit", { p_company_id: companyId, }); if (error) throw new Error(error.message); return data as unknown as Co`

### `save_fiscal_settings_tx`
- `src/services/fiscal.service.ts:207` → ` const { data, error } = await supabase.rpc("save_fiscal_settings_tx", { p_company_id: record.company_id, p_settings: { fiscal_enabled: record.fiscal_enabled, environment: record.e`

### `set_financial_entry_reconciled_tx`
- `src/services/financial-erp.service.ts:406` → ` const { error } = await supabase.rpc("set_financial_entry_reconciled_tx", { _entry_id: entryId, _reconciled: reconciled, }); if (error) throw error; } export async function transf`

### `set_manager_pin`
- `src/routes/_authenticated/route.tsx:260` → ` const { error: pinError } = await supabase.rpc("set_manager_pin", { _new_pin: newPin.trim(), }); if (pinError) throw pinError; } toast.success(`

### `settle_card_receivable_tx`
- `src/services/financial-erp.service.ts:541` → ` const { error } = await supabase.rpc("settle_card_receivable_tx", { _receivable_id: receivable.id, _bank_account_id: bankAccountId || undefined, _idempotency_key: idempotencyKey("`

### `settle_financial_entry_tx`
- `src/services/financial-erp.service.ts:394` → ` const { error } = await supabase.rpc("settle_financial_entry_tx", { _entry_id: entryId, _amount: options.amount, _bank_account_id: bankAccountId || undefined, _payment_method: opt`

### `settle_pending_provider_refund_tx`
- `src/services/financial-erp.service.ts:443` → ` const { error } = await supabase.rpc("settle_pending_provider_refund_tx", { _allocation_id: params.allocationId, _evidence_reference: params.evidenceReference.trim(), _bank_accoun`

### `settle_supplier_payable_tx`
- `src/services/financial-erp.service.ts:371` → ` const { error } = await supabase.rpc("settle_supplier_payable_tx", { _payable_id: entry.id.replace("sp_", ""), _amount: options.amount, _bank_account_id: bankAccountId || undefine`
- `src/services/purchasing.service.ts:362` → ` const { error } = await supabase.rpc("settle_supplier_payable_tx", { _payable_id: id, _payment_method: "transferencia", _idempotency_key: `payable-settle:${crypto.randomUUID()}`, `

### `superadmin_create_announcement`
- `src/services/superadmin.service.ts:153` → ` const { error } = await supabase.rpc("superadmin_create_announcement", { _title: params.title, _message: params.message, _severity: params.severity, _target_company_id: params.tar`

### `superadmin_get_overview`
- `src/services/superadmin.service.ts:103` → ` const { data, error } = await supabase.rpc("superadmin_get_overview"); if (error) throw new Error(error.message); const payload = (data || {}) as Partial<SuperAdminOverview>; retu`

### `superadmin_inspect_company`
- `src/services/superadmin.service.ts:227` → ` const { data, error } = await supabase.rpc("superadmin_inspect_company", { _company_id: params.companyId, _justification: params.justification, }); if (error) throw new Error(erro`

### `superadmin_update_subscription`
- `src/services/superadmin.service.ts:130` → ` const { error } = await supabase.rpc("superadmin_update_subscription", { _company_id: params.companyId, _status: params.status, _plan_code: params.planCode, _expires_at: params.ex`

### `superadmin_verify_access`
- `src/services/superadmin.service.ts:315` → ` const { data, error } = await supabase.rpc("superadmin_verify_access", { _record_audit: recordAudit, }); if (error) throw new Error(error.message); return data as unknown as Super`

### `toggle_product_favorite`
- `src/routes/_authenticated/pdv.tsx:446` → ` await supabase.rpc("toggle_product_favorite", { _product_id: productId }); qc.invalidateQueries({ queryKey: ["products"] }); } catch (err) { toast.error(errMsg(err)); } } function`

### `transfer_between_accounts_tx`
- `src/services/financial-erp.service.ts:419` → ` const { error } = await supabase.rpc("transfer_between_accounts_tx", { _from_account_id: params.fromAccountId, _to_account_id: params.toAccountId, _amount: Number(params.amount ||`

### `transition_omnichannel_order_tx`
- `src/services/omnichannel-orders.service.ts:119` → ` const { data, error } = await supabase.rpc("transition_omnichannel_order_tx", { p_company_id: companyId, p_order_id: params.orderId, p_new_status: params.target, p_reason: params.`
- `supabase/functions/nexapdv-api/index.ts:992` → ` const { data, error } = await supabase.rpc("transition_omnichannel_order_tx", { p_company_id: companyId, p_order_id: orderId, p_new_status: newStatus, p_reason: sanitizeString(bod`
- `supabase/functions/nexapdv-api/index.ts:1028` → ` const { data, error } = await supabase.rpc("transition_omnichannel_order_tx", { p_company_id: companyId, p_order_id: orderId, p_new_status: body.refund === true ? "refunded" : "ca`

### `update_company_member`
- `src/repositories/team.repository.ts:92` → ` const { error } = await supabase.rpc("update_company_member", { _member_id: params.memberId, _role_id: params.roleId, _status: params.status, }); if (error) throw error; }`

### `upsert_company_role`
- `src/repositories/team.repository.ts:47` → ` const { data, error } = await supabase.rpc("upsert_company_role", { _role_id: params.role_id || "", _name: params.name, _can_sell: params.can_sell, _can_manage_products: params.ca`

### `validate_integration_license`
- `supabase/functions/nexapdv-api/index.ts:529` → ` const { data: licCheck, error: licErr } = await supabase.rpc("validate_integration_license", { _company_id: companyId, _required_scope: "integrations", }); if (licErr || !licCheck`

## Funções no Remoto não chamadas via `.rpc()` (Triggers, Helpers ou Legadas Substituídas)

- `apply_signup_segment_metadata()` → `trigger` (SEC_DEF=true)
- `audit_cash_movement()` → `trigger` (SEC_DEF=true)
- `audit_product_price_changes()` → `trigger` (SEC_DEF=true)
- `audit_sale_discount()` → `trigger` (SEC_DEF=true)
- `auth_company_id()` → `uuid` (SEC_DEF=true)
- `can_access_support_company(target_company_id uuid)` → `boolean` (SEC_DEF=true)
- `cancel_sale(_sale uuid)` → `void` (SEC_DEF=false)
- `check_rate_limit(_action text, _max_requests integer, _window_seconds integer)` → `void` (SEC_DEF=true)
- `current_company_id()` → `uuid` (SEC_DEF=true)
- `finalize_sale(_items jsonb, _payment text, _amount_paid numeric, _discount numeric, _idempotency_key uuid, _customer_name text, _customer_address text, _customer_phone text)` → `jsonb` (SEC_DEF=false)
- `finalize_sale_v2(_items jsonb, _payments jsonb, _discount numeric, _surcharge numeric, _delivery_fee numeric, _service_fee numeric, _split_people integer, _allow_partial boolean, _idempotency_key text, _customer_name text, _customer_address text, _customer_phone text)` → `jsonb` (SEC_DEF=true)
- `get_my_company_id()` → `uuid` (SEC_DEF=true)
- `handle_new_user()` → `trigger` (SEC_DEF=true)
- `is_nexapdv_superadmin()` → `boolean` (SEC_DEF=true)
- `is_superadmin()` → `boolean` (SEC_DEF=true)
- `prevent_permanent_record_delete()` → `trigger` (SEC_DEF=false)
- `process_sale_refund(_sale_id uuid, _reason text, _manager_pin text, _items jsonb, _return_to_stock boolean, _idempotency_key uuid)` → `jsonb` (SEC_DEF=false)
- `protect_company_plan_fields()` → `trigger` (SEC_DEF=true)
- `protect_ticket_admin_reply()` → `trigger` (SEC_DEF=true)
- `protect_user_profile_changes()` → `trigger` (SEC_DEF=true)
- `protect_user_profile_critical_fields()` → `trigger` (SEC_DEF=true)
- `seed_default_company_roles(_comp_id uuid)` → `void` (SEC_DEF=true)
- `superadmin_list_companies()` → `TABLE(company_id uuid, company_name text, business_segment text, enabled_modules jsonb, created_at timestamp with time zone, owner_email text, owner_status text)` (SEC_DEF=true)
- `superadmin_set_company_segment(p_company_id uuid, p_segment text, p_modules jsonb, p_activate_owner boolean)` → `void` (SEC_DEF=true)
- `text_eq_uuid(a text, b uuid)` → `boolean` (SEC_DEF=false)
- `trg_company_seed_roles()` → `trigger` (SEC_DEF=true)
- `trg_log_product_price_change()` → `trigger` (SEC_DEF=true)
- `uuid_eq_text(a uuid, b text)` → `boolean` (SEC_DEF=false)
