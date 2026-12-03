# Diretrizes de Engenharia — NexaPDV

- **Isolamento Multi-Tenant:** Toda query e tabela operacional deve respeitar `company_id` protegido por RLS no PostgreSQL.
- **Segurança:** Nunca expor `SUPABASE_SERVICE_ROLE_KEY` no frontend. Toda elevação de privilégio (`is_superadmin`, confirmação de pagamento, PIN do gerente) deve ser validada no banco via triggers ou RPCs `SECURITY DEFINER`.
- **Padrão de Rotas:** Rotas públicas na raiz (`/site`, `/auth`, `/download`) e rotas protegidas dentro de `src/routes/_authenticated/`.
- **Identidade White-Label:** Exibir o nome comercial da empresa logada ou `NexaPDV`, sem dados fictícios fixos.
