# Plano de Backup e Recuperação de Desastres (DR) — NexaPDV

> **NÃO usar na janela de virada de 19/12/2026.** Os comandos
> genéricos de `db dump`/`pg_dump` deste documento não são o
> backup da virada. Fonte única da janela:
> `docs/IMPLANTACAO-6-JANELA-BAR-DO-NALDO.md` (§Backup B1–B4) +
> `docs/DEPLOYMENT.md` (§4.10 runner, §6 rollback).


> **Estado real (16/12/2026):** sem backup diário do provedor listado
> no oficial e **sem PITR** (desligado; Miguel decidiu não contratar
> em 16/12/2026). Qualquer linha abaixo que pressuponha snapshot
> diário automatizado ou PITR descreve **política futura**, não o
> estado atual. Proteção atual: backup lógico validado + backup
> final do congelamento. Futuro: backup próprio de 6 em 6 horas
> (`docs/BACKUP-AUTOMATICO-POS-VIRADA.md`, especificação, check-in
> 22/12/2026). Cenários/RPO aceito: `docs/DEPLOYMENT.md` §7B.

## 1. Indicadores Operacionais (SLA de Continuidade)

| Indicador | Definição | Meta Operacional | Base Técnica na Infraestrutura Atual |
| :--- | :--- | :--- | :--- |
| **RPO** *(Recovery Point Objective)* | Quantidade máxima de dados que se aceita perder em um desastre | **Hoje: até o último backup lógico válido; pós-virada: até 6 horas** (backup próprio) / **0 vendas locais** (fila offline do PDV, só piloto autorizado) | Backup lógico validado + backup final do congelamento; futuro `pg_dump -Fc` de 6 em 6 horas com cópia externa (especificação própria). **Não** há snapshot diário do provedor nem PITR hoje. |
| **RTO** *(Recovery Time Objective)* | Tempo máximo desejado para restabelecer o serviço completo | **45 minutos** | Provisionamento de instância limpa, restauração do dump SQL, redeploy de Edge Functions, restauração de buckets e validação de smoke tests. |

---

## 2. Checklist de Verificação Pós-Restauração (Banco de Dados)

Toda restauração (de rotina ou incidente) deve validar obrigatoriamente os 10 pilares abaixo:
1. **Empresas (`public.companies`)**: contagem total e status ativo.
2. **Produtos (`public.products`)**: contagem total, preços, custos e códigos de barras.
3. **Vendas (`public.sales` e `public.sale_items`)**: contagem e preservação dos snapshots históricos imutáveis.
4. **Totais financeiros**: soma de `sales.total_amount`, `sale_payments.amount`, `financial_entries` e sessões de caixa (`cash_sessions`).
5. **Saldos de estoque**: soma consolidada de `products.stock` e histórico de `stock_movements`.
6. **Usuários e vínculos**: registros em `auth.users`, `user_profiles`, cargos (`company_roles`) e permissões de tenant.
7. **Configurações necessárias**: `receipt_settings`, configurações fiscais (`fiscal_settings`), parâmetros de empresa e sequências numéricas.
8. **Funções RPC**: todas as funções transacionais (`checkout_sale_v2`, `process_sale_refund`, `apply_stock_movement_tx`, etc.) no schema `public`.
9. **Políticas de segurança (RLS)**: RLS habilitado (`relrowsecurity = true`) e políticas de isolamento por `company_id` ativas.
10. **Metadados do Storage**: existência dos buckets em `storage.buckets` **conferida contra o inventário de sexta/congelamento** (contagem/tamanho por bucket registrados na janela) — não presumir nomes de bucket; binários só voltam da cópia externa inventariada, o dump SQL não os contém.

---

## 3. Componentes Fora do Dump SQL — Como Reconstruir

| Componente | O que não vai no `pg_dump` | Procedimento de Reconstrução |
| :--- | :--- | :--- |
| **1. Arquivos do Supabase Storage** | Binários físicos (logos das empresas, certificados digitais A1 `.pfx`, XMLs fiscais emitidos, comprovantes). | Sincronizar cópia espelho via `supabase storage cp -r` ou S3/R2 bucket replication para storage secundário criptografado e reenviar para os mesmos buckets/paths. |
| **2. Variáveis de Ambiente e Secrets** | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DB_URL`, chaves de criptografia de certificados fiscais e tokens de webhook. | Restaurar a partir do cofre seguro (1Password / Bitwarden / GitHub Secrets) via `supabase secrets set --env-file .env.production`. |
| **3. Edge Functions** | Código-fonte TypeScript/Deno implantado no runtime edge (as 4 reais: `nexapdv-api`, `nexapdv-fiscal`, `nexapdv-offline-auth`, `nexapdv-outbox-processor`). | Reimplantar diretamente do repositório Git versionado usando `supabase functions deploy --project-ref <NEW_REF>`. |
| **4. Provedores Externos (PIX e Fiscal)** | URLs de webhook cadastradas nos gateways de pagamento (PIX) e credenciais/homologação junto ao provedor fiscal (SEFAZ / FocusNFe / TecnoSpeed). | Atualizar a nova URL de endpoint de webhook no painel do PSP/gateway PIX e revalidar o certificado digital A1 + CSC (NFC-e) nas configurações fiscais. |
| **5. Hospedagem Frontend / App Desktop** | Build estático web (Hostinger / CDN) e configuração de endpoint nos terminais PDV. | Publicar build (`npm run build`) apontando para as novas chaves públicas (`VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`) e sincronizar filas offline pendentes. |

---

## 4. Execução Automatizada de Teste de Backup e Restauração Isolada

```bash
npx tsx scripts/verify-disaster-recovery.ts
```
