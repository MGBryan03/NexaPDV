# Contrato Oficial de Nomenclatura do Banco de Dados — Etapa 36.3

| Domínio / Conceito | Tabela Oficial | Coluna Oficial | Nomes Legados / Proibidos | Observações |
| :--- | :--- | :--- | :--- | :--- |
| **Custo do Produto** | `public.products` | `cost` (`numeric(14,4) NOT NULL DEFAULT 0`) | `cost_price` | Custo médio/atual do produto. Nenhuma coluna duplicada deve existir em `products`. |
| **Estoque Atual** | `public.products` / `public.product_variants` | `stock` (`numeric NOT NULL DEFAULT 0`) | `stock_qty` | Saldo físico atual consolidado. |
| **Segmento Comercial** | `public.companies` | `business_segment` (`text NOT NULL DEFAULT 'general_retail'`) | `segment` (na tabela `companies`) | Define o perfil de negócio da empresa e módulos habilitados. (`segment_orders.segment` refere-se ao tipo de comanda/pedido operacional). |
| **Vínculo de Funcionários** | `public.user_profiles` | `id`, `company_id`, `role`, `role_id`, `status` | `company_users` | Tabela única de usuários, vínculos empresariais e status (`ativo`, `pendente`, `bloqueado`). |
| **Funções Comerciais & RPCs** | Schema `public` | Versionadas em `supabase/migrations/` | Funções criadas apenas no painel | Toda função SQL, trigger e RPC deve possuir `CREATE OR REPLACE FUNCTION` versionado em `supabase/migrations/`. |