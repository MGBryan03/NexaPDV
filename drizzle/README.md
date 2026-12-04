# Histórico Legado Drizzle (Somente Leitura) — NexaERP

Este diretório preserva a migração inicial legada (`drizzle/migrations/0000_migration.sql`) e seu snapshot histórico.

## Regra Oficial (Fase 36.2 — Única Fonte de Verdade)
- **Fonte Oficial do Banco de Dados:** `supabase/migrations/`
- **Não exclua** os arquivos existentes em `drizzle/migrations/` para manter a rastreabilidade histórica.
- **Não crie** novas migrações DDL aqui. Toda criação ou alteração de tabelas, colunas, constraints, índices, triggers, funções SQL/RPC, views, enums e políticas RLS deve ser versionada exclusivamente em `supabase/migrations/`.
- **Tipagens TypeScript:** Devem refletir o esquema oficial do Supabase em `src/integrations/supabase/types.ts` e `src/types/database.ts`.
