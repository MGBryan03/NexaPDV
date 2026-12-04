# Auditoria Completa de Funções RPC — Etapa 36.4

- **Total de RPCs distintas chamadas no código:** 33
- **Total de funções no Supabase Dev:** 51

| Função RPC | No Remoto? | Nas Migrations? | Assinatura Remota | Chamadas no Código |
| :--- | :---: | :---: | :--- | :---: |
| `adjust_stock` | ✅ | ✅ | `(_product uuid, _kind text, _qty numeric, _reason text) -> void / (_kind text, _product uuid, _qty numeric, _reason text) -> void` | 2 |
| `allocate_next_receipt_number` | ✅ | ✅ | `(_sale_id uuid) -> bigint` | 1 |
| `apply_fiscal_provider_result_tx` | ❌ | ✅ | `_Ausente_` | 3 |
| `apply_stock_movement_tx` | ❌ | ✅ | `_Ausente_` | 1 |
| `cancel_sale` | ✅ | ✅ | `(_sale uuid) -> void` | 2 |
| `checkout_sale_v2` | ✅ | ✅ | `(_items jsonb, _payments jsonb, _discount numeric, _surcharge numeric, _delivery_fee numeric, _service_fee numeric, _split_people integer, _allow_partial boolean, _idempotency_key text, _customer_name text, _customer_address text, _customer_phone text) -> TABLE(sale_id uuid, number bigint)` | 1 |
| `create_omnichannel_order_tx` | ❌ | ✅ | `_Ausente_` | 1 |
| `finalize_sale` | ✅ | ❌ | `(_items jsonb, _payment text, _amount_paid numeric, _discount numeric, _idempotency_key uuid, _customer_name text, _customer_address text, _customer_phone text) -> jsonb` | 1 |
| `get_company_cash_registers` | ✅ | ✅ | `() -> jsonb` | 1 |
| `get_company_payment_fees` | ✅ | ✅ | `() -> jsonb` | 1 |
| `get_my_permissions` | ✅ | ✅ | `() -> jsonb` | 1 |
| `get_top_selling_products` | ✅ | ✅ | `(_limit integer) -> TABLE(product_id uuid, total_qty bigint)` | 1 |
| `invite_company_member` | ✅ | ✅ | `(_email text, _full_name text, _role_id uuid) -> uuid` | 1 |
| `list_company_roles` | ✅ | ✅ | `() -> jsonb` | 1 |
| `list_company_team` | ✅ | ✅ | `() -> jsonb` | 1 |
| `prepare_fiscal_document_tx` | ❌ | ✅ | `_Ausente_` | 1 |
| `process_sale_refund` | ✅ | ✅ | `(_sale_id uuid, _reason text, _manager_pin text, _items jsonb, _return_to_stock boolean, _idempotency_key uuid) -> jsonb` | 1 |
| `process_verified_pix_webhook_tx` | ❌ | ✅ | `_Ausente_` | 1 |
| `record_offline_stock_divergence` | ❌ | ✅ | `_Ausente_` | 1 |
| `register_receipt_print` | ✅ | ✅ | `(_sale_id uuid) -> integer` | 1 |
| `release_expired_stock_reservations` | ❌ | ✅ | `_Ausente_` | 1 |
| `review_cash_session` | ✅ | ✅ | `(_session_id uuid, _notes text) -> void` | 1 |
| `revoke_member_sessions` | ✅ | ✅ | `(_member_id uuid) -> void` | 1 |
| `run_commercial_integrity_audit` | ❌ | ✅ | `_Ausente_` | 1 |
| `set_manager_pin` | ✅ | ✅ | `(_new_pin text) -> void` | 1 |
| `superadmin_create_announcement` | ✅ | ✅ | `(_title text, _message text, _severity text, _target_company_id uuid, _justification text) -> void` | 1 |
| `superadmin_get_overview` | ✅ | ✅ | `() -> jsonb` | 1 |
| `superadmin_inspect_company` | ✅ | ✅ | `(_company_id uuid, _justification text) -> jsonb` | 1 |
| `superadmin_update_subscription` | ✅ | ✅ | `(_company_id uuid, _status text, _plan_code text, _expires_at timestamp with time zone, _notes text, _justification text, _owner_name text, _owner_document text, _owner_phone text, _owner_email text, _contract_address text) -> void / (_company_id uuid, _status text, _plan_code text, _expires_at timestamp with time zone, _notes text, _justification text) -> void` | 1 |
| `toggle_product_favorite` | ✅ | ✅ | `(_product_id uuid) -> boolean` | 1 |
| `transition_omnichannel_order_tx` | ❌ | ✅ | `_Ausente_` | 2 |
| `update_company_member` | ✅ | ✅ | `(_member_id uuid, _role_id uuid, _status text) -> void` | 1 |
| `upsert_company_role` | ✅ | ✅ | `(_role_id uuid, _name text, _can_sell boolean, _can_manage_products boolean, _can_move_stock boolean, _can_view_costs boolean, _cancel_sale_mode text, _discount_mode text, _max_discount_percent numeric, _close_cash_mode text, _can_view_profits boolean, _manage_users_mode text, _can_configure_company boolean) -> uuid` | 1 |

