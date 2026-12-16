# Banco de Dados, Migrações e Governança — NexaPDV v1.20.0

## 1. Fonte Oficial de Verdade do Esquema
- **Migração oficial consolidada:** `supabase/migrations/202612040001_baseline_schema_v1_20.sql`
- **Histórico legado preservado:** `drizzle/migrations/0000_migration.sql` (mantido apenas para rastreabilidade histórica; novas alterações devem ser criadas exclusivamente em `supabase/migrations/YYYYMMDDHHMM_descricao.sql`).
- **Tipagem sincronizada:** `src/integrations/supabase/types.ts` (47 tabelas, 39 funções RPC e enum `payment_method`).

## 2. Regras de Alteração de Esquema
1. **Proibição de alteração manual em produção:** Nenhuma tabela, coluna, função RPC ou política RLS deve ser alterada manualmente no painel de produção sem antes existir como arquivo versionado em `supabase/migrations/`.
2. **Idempotência obrigatória:** Toda migração deve usar `IF NOT EXISTS`, `OR REPLACE` ou blocos `DO $$` seguros.
3. **Flushing obrigatório:** Toda nova tabela criada no schema `public` deve receber imediatamente `ALTER TABLE public.<tabela> ENABLE ROW LEVEL SECURITY;` e políticas restritas por `company_id = public.current_company_id()` ou `public.is_superadmin()`.
4. **Fluxo de promoção:** `Desenvolvimento -> Homologação -> Validação funcional -> Produção`.

## 3. Edge Functions Ativas
Diretórios reais em `supabase/functions/` (Revisão 4 §5.3; nomes
antigos citados em documentos anteriores não existem no repositório):
- `nexapdv-api`: API REST autenticada por `x-api-key` e escopos.
- `nexapdv-fiscal`: Fiscal (bloqueado para cliente; só superadmin Nexa até provedor homologado).
- `nexapdv-offline-auth`: Emissão de autorização offline (piloto autorizado).
- `nexapdv-outbox-processor`: Processador da outbox (server-to-server, token próprio).
Procedimento de publicação e migração incremental do oficial:
`docs/DEPLOYMENT.md`.
