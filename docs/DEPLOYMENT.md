# Procedimento Oficial de Build, Release e Rollback — NexaPDV v1.20.0

## 1. Checklist Pré-Release
- [ ] Todos os testes unitários e de integração aprovados (`npm run test`).
- [ ] Lint e verificação estática sem erros (`npm run lint`).
- [ ] Build de produção validado (`npm run build`).
- [ ] Migrações SQL testadas em **Homologação** (`supabase/migrations/`).
- [ ] Backup lógico pré-deploy realizado em **Produção**.
- [ ] `CHANGELOG.md` e `VITE_APP_VERSION` atualizados.
- [ ] **Conectividade do ambiente de release comprovada (Revisão 3 §4.1):**
  `npm run release:check` (= `node scripts/check-env.mjs --publication --probe`)
  com as variáveis do ambiente alvo. O `--probe` faz GET somente leitura em
  `<url>/rest/v1/` e exige HTTP 200 — comprova que a chave pública pertence ao
  projeto declarado. É obrigatório no procedimento final de release
  (`release:check` e `desktop:dist`, que já o roda); build local
  (`npm run build:dev`) não exige rede. Ambiente omitido apontando para o
  projeto oficial de produção é bloqueado mesmo fora de publicação.

## 2. Sequência de Implantação (Web + Banco + Edge Functions)
1. **Aplicar migrações de banco:**
   ```bash
   npx supabase db push
   ```
2. **Publicar Edge Functions:**
   ```bash
   npx supabase functions deploy api-v1 dispatch-webhooks fiscal-emit pix-gateway subscription-webhook
   ```
3. **Publicar Frontend Web (Produção):**
   Gerar build com variáveis exclusivas de produção (`VITE_APP_ENV=production`) e publicar no provedor de hospedagem.
4. **Gerar Instalador Desktop (se aplicável):**
   ```bash
   npm run desktop:dist
   ```

## 3. Smoke Tests Pós-Deploy (Obrigatório)
1. Verificar carregamento da landing page pública (`/site`) e tela de login.
2. Autenticar com usuário de teste e confirmar ausência de banner de homologação em produção.
3. Validar abertura de caixa, registro de venda no PDV e emissão de comprovante.
4. Verificar painel Super Admin e ausência de erros críticos em `saas_system_logs`.

## 4. Plano de Rollback
- **Frontend Web:** Reverter imediatamente para o deployment anterior estável no provedor de hospedagem.
- **Banco de Dados:** Caso uma migração cause regressão, restaurar o dump pré-release ou aplicar migração corretiva reversa validada em homologação.
