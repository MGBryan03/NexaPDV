# Arquitetura do Sistema — NexaPDV

## Visão Geral
O NexaPDV segue uma arquitetura **SaaS Multi-Tenant** baseada em SPA/SSR com React + TanStack Router no cliente e Supabase (PostgreSQL + Auth + RLS) como backend gerenciado.

## Camadas Principais
- **Rotas Públicas (`src/routes/`):** `/` (redireciona para `/site`), `/site` (vitrine comercial), `/auth` (login, cadastro e recuperação de senha) e `/download` (instalador Windows).
- **Rotas Protegidas (`src/routes/_authenticated/`):** `/dashboard`, `/pdv`, `/operacao`, `/produtos`, `/compras`, `/vendas`, `/clientes`, `/caixa`, `/financeiro`, `/relatorios`, `/usuarios`, `/integracoes`, `/fiscal`, `/minha-assinatura`, `/onboarding`, `/suporte` e `/superadmin`.
- **Serviços & Repositórios (`src/services/`, `src/repositories/`):** Encapsulam chamadas ao Supabase, geração de payload PIX EMV, emissão XML fiscal e regras de assinatura.
