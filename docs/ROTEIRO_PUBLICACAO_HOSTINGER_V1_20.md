# Roteiro Oficial de Publicação Controlada na Hostinger — NexaERP / NexaPDV v1.20.0 (Etapa 40.18)

> **NÃO usar na janela de virada de 19/12/2026.** Os comandos
> genéricos de `db dump`/`pg_dump` deste documento não são o
> backup da virada. Fonte única da janela:
> `docs/IMPLANTACAO-6-JANELA-BAR-DO-NALDO.md` (§Backup B1–B4) +
> `docs/DEPLOYMENT.md` (§4.10 runner, §6 rollback).

**Regra de Governança:** É estritamente proibido publicar alterações recém-escritas diretamente na Hostinger sem passar pela sequência completa de 12 etapas e pela aprovação da versão candidata.  
**Arquitetura real do build (auditoria v1.20.0 §4.4):** TanStack Start + Nitro/SSR. `npm run build` gera `.output/` com runtime Node (`.output/server/index.mjs`, incluindo `/api/health`) + assets em `.output/public/` — **não é uma SPA estática em `dist/`**. Publicar exige hospedagem com processo Node.js compatível (confirmar o plano Hostinger contratado antes); hospedagem apenas estática não executa SSR nem `/api/health`. Não mudar a arquitetura para caber na hospedagem antiga.

**Janela recomendada:** Horário de loja fechada ou menor movimento (ex.: entre **22:30 e 06:00** ou domingo fora do expediente), com aviso prévio ao estabelecimento.

---

## Sequência Obrigatória em 12 Etapas

### 1. Aprovar a versão candidata
- [ ] Branch `release/v1.20.0` com `npm run typecheck`, `npm run lint` e suíte Vitest 100% aprovados.
- [ ] Critérios da Fase 39 (`docs/HOMOLOGACAO_FASE39.md`) e piloto (`docs/PILOTO_HOMOLOGACAO_V1_20.md`) sem bloqueios críticos abertos (Etapa 40.17).
- [ ] Tag de release gerada (`v1.20.0`).

### 2. Realizar backup atualizado
- [ ] Executar backup lógico completo do banco antes de qualquer alteração:
  `pg_dump --format=custom --no-owner --file=backup_pre_v1_20_$(Get-Date -Format yyyyMMdd_HHmm).dump "$PROD_DB_URL"`
- [ ] Salvar cópia dos arquivos atuais da hospedagem Hostinger (`public_html` / pasta da aplicação) e do `.env` vigente.

### 3. Verificar recuperação e rollback
- [ ] Confirmar que o backup gerado na Etapa 2 possui tamanho íntegro e restaura sem erro em banco local isolado.
- [ ] Ter à mão o Runbook de Contingência (`docs/RUNBOOK_RECUPERACAO_V1_20.md`) e o script de extração delta (`scripts/phase40-export-delta.sql`) com o horário exato do *cutover* (`T_CUTOVER`).

### 4. Conferir migrações pendentes
- [ ] Listar e revisar todas as migrations em `supabase/migrations/` a serem aplicadas.
- [ ] Rodar `node scripts/phase40-migration-verify.mjs before` antes da migração e `after` imediatamente após aplicar, exigindo `Diferenca: 0` nos 10 indicadores (Etapa 40.5).

### 5. Validar configurações de produção
- [ ] Conferir variáveis de ambiente da Hostinger e Supabase (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, secrets de Edge Functions).
- [ ] Confirmar que flags de módulos não homologados (`fiscal`, pagamentos automáticos sem PSP homologado, offline irrestrito) permanecem bloqueadas por padrão.

### 6. Gerar build estável
- [ ] Executar `npm run build` limpo a partir do commit aprovado (com `VITE_APP_ENV=production` e Supabase de produção — env fail-fast §4.7) e registrar checksum SHA-256 dos artefatos de `.output/`.

### 7. Gerar instalador homologado
- [ ] Empacotar o instalador desktop Windows (`npm run desktop:dist`) a partir da mesma tag `v1.20.0`, registrar o hash SHA-256 de `NexaPDV-Setup-1.20.0.exe` e validar assinatura/integridade antes de disponibilizar na rota `/download`.

### 8. Aplicar atualização controlada
- [ ] Dentro da janela de menor impacto, aplicar as migrations no banco de produção.
- [ ] Publicar `.output/` na Hostinger como aplicação Node.js (comando de start do runtime Nitro, ex.: `node .output/server/index.mjs`, conforme o plano), servindo `.output/public/` como assets. Não publicar como SPA estática nem preservar regras `.htaccess` de SPA.

### 9. Verificar autenticação e licenças
- [ ] Realizar login com conta **Super Admin** e validar MFA/auditoria.
- [ ] Realizar login com conta **Estabelecimento** e confirmar plano, módulos habilitados (`enabled_modules`), cargos e isolamento entre empresas (RLS).

### 10. Realizar conferências comerciais
- [ ] Conferir página comercial (`/site`), preços preliminares, acordo vigente preservado (R$ 400 + R$ 100/mês) e bloqueio de planos/módulos não homologados.
- [ ] Executar venda de teste controlada no ambiente validado (e estornar/cancelar ao final) conferindo caixa e estoque.

### 11. Monitorar erros e integrações
- [ ] Verificar endpoint de saúde (`/api/health`) e aba **Logs do Sistema** (`saas_system_logs`) nas primeiras horas pós-publicação.
- [ ] Confirmar ausência de erros 500, falhas de autenticação ou divergências de sincronização.

### 12. Registrar a versão publicada
- [ ] Preencher o quadro abaixo e salvar no histórico de releases do projeto:
  - **Versão publicada:** `v1.20.0`
  - **Commit / Tag:** ___________________________
  - **Data e Hora do Cutover (`T_CUTOVER`):** ____/____/2026 às ____:____
  - **Responsável pela publicação:** ___________________________
  - **Status final:** [ ] Publicação concluída e estável  |  [ ] Rollback acionado
