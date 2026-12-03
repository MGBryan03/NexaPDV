# Banco de Dados & Multi-Tenancy — NexaPDV

## Modelo de Isolamento
Todas as entidades operacionais (`companies`, `products`, `sales`, `sale_items`, `customers`, `cash_registers`, `financial_entries`, etc.) são vinculadas a uma empresa via `company_id`.

## Tabelas Administrativas SaaS (`saas_*`)
- `saas_plans`: Catálogo comercial (Essencial, Pro, Business, Enterprise).
- `saas_subscriptions`: Status da licença, ciclo (mensal/anual), vencimento e cupom aplicado.
- `saas_invoices`: Faturas geradas e histórico de pagamentos.
- `saas_billing_settings`: Configuração da chave PIX recebedora do SuperAdmin.
- `saas_support_tickets`: Chamados técnicos por empresa.
- `saas_feature_requests`: Mural de sugestões com votação.
- `saas_changelog`: Histórico de versões publicado aos clientes.
- `superadmin_audit_logs`: Trilha imutável de ações administrativas.
