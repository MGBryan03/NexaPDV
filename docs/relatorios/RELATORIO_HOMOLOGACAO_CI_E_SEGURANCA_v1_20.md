# Relatório Executivo de Homologação, Integração CI/CD e Validação de Segurança — NexaPDV v1.20.0

- **Data de Emissão:** 16/12/2026
- **Repositório:** `MGBryan03/NexaPDV` (branch `main`, commit `294d9c4`)
- **Execução CI/CD Aprovada:** GitHub Actions Run `#125` (`ci-quality-gate.yml` — Status: `Success`)
- **Ambientes Isolados Validados:**
  - **Desenvolvimento:** `egfnckltqroptiefzacz`
  - **Homologação / Staging:** `pyplgpbrohdmnbtffwba` (63/63 migrations aplicadas)
  - **Produção Oficial (Preservada):** `ynmigmkgvcdlzwhcoejn` (intocada durante todo o ciclo)

---

## 1. Integração GitHub → Homologação, Workflows e Governança de Release

### 1.1 Workflows Sincronizados em `.github/workflows/`
- `ci-quality-gate.yml`: esteira obrigatória com 4 estágios independentes:
  1. **Install, Typecheck, Lint, Unitários, Build & Audit:** aprovado (`2m 4s`, 0 erros de lint/tipagem, build staging validado pelo `check-env`).
  2. **Banco isolado, Migrations, RLS, Integração & Concorrência:** aprovado (`3m 35s`, aplicação limpa de todas as 63 migrations + 33 testes de integração/RLS + 70 cenários de concorrência em PostgreSQL real).
  3. **Playwright E2E:** aprovado (`2m 25s`, 30/30 testes verdes cobrindo rotas públicas, responsividade em 4 viewports e fluxo autenticado completo).
  4. **Aprovação Comercial Manual (`commercial-approval`):** aprovado manualmente via *Required Reviewers* (`2s` após revisão humana).
- `desktop-windows.yml`: workflow manual preparado para empacotamento Windows (`.exe`) isolado de produção.

### 1.2 Configuração de Variables, Secrets e Environment Protection
- **Repository Variables (Staging / Homologação):**
  - `VITE_SUPABASE_URL` → `https://supabase.co`
  - `VITE_SUPABASE_ANON_KEY` → Chave pública (`anon`) do projeto `pyplgpbrohdmnbtffwba`
  - `VITE_SUPABASE_PROJECT_REF` → `pyplgpbrohdmnbtffwba`
- **Repository Secrets (Credenciais E2E):**
  - `E2E_USER_EMAIL` → `e2e-homologacao@nexapdv.local`
  - `E2E_USER_PASSWORD` → Credencial dedicada do operador de homologação
- **Environment Protection (`commercial-approval`):**
  - Configurado com *Required Reviewers* exigindo aprovação humana explícita antes da conclusão do gate de release.

---

## 2. Evidências dos 3 Testes Críticos de Segurança e Regras de Plano

| # | Cenário Validado | Comportamento Esperado | Evidência Técnica (Código, Banco & Suíte de Testes) | Resultado |
| :- | :--- | :--- | :--- | :- |
| **1** | **Login Super Admin Total** | Acesso irrestrito à console `/superadmin` e inspeção/gestão de empresas, licenças e auditoria sem bloqueio de módulo/segmento, restrito exclusivamente a `platform_staff` ativo. | Migrations `202612150005`, `202612150007` e `202612150011` (`is_superadmin()` consultando `platform_staff` com `is_active = true`) + suíte `src/test/superadmin-total-access.test.ts` (11/11 testes aprovados). | **APROVADO** |
| **2** | **Usuário comum trocando e-mail sem virar Super Admin** | Alteração de e-mail em `auth.users` ou `user_profiles` por usuário comum não concede privilégio administrativo nem insere registro em `platform_staff`. | Hardening da migration `202612150011` (remoção de auto-promoção por e-mail; elevação exige entrada explícita em `platform_staff` via `service_role`) + suíte `src/test/access-plan-roles.test.ts` (24/24 testes aprovados). | **APROVADO** |
| **3** | **Plano Essencial tentando pagamento dividido** | Pagamentos múltiplos/divididos (`split payments`) são bloqueados tanto na interface do PDV quanto na validação transacional do checkout no banco para empresas no plano `essencial`. | Gate comercial em `src/lib/commercial-catalog.ts` + validação RPC/checkout em `202612150010` / `202612150011` + suítes `src/test/access-plan-roles.test.ts` e `src/test/phase40-commercial-catalog.test.ts` (11/11 testes aprovados). | **APROVADO** |

---

## 3. Correções Aplicadas Durante a Homologação
1. **Sincronização de Módulos por Plano (Upgrade e Downgrade):**
   - `default_enabled_modules_for_plan` e trigger `trg_fn_sync_subscription_plan_modules` atualizadas para provisionar os módulos exatos do plano contratado (`essencial`, `pro`, `business`, `enterprise`) e reconciliar downgrades estritos sem violar `enforce_company_plan_modules()`.
2. **Correção de Timestamp Nulo na Edição de Licença (`/superadmin`):**
   - `src/services/superadmin.service.ts` ajustado para enviar `null` em `_expires_at` quando não há data de vencimento informada (`invalid input syntax for type timestamp with time zone: ""` eliminado).
3. **Provisionamento de Cargos (`company_roles`) e Harness de Concorrência:**
   - Cargos padrão (`Proprietário`, `Gerente`, `Financeiro`, `Estoquista`, `Caixa`) e assinatura Enterprise provisionados no ambiente de homologação e no harness `scripts/phase39-real-pg-concurrency.mjs`.

---

## 4. Parecer Final de Prontidão
A versão **NexaPDV v1.20.0** encontra-se **homologada, testada ponta a ponta e aprovada** na esteira automatizada (`Run #125`), pronta para arquivamento no pacote de release e posterior promoção controlada para produção.
