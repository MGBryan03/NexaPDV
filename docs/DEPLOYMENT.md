# Guia de Deploy — NexaPDV

## 1. Banco de Dados (Supabase Produção)
1. Crie um projeto dedicado de produção no Supabase.
2. Execute todas as migrations SQL em ordem cronológica, finalizando com os scripts de blindagem RLS e Triggers.
3. Configure **Site URL** e **Redirect URLs** em *Authentication → URL Configuration*.

## 2. Aplicação Web (Vercel / Netlify / VPS)
1. Configure as variáveis `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`.
2. Build command: `npm run build`.
3. Output directory: `.output/public` ou `dist` (conforme configuração do Vite/TanStack Start).
