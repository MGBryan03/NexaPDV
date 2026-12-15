-- Etapa 40.6: Resgate somente leitura de operacoes produzidas apos o cutover
-- Substitua '2026-12-15 08:00:00-03' pelo timestamp real do cutover antes de executar.

SELECT * FROM public.sales WHERE created_at >= '2026-12-15 08:00:00-03'::timestamptz ORDER BY created_at;
SELECT si.* FROM public.sale_items si JOIN public.sales s ON s.id = si.sale_id WHERE s.created_at >= '2026-12-15 08:00:00-03'::timestamptz;
SELECT * FROM public.sale_payments WHERE created_at >= '2026-12-15 08:00:00-03'::timestamptz ORDER BY created_at;
SELECT * FROM public.cash_movements WHERE created_at >= '2026-12-15 08:00:00-03'::timestamptz ORDER BY created_at;
SELECT * FROM public.stock_movements WHERE created_at >= '2026-12-15 08:00:00-03'::timestamptz ORDER BY created_at;
SELECT * FROM public.financial_entries WHERE created_at >= '2026-12-15 08:00:00-03'::timestamptz ORDER BY created_at;