## Detalhamento por Função RPC

### `adjust_stock`
- `src/routes/_authenticated/produtos.tsx:305` → ` const { error } = await supabase.rpc("adjust_stock", { _kind: mvKind, _product: stockModalProduct.id, _qty: q, _reason: reasonText, }); if (error) throw error; `
- `src/routes/_authenticated/produtos.tsx:384` → ` const { error } = await supabase.rpc("adjust_stock", { _kind: "adjust", _product: productId, _qty: countedVal, _reason: "Inventário físico em lote", }); if (error) throw error; }`

### `allocate_next_receipt_number`
- `src/repositories/receipt.repository.ts:78` → ` const { data, error } = await supabase.rpc("allocate_next_receipt_number", { _sale_id: saleId ?? null, }); if (error) throw error; return Number(data || 1); } export async functio`

### `apply_fiscal_provider_result_tx`
- `supabase/functions/nexapdv-fiscal/index.ts:197` → ` await supabase.rpc("apply_fiscal_provider_result_tx", { p_company_id: companyId, p_document_id: prep.document_id, p_new_status: providerResult.status, p_access_key: providerResult`
- `supabase/functions/nexapdv-fiscal/index.ts:251` → ` await supabase.rpc("apply_fiscal_provider_result_tx", { p_company_id: companyId, p_document_id: doc.id, p_new_status: queryRes.status, p_access_key: queryRes.access_key || null, p`
- `supabase/functions/nexapdv-fiscal/index.ts:313` → ` await supabase.rpc("apply_fiscal_provider_result_tx", { p_company_id: companyId, p_document_id: doc.id, p_new_status: "cancelled", p_protocol_number: cancelRes.protocol_number || `

### `apply_stock_movement_tx`
- `src/services/commercial-reconciliation.service.ts:61` → ` const { data, error } = await supabase.rpc("apply_stock_movement_tx" as any, { p_company_id: companyId, p_product_id: params.productId, p_movement_type: params.movementType, p_qua`

### `cancel_sale`
- `src/routes/_authenticated/vendas.tsx:211` → ` const { error } = await supabase.rpc("cancel_sale", { _sale_id: cancelTarget.id, _reason: reason.trim(), }); if (error) throw error; qc.invalidateQueries({ queryKey: ["sales"] });`
- `src/services/sales.service.ts:135` → ` const { error } = await supabase.rpc("cancel_sale", { _sale_id: saleId, _reason: reason.trim(), }); if (error) throw error; } `

### `checkout_sale_v2`
- `src/services/payments.service.ts:23` → ` const { data, error } = await supabase.rpc("checkout_sale_v2", { _items: safeItems.map((i) => ({ id: i.id, qty: Number(i.qty || 1), price: Number(i.price || 0), })), _payments: sa`

### `create_omnichannel_order_tx`
- `supabase/functions/nexapdv-api/index.ts:411` → ` const { data: txResult, error: txError } = await supabase.rpc("create_omnichannel_order_tx", { p_company_id: companyId, p_provider: providerName, p_channel: String(body.channel ||`

### `finalize_sale`
- `src/repositories/pdv.repository.ts:14` → ` const { data, error } = await supabase.rpc("finalize_sale", { _items: params.items, _payment: params.payment, _amount_paid: params.amountPaid, _discount: params.discount, _idempot`

