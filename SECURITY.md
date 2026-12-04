# Política de Segurança — NexaPDV

## Controles Implementados
1. **Row Level Security (RLS):** Ativo em 100% das tabelas do schema `public`, isolando dados por `company_id = current_company_id()`.
2. **Proteção de Privilégios:** Triggers `BEFORE UPDATE` impedem alteração não autorizada de `is_superadmin`, `status` e `company_id` em `user_profiles`.
3. **Proteção Financeira:** Apenas usuários com `is_superadmin = true` podem alterar `saas_billing_settings`, confirmar faturas (`saas_invoices`) ou alterar status de assinatura (`saas_subscriptions`).
4. **PIN do Gerente:** Validação criptografada via RPC no banco para estornos e fechamentos sensíveis.

## Reporte de Vulnerabilidades
Caso identifique qualquer falha de segurança, entre em contato imediatamente com a equipe técnica responsável antes de qualquer divulgação pública.

## Auditoria de Histórico e Plano de Rotação de Credenciais (Fase 26)

- **Resultado da varredura:** Na auditoria realizada na versão `v1.20.0`, confirmou-se que nenhum arquivo `.env` real está rastreado no Git. Identificou-se menção histórica ao termo `service_role` no commit inicial (`173bc61`), sem exposição na árvore atual de trabalho.
- **Procedimento de rotação controlada (sem reescrita destrutiva de histórico):**
  1. Acessar o painel do Supabase (`Project Settings -> API`) e gerar uma nova chave `service_role` (JWT Secret / API Keys).
  2. Acessar `Project Settings -> Database` e redefinir a senha do usuário `postgres`.
  3. Atualizar os segredos exclusivamente nas configurações de servidor (**Supabase Edge Functions Secrets** e provedor de hospedagem), nunca no código-fonte ou no bundle cliente (`VITE_*`).
  4. Invalidar e regerar quaisquer tokens de provedores externos (gateway PIX, provedor fiscal, webhooks) que tenham sido utilizados durante testes iniciais.
