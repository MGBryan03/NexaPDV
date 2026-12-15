-- Fase 40.4/40.5 — Auditoria de migração da versão antiga (Hostinger).
-- SOMENTE LEITURA. Rodar primeiro na cópia isolada/protegida e depois,
-- com autorização explícita, no banco de produção para comparar.
-- Nunca substituir o banco antigo pelo de desenvolvimento; preservar
-- histórico. Indicadores antes/depois devem ser compreendidos e
-- documentados (docs/FASE40-UNIDADE2-MIGRACAO-DEMO-IMPORTACAO.md).

-- 1) Inventário de tabelas e colunas (comparar produção x consolidado)
SELECT table_name, column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
ORDER BY table_name, ordinal_position;

-- 2) Funções/RPCs e políticas RLS existentes
SELECT routine_name
FROM information_schema.routines
WHERE routine_schema = 'public'
ORDER BY routine_name;

SELECT schemaname, tablename, policyname, cmd
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;

-- 3) Migrações registradas (se a tabela existir na versão antiga)
-- SELECT * FROM supabase_migrations.schema_migrations ORDER BY version;

-- 4) Indicadores comerciais antes/depois (ajustar nomes se a versão
--    antiga divergir; diferenças precisam de explicação documentada)
SELECT 'produtos' AS indicador, count(*) AS total FROM public.products
UNION ALL SELECT 'clientes', count(*) FROM public.customers
UNION ALL SELECT 'usuarios', count(*) FROM public.user_profiles
UNION ALL SELECT 'vendas', count(*) FROM public.sales
UNION ALL SELECT 'itens_vendidos', count(*) FROM public.sale_items
UNION ALL SELECT 'faturamento_historico', COALESCE(sum(total), 0)::bigint FROM public.sales
UNION ALL SELECT 'caixas_encerrados', count(*) FROM public.cash_sessions WHERE closed_at IS NOT NULL
UNION ALL SELECT 'registros_financeiros', count(*) FROM public.financial_entries;

-- 5) Estoque consolidado (soma de saldos) para conferência
-- SELECT COALESCE(sum(quantity), 0) FROM public.stock_balances;

-- 6) Registros órfãos prováveis (exemplos; expandir conforme o inventário)
-- SELECT count(*) FROM public.sale_items si
--  LEFT JOIN public.sales s ON s.id = si.sale_id WHERE s.id IS NULL;

-- 7) Relacionamentos e chaves estrangeiras (Etapa 40.4)
SELECT tc.table_name, kcu.column_name, ccu.table_name AS foreign_table, ccu.column_name AS foreign_column
FROM information_schema.table_constraints AS tc
JOIN information_schema.key_column_usage AS kcu ON tc.constraint_name = kcu.constraint_name
JOIN information_schema.constraint_column_usage AS ccu ON ccu.constraint_name = tc.constraint_name
WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public'
ORDER BY tc.table_name, kcu.column_name;

-- 8) Campos obrigatorios sem default (risco ao migrar registros antigos)
SELECT table_name, column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public' AND is_nullable = 'NO' AND column_default IS NULL
ORDER BY table_name, column_name;

-- 9) Configuracoes da empresa e plano atual (preservar acordo vigente)
SELECT id, name, plan, subscription_status, created_at
FROM public.companies
ORDER BY created_at;