### `get_company_cash_registers`
- `src/repositories/cash.repository.ts:44` → ` const { data, error } = await supabase.rpc("get_company_cash_registers"); if (error) throw error; return (data || []) as unknown as CashRegister[]; } export async function createC`

### `get_company_payment_fees`
- `src/repositories/payments.repository.ts:68` → ` const { data, error } = await supabase.rpc("get_company_payment_fees"); if (error) throw error; return (data || []) as unknown as PaymentFeeConfig[]; } export async function updat`

### `get_my_permissions`
- `src/repositories/team.repository.ts:5` → ` const { data, error } = await supabase.rpc("get_my_permissions"); if (error) throw error; return (data as unknown as UserPermissions) ?? null; } export async function fetchCompany`

### `get_top_selling_products`
- `src/routes/_authenticated/pdv.tsx:107` → ` const { data, error } = await supabase.rpc("get_top_selling_products", { _limit: 12 }); if (error) return []; return (data || []) as { product_id: string; total_qty: number }[]; }`

### `invite_company_member`
- `src/repositories/team.repository.ts:59` → ` const { data, error } = await supabase.rpc("invite_company_member", { _email: params.email, _full_name: params.fullName, _role_id: params.roleId, }); if (error) throw error; retur`

### `list_company_roles`
- `src/repositories/team.repository.ts:11` → ` const { data, error } = await supabase.rpc("list_company_roles"); if (error) throw error; return (data || []) as unknown as CompanyRole[]; } export async function fetchCompanyTeam`

### `list_company_team`
- `src/repositories/team.repository.ts:17` → ` const { data, error } = await supabase.rpc("list_company_team"); if (error) throw error; return (data || []) as unknown as CompanyMember[]; } export async function fetchCompanyInv`

### `prepare_fiscal_document_tx`
- `supabase/functions/nexapdv-fiscal/index.ts:163` → ` const { data: prep, error: prepErr } = await supabase.rpc("prepare_fiscal_document_tx", { p_company_id: companyId, p_actor_user_id: actorUserId, p_doc_model: docModel, p_idempoten`

### `process_sale_refund`
- `src/repositories/sales.repository.ts:71` → ` const { data, error } = await supabase.rpc("process_sale_refund", { _sale_id: params.saleId, _reason: params.reason, _manager_pin: params.managerPin, _items: params.items, _return`

### `process_verified_pix_webhook_tx`
- `supabase/functions/nexapdv-api/index.ts:122` → ` const { data: result, error } = await supabase.rpc("process_verified_pix_webhook_tx", { p_provider_code: providerCode, p_provider_event_id: eventId, p_txid: txid, p_paid_amount: p`

### `record_offline_stock_divergence`
- `src/services/offline-sync.service.ts:560` → ` await supabase.rpc("record_offline_stock_divergence" as any, { p_company_id: companyId, p_terminal_id: op.terminal_id, p_client_operation_id: op.client_operation_id, p_sale_id: sa`

### `register_receipt_print`
- `src/repositories/receipt.repository.ts:86` → ` const { data, error } = await supabase.rpc("register_receipt_print", { _sale_id: saleId, }); if (error) throw error; return Number(data || 1); }`

### `release_expired_stock_reservations`
- `supabase/functions/nexapdv-api/index.ts:545` → ` await supabase.rpc("release_expired_stock_reservations"); const { data: events } = await supabase .from("integration_outbox_events") .select("*") .eq("company_id", companyId) .in(`

### `review_cash_session`
- `src/repositories/cash.repository.ts:148` → ` const { error } = await supabase.rpc("review_cash_session", { _session_id: session_id, _notes: notes || "", }); if (error) throw error; } export async function fetchAllCompanyMove`

### `revoke_member_sessions`
- `src/repositories/team.repository.ts:89` → ` const { error } = await supabase.rpc("revoke_member_sessions", { _member_id: memberId, }); if (error) throw error; } export async function sendPasswordRecoveryEmail(email: string)`

### `run_commercial_integrity_audit`
- `src/services/commercial-reconciliation.service.ts:86` → ` const { data, error } = await supabase.rpc("run_commercial_integrity_audit" as any, { p_company_id: companyId, }); if (error) throw new Error(error.message); return data as Commer`

