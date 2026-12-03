# Política de Segurança — NexaPDV

## Controles Implementados
1. **Row Level Security (RLS):** Ativo em 100% das tabelas do schema `public`, isolando dados por `company_id = current_company_id()`.
2. **Proteção de Privilégios:** Triggers `BEFORE UPDATE` impedem alteração não autorizada de `is_superadmin`, `status` e `company_id` em `user_profiles`.
3. **Proteção Financeira:** Apenas usuários com `is_superadmin = true` podem alterar `saas_billing_settings`, confirmar faturas (`saas_invoices`) ou alterar status de assinatura (`saas_subscriptions`).
4. **PIN do Gerente:** Validação criptografada via RPC no banco para estornos e fechamentos sensíveis.

## Reporte de Vulnerabilidades
Caso identifique qualquer falha de segurança, entre em contato imediatamente com a equipe técnica responsável antes de qualquer divulgação pública.
