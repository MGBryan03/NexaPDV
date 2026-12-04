## — Infraestrutura, Governança, Segurança & Operação em Produção
- **Separação de Ambientes:** Criação de `src/lib/env.ts` com isolamento explícito entre `development`, `staging` e `production`, aviso visual em ambientes não-produtivos e templates `.env.example`, `.env.staging.example` e `.env.production.example`.
- **Fonte Oficial de Banco de Dados:** Consolidação do esquema completo (47 tabelas e 39 RPCs) em `supabase/migrations/202612040001_baseline_schema_v1_20.sql` e sincronização integral de `src/integrations/supabase/types.ts`.
- **Blindagem de Segurança (RLS):** Ativação de Row Level Security em 100% das tabelas do schema `public`, restrição da política `features_admin_manage` em `saas_feature_requests` ao escopo da empresa/superadmin e proteção da tabela `rate_limits`.
- **Documentação Operacional:** Inclusão dos manuais técnicos `docs/INFRASTRUCTURE.md`, `docs/DATABASE.md`, `docs/BACKUP-RESTORE.md` e `docs/DEPLOYMENT.md`.

# Histórico de Atualizações (Changelog)
 
## — Site Comercial, Onboarding & Suporte
- Landing page comercial pública (`/site`) com demonstração interativa de PDV, 4 planos oficiais e tabela comparativa.
- Assistente de implantação (`/onboarding`) com configuração inicial da loja e importação de produtos via CSV.
- Central de ajuda (`/suporte`) com manual pesquisável, vídeos, chamados de suporte, mural de sugestões e changelog.

## — Planos, Assinaturas e Pagamento PIX
- Gestão de planos (Essencial, Pro, Business, Enterprise), cupons promocionais e QR Code PIX Copia e Cola.

## — Painel Super Admin & Auditoria
- Gestão de licenças, ficha contratual, comunicados globais e trilha de auditoria.

## — Módulo Fiscal Brasileiro
- Emissão opcional de NFC-e (Modelo 65) e NF-e (Modelo 55) com DANFE e QR Code offline.