### `set_manager_pin`
- `src/routes/_authenticated/route.tsx:191` → ` const { error: pinError } = await supabase.rpc("set_manager_pin", { _new_pin: newPin.trim(), }); if (pinError) throw pinError; } toast.success(`

### `superadmin_create_announcement`
- `src/services/superadmin.service.ts:137` → ` const { error } = await supabase.rpc("superadmin_create_announcement", { _title: params.title, _message: params.message, _severity: params.severity, _target_company_id: params.tar`

### `superadmin_get_overview`
- `src/services/superadmin.service.ts:89` → ` const { data, error } = await supabase.rpc("superadmin_get_overview"); if (error) throw new Error(error.message); const payload = (data || {}) as Partial<SuperAdminOverview>; retu`

### `superadmin_inspect_company`
- `src/services/superadmin.service.ts:203` → ` const { data, error } = await supabase.rpc("superadmin_inspect_company", { _company_id: params.companyId, _justification: params.justification, }); if (error) throw new Error(erro`

### `superadmin_update_subscription`
- `src/services/superadmin.service.ts:114` → ` const { error } = await supabase.rpc("superadmin_update_subscription", { _company_id: params.companyId, _status: params.status, _plan_code: params.planCode, _expires_at: params.ex`

### `toggle_product_favorite`
- `src/routes/_authenticated/pdv.tsx:248` → ` await supabase.rpc("toggle_product_favorite", { _product_id: productId }); qc.invalidateQueries({ queryKey: ["products"] }); } catch (err) { toast.error(errMsg(err)); } } function`

### `transition_omnichannel_order_tx`
- `supabase/functions/nexapdv-api/index.ts:483` → ` const { data, error } = await supabase.rpc("transition_omnichannel_order_tx", { p_company_id: companyId, p_order_id: orderId, p_new_status: newStatus, p_reason: body.reason || nul`
- `supabase/functions/nexapdv-api/index.ts:502` → ` const { data, error } = await supabase.rpc("transition_omnichannel_order_tx", { p_company_id: companyId, p_order_id: orderId, p_new_status: body.refund ? "refunded" : "cancelled",`

### `update_company_member`
- `src/repositories/team.repository.ts:79` → ` const { error } = await supabase.rpc("update_company_member", { _member_id: params.memberId, _role_id: params.roleId, _status: params.status, }); if (error) throw error; }`

### `upsert_company_role`
- `src/repositories/team.repository.ts:38` → ` const { data, error } = await supabase.rpc("upsert_company_role", { _role_id: params.role_id, _name: params.name, _can_sell: params.can_sell, _can_manage_products: params.can_mana`

## Funções no Remoto não chamadas via `.rpc()` (Triggers, Helpers ou Legadas Substituídas)

- `apply_signup_segment_metadata()` → `trigger` (SEC_DEF=true)
- `audit_cash_movement()` → `trigger` (SEC_DEF=true)
- `audit_product_price_changes()` → `trigger` (SEC_DEF=true)
- `audit_sale_discount()` → `trigger` (SEC_DEF=true)
- `auth_company_id()` → `uuid` (SEC_DEF=true)
- `can_access_support_company(target_company_id uuid)` → `boolean` (SEC_DEF=true)
- `check_rate_limit(_action text, _max_requests integer, _window_seconds integer)` → `void` (SEC_DEF=true)
- `current_company_id()` → `uuid` (SEC_DEF=true)
- `finalize_sale_v2(_items jsonb, _payments jsonb, _discount numeric, _surcharge numeric, _delivery_fee numeric, _service_fee numeric, _split_people integer, _allow_partial boolean, _idempotency_key text, _customer_name text, _customer_address text, _customer_phone text)` → `jsonb` (SEC_DEF=true)
- `get_my_company_id()` → `uuid` (SEC_DEF=true)
- `handle_new_user()` → `trigger` (SEC_DEF=true)
- `is_nexapdv_superadmin()` → `boolean` (SEC_DEF=true)
- `is_superadmin()` → `boolean` (SEC_DEF=true)
- `prevent_permanent_record_delete()` → `trigger` (SEC_DEF=false)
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
