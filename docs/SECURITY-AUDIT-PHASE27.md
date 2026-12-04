# Auditoria de Segurança Multiempresa, RLS & Controle de Acesso — Fase 27 (NexaPDV v1.20.0)

## 1. Arquitetura de Isolamento Multiempresa (Multi-Tenancy)
- **Identidade da empresa no backend:** O vínculo entre usuário e estabelecimento é resolvido exclusivamente no PostgreSQL via `user_profiles.company_id` (`auth.uid()`), através das funções `SECURITY DEFINER` `current_company_id()` e `auth_company_id()`.
- **Bloqueio de adulteração de `company_id`:** O trigger `trg_enforce_tenant_company_id` aplicado em **41 tabelas multi-tenant** sobrescreve `NEW.company_id` no `INSERT` com a empresa do usuário autenticado e bloqueia qualquer alteração de `company_id` no `UPDATE`.
- **Integridade referencial cruzada:** Os triggers `trg_enforce_same_company_sale_item` e `trg_enforce_same_company_purchase_item` impedem vincular produtos, vendas ou pedidos de compra de empresas diferentes.
- **Imutabilidade financeira/fiscal:** Políticas restritivas (`deny_direct_delete`) bloqueiam `DELETE` direto em `sales`, `sale_items`, `sale_payments`, `sale_refunds`, `fiscal_documents`, `financial_entries`, `card_receivables`, `stock_movements` e `cash_movements`, exigindo estorno ou cancelamento auditado.
- **Logs Append-Only:** `audit_logs`, `security_logs` e `superadmin_audit_logs` permitem apenas `SELECT` e `INSERT`, bloqueando alteração ou exclusão de rastros.

---

## 2. Matriz Completa de Permissões por Cargo (RBAC)

| Operação / Módulo Crítico | Proprietário (`admin` / `owner`) | Gerente | Operador de Caixa | Estoquista | Financeiro | Cargo Personalizado | Super Admin (Plataforma) |
|---|---|---|---|---|---|---|---|
| **Registrar Vendas no PDV (`can_sell`)** | Permitido | Permitido | Permitido | Bloqueado | Bloqueado | Conforme `can_sell` | Bloqueado |
| **Aplicar Descontos (`discount_mode` / `max_discount_percent`)** | Livre | Até limite / PIN | Limite configurado ou PIN Gerente | Bloqueado | Bloqueado | Conforme `discount_mode` | Bloqueado |
| **Cancelar Venda / Estorno (`cancel_sale_mode`)** | Livre | Livre / PIN | Apenas própria com PIN ou Bloqueado | Bloqueado | Bloqueado | Conforme `cancel_sale_mode` | Bloqueado |
| **Sangria / Suprimento de Caixa** | Permitido | Permitido | Permitido (auditado em `audit_cash_movement`) | Bloqueado | Permitido | Conforme caixa | Bloqueado |
| **Fechamento de Caixa (`close_cash_mode`)** | Livre + Revisão | Livre + Revisão | Apenas próprio turno (`own`) | Bloqueado | Conferência | Conforme `close_cash_mode` | Bloqueado |
| **Cadastro e Alteração de Preços (`can_manage_products`)** | Permitido (auditado) | Permitido (auditado) | Bloqueado | Permitido (auditado) | Bloqueado | Conforme `can_manage_products` | Bloqueado |
| **Ajuste de Estoque / Compras (`can_move_stock`)** | Permitido | Permitido | Bloqueado | Permitido | Bloqueado | Conforme `can_move_stock` | Bloqueado |
| **Visualizar Custos e Margens (`can_view_costs` / `can_view_profits`)** | Permitido | Permitido | Bloqueado | Conforme cargo | Permitido | Conforme flags | Bloqueado |
| **Alterações Financeiras / Contas / Conciliação** | Permitido | Permitido | Bloqueado | Bloqueado | Permitido | Conforme permissões | Bloqueado |
| **Emissão e Cancelamento Fiscal (NFC-e / NF-e)** | Permitido | Permitido | Emissão no PDV | Bloqueado | Consulta XML | Conforme PDV/Fiscal | Bloqueado |
| **Gerenciar Funcionários e Cargos (`manage_users_mode`)** | Livre | Conforme escopo | Bloqueado | Bloqueado | Bloqueado | Conforme `manage_users_mode` | Revogação emergencial |
| **Configurar Empresa, Integrações e API Keys (`can_configure_company`)** | Permitido | Bloqueado | Bloqueado | Bloqueado | Bloqueado | Conforme `can_configure_company` | Bloqueado |
| **Exportação de Dados e Relatórios** | Permitido | Permitido | Bloqueado | Estoque | Financeiro | Conforme módulo | Bloqueado |
| **Painel SaaS, Planos, Assinaturas e Comunicados** | Apenas própria assinatura | Bloqueado | Bloqueado | Bloqueado | Faturas próprias | Bloqueado | **Acesso Total Auditado** |

---

## 3. Segurança de Edge Functions & Endpoints Externos
- **`api-v1` (API REST externa):** Autenticada via cabeçalho `x-api-key` com validação de hash SHA-256 contra `api_keys` (`active = true`), verificação de escopos granulares (`products:read`, `stock:write`, `orders:write`, `sales:read`) e isolamento forçado pelo `company_id` da chave — manipuladores de ID na URL ou corpo não acessam registros de outro tenant.
- **`fiscal-emit`:** Exige token JWT válido de usuário ativo, resolve `company_id` pelo perfil autenticado no servidor e valida configuração fiscal e assinatura ativa antes de transmitir à SEFAZ/provedor.
- **`pix-gateway` e `subscription-webhook`:** Validam assinatura/segredo do provedor no servidor (`Deno.env.get(...)`), verificam idempotência por `txid`/`gateway_event_id` e nunca expõem `SUPABASE_SERVICE_ROLE_KEY` ao cliente.
- **`dispatch-webhooks`:** Assina payloads com HMAC-SHA256 usando o `secret` exclusivo de cada `webhook_endpoints` da empresa e registra tentativas em `webhook_deliveries`.
- **Rate Limiting:** Controlado por `check_rate_limit` e tabela `rate_limits` protegida por RLS (`user_id = auth.uid()`).

---

## 4. Segurança de Storage
- Arquivos públicos (logotipos de recibo/empresa) devem ser gravados exclusivamente sob o prefixo `<company_id>/...` e validados por políticas de escrita restritas a membros ativos da respectiva empresa.
- Documentos fiscais (XMLs) e comprovantes ficam armazenados em colunas protegidas por RLS (`fiscal_documents.xml_authorized`) ou buckets privados sem listagem anônima.

---

## 5. Privacidade e Proteção de Dados (LGPD)
- **Minimização:** Coleta estrita de dados necessários à emissão fiscal e relacionamento comercial (`customers`: nome, telefone, CPF/CNPJ opcional, endereço de entrega, `consent_marketing`).
- **Anonimização de Titulares:** A tabela `customers` dispõe do campo `anonymized_at` para atendimento a solicitações de exclusão/anonimização sem quebrar a integridade contábil e fiscal das vendas históricas (`sales`).
- **Retenção Legal:** Documentos fiscais (`fiscal_documents`), vendas (`sales`) e logs de auditoria (`audit_logs`) seguem o prazo legal tributário mínimo de **5 anos** (art. 173 do CTN).
- **Segurança de Logs:** Senhas, PINs de gerente, tokens de certificado A1 e chaves de API completas nunca são gravados em `audit_logs`, `security_logs` ou `saas_system_logs`.