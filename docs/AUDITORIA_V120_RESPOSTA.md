# Resposta à auditoria técnica v1.20.0 (15/12/2026)

Execução autorizada por Miguel em 15/12/2026. Escopo executado aqui:
Etapa A completa + §4.4/4.7 + melhorias de CI (§5) sem credencial física.
Etapas B/C (físico/produção) preparadas/documentadas, **não executadas**:
nenhuma publicação na Hostinger, nenhum piloto real.

## Etapa A — correções pré-piloto (8/8)

| # | Item | Estado | Evidência |
|---|---|---|---|
| 1 | Feature flags no backend | Feito | `company_feature_enabled` unificada (migration `202612150002`), `has_company_module` delega para ela; Edge Functions `nexapdv-api` (nexa_connect) e `nexapdv-fiscal` (nexa_fiscal) consultam a política; migrations `202612150001`+`202612150002` aplicadas no Supabase (54/54) |
| 2 | Feature flags na interface | Feito | Layout autenticado (`route.tsx`) usa `featureAccess()` de `usePermissions` (canal, módulos, plano, licença, autorização offline); menu Fiscal some (negado p/ todos), Integrações exige nexa_connect, Pedidos Online exige nexacommerce |
| 3 | Políticas de módulos/licenciamento padronizadas | Feito | Identificadores canônicos únicos + aliases do legado (`products→estoque`, `cash→caixa`, `integrations→nexa_connect`, `fiscal→nexa_fiscal`…) idênticos em TS (`MODULE_ALIASES`) e SQL (`normalize_module_id`); plano contratado e licença respeitados; desconhecido = negado (fail-closed); divergências TS×SQL eliminadas e testadas dos dois lados |
| 4 | Offline só piloto autorizado | Feito | `companies.offline_authorized` (default false) + canal `pilot` + módulo `offline` habilitado + política do banco, tudo exigido em `nexapdv-offline-auth` (redeploy v8 ACTIVE, smoke 401 sem auth) |
| 5 | Configuração indisponível bloqueia offline | Feito | Fail-closed: erro/ausência em licença, empresa ou flag = 403 sem nova autorização; autorização existente válida e venda pendente preservadas no terminal |
| 6 | Expurgo de empresa protegido | Feito | `purge_company_preview` (dry-run/contagens, só manutenção privilegiada) + `purge_company_guarded` (motivo + referência de backup + retenção verificada + total conferido idêntico ao preview); sem UI/botão no Super Admin (verificado: nenhuma chamada em `src/`); suspender/encerrar preservam dados e exportação, expurgar é definitivo e separado; teste SQL de isolamento/recusas |
| 7 | Variáveis de ambiente validadas | Feito (§4.7) | `src/lib/env.ts` fail-fast em staging/produção (URL https não-placeholder + chave real), testes `audit-env-failfast.test.ts` |
| 8 | Banco da versão antiga confirmado | Documentado | Ver seção "Bar do Naldo" abaixo — cenário confirmado por leitura; confirmação final do vínculo Hostinger×banco é do Miguel |

## §4.4 — Roteiro Hostinger
Build real confirmado: TanStack Start + Nitro/SSR, `.output/server/index.mjs`
(runtime Node, inclui `/api/health`) + `.output/public/` — não é SPA em
`dist/`. Roteiro corrigido (arquitetura, etapa 8 como app Node) e
`npm run electron:build` (inexistente) trocado por `npm run desktop:dist`.
Arquitetura não foi alterada para caber na hospedagem; confirmar se o plano
Hostinger contratado suporta processo Node antes de publicar.

## §4.5 — `dist-app/` versionado desatualizado
Não é instalador atual e nenhum script/doc o trata como tal (verificado por
busca). Separação código × distribuições: código-fonte/migrations/testes/docs
no repo; distribuições geradas por `npm run desktop:dist` a partir do commit
aprovado, fora do repo. Remoção do versionamento é do Miguel (snapshot não
deleta): `git rm -r --cached dist-app` + commit dele.

## §4.6 — Atualizações Electron
Sem cadeia assinada (`verifyUpdateCodeSignature: false`), atualização
automática irrestrita continua **não liberada**: distribuição controlada por
canal, instalador gerado de commit específico e registrado (versão + commit
+ SHA-256 no roteiro de publicação). Assinatura de código = pendência do
Miguel (certificado + feed).

## §5 — CI
Patch em `docs/ci/ci-quality-gate.yml` (integração sem permissão
`workflows`; Miguel copia para `.github/workflows/`): suíte Vitest completa
com relatório JSON em artifact, gate que falha com teste ignorado,
dependências de concorrência fixadas no lockfile (`embedded-postgres`,
`pg` em devDependencies — sem install dinâmico), artifacts de
cobertura/banco/Playwright, build staging com env fail-fast e job de
aprovação manual real via environment `commercial-approval` com required
reviewers. Credenciais E2E de homologação: pendência do Miguel — sem elas o
E2E autenticado é skipped e a aprovação comercial falha por desenho.

## §6 — Documentação
Índice em `docs/INDICE.md` separando permanente × histórico sem apagar
relatórios. Reorganização física completa só com revisão do Miguel.

## Bar do Naldo — cenário confirmado por leitura
Frontend antigo na Hostinger (não publicado o novo) + banco Supabase
`egfnckltqroptiefzacz` **atualizado**: migrations até `202612150002`
aplicadas (54/54), incluindo as corretivas `202612140007/8` e as de flags.
Ou seja: cenário "frontend antigo × banco atualizado" da auditoria §7.
Riscos de compatibilidade a verificar antes do piloto: frontend antigo
contra schema/RPCs novos (permissões normalizadas em `202612140007`,
vocabulário de módulos, `release_channel`/`offline_authorized` novos com
defaults seguros `stable`/`false` — empresa atual não ganha offline nem
experimental). Nenhum dado foi apagado nesta execução (75 empresas intactas).
Confirmação final de qual banco o frontend da Hostinger aponta: Miguel.

## Classificação atualizada
**Candidato avançado à homologação comercial — Etapa A concluída.**
Bloqueios pré-piloto da auditoria resolvidos no código/banco/edges.
Continua **não aprovado para produção ampla** e publicação não executada:
faltam Etapa B (homologação real/física: Windows limpo, impressora/leitor,
E2E autenticado, backup/restore verdadeiros, build no ambiente escolhido) e
Etapa C (publicação controlada com autorização do estabelecimento piloto).
Fiscal e Pix automático seguem bloqueados para venda até homologar.

## Correções residuais pré-piloto — Unidade 1 (banco/segurança, 15/12/2026)

Migration `202612150003_residual_pre_pilot_company_protection.sql`:

- **§4.1 (crítica):** trigger `trg_00_protect_company_commercial_fields` em
  `companies`: proprietário/admin da própria empresa NÃO altera
  `release_channel`, `offline_authorized`, `offline_enabled` nem limites
  offline, e NÃO adiciona módulo parcial/experimental/piloto/fiscal a
  `enabled_modules` (recusa 42501). Só admin Nexa (`is_nexa_admin()`),
  `service_role` ou manutenção direta no banco sem sessão de usuário
  (`is_nexa_commercial_admin()`). Nome/endereço/logo/segmento/módulos-núcleo
  (onboarding) seguem editáveis; empresa nova nasce `stable` sem
  autorização offline. Guard de `saas_subscriptions` estendido para trial,
  desconto, cupom, ciclo, renovação e IDs do gateway.
- **§4.2 (banco + espelho front):** canal `pilot` não libera módulo parcial;
  `company_feature_enabled` e `resolveFeatureAccess` exigem autorização
  individual registrada em `enabled_modules` em qualquer canal. Fiscal
  negado para todos.
- **§4.3 (crítica):** `purge_company_tx` é mecanismo interno — `EXECUTE`
  revogado de `service_role`/serviços comuns e a função recusa chamada sem
  o GUC transacional do `purge_company_guarded` para a empresa exata
  (manutenção direta `postgres`/`supabase_admin` documentada como
  superusuário do banco, não caminho operacional). Preview conta também
  dependentes sem `company_id` (`sale_items`, `sale_refund_items`,
  `stock_movements`, `api_rate_limit_buckets`); o total conferido no
  guarded é `total_rows` (com dependentes). Teste de expurgo autorizado em
  PGlite descartável prova isolamento total entre empresas e as recusas.

Ressalvas: `customers`/`crm` e `segment_ops`/`operacoes` continuam
adicionáveis pelo proprietário por serem defaults de segmento do
onboarding (e `customers` já vem no default histórico); módulos parciais
comerciais, piloto e fiscal são concessão exclusiva da Nexa. Backup real
recuperável e autorização administrativa legítima continuam sendo
comprovação operacional fora do banco (referência + retenção não provam
sozinhas a existência do backup).

## Correções residuais pré-piloto — Unidade 2 (feature flags + auto-update, 15/12/2026)

- **§4.2 (itens 2 e 3-front):** cadeia completa em
  `evaluateFeatureAccess` (usuário autorizado → empresa ativa → plano →
  módulo com autorização individual → canal → licença), espelhada no
  banco. Todas as rotas de módulo (`pedidos-online`, `integracoes`,
  `fiscal`, `pdv`, `operacao`, `produtos`, `compras`, `vendas`,
  `clientes`, `caixa`, `financeiro`, `relatorios`, `dashboard`) montam
  atrás do `FeatureGate`: acesso direto por URL não carrega os serviços
  da tela. Menu do layout usa a mesma política (leitura). Serviços de
  escrita chamam `assertFeatureAccess` (RPC `company_feature_enabled`)
  antes da operação: omnichannel, integrações, fiscal, checkout,
  compras, operações, CRM e financeiro.
- **Banco (migration `202612150004`):** triggers de INSERT nas
  tabelas-raiz de cada módulo (`sales`, `products`, `purchase_orders`,
  `customers`, `cash_sessions`, `segment_orders`, `omnichannel_orders`,
  `api_keys`, `webhook_endpoints`, `integration_connections`,
  `fiscal_documents`) impõem a política mesmo fora do front; avançar
  pedido omnichannel idem. Pedido online novo via Edge também é barrado
  sem `nexacommerce` (sem isenção de `service_role`; replay idempotente
  preservado). Fiscal negado para todos, inclusive `service_role`.
- **Consulta preservada:** licença suspensa/vencida bloqueia operação
  nova, mas consulta/exportação/reconciliação de registros anteriores
  continuam (front em modo consulta com banner,
  `company_feature_read_enabled` no banco, GET da API Nexa Connect,
  cancelar/estornar pedido, revogar chave/desativar webhook, venda
  offline já realizada sincronizada depois).
- **Decisões conservadoras (corrigir se quiser diferente):** Pix
  estático e lançamentos gerados pela venda não ganham gate próprio —
  são meio de pagamento/efeito do PDV, não operação nova do módulo
  parcial `nexa_payments`; processador Outbox segue entregando eventos
  anteriores (reconciliação). Módulo parcial continua exigindo
  autorização individual da Nexa em qualquer canal; piloto não concede.
- **§4.6 (item 10):** alternativa escolhida = **distribuição manual
  controlada**. Auto-update desativado no app
  (`AUTO_UPDATE_ENABLED=false`, sem verificação/download/instalação
  automáticos, também no legado `desktop-runtime.cjs`), sem feed
  `publish` no `electron-builder.yml`;
  `verifyUpdateCodeSignature: false` só nesta condição. Procedimento e
  pré-requisitos para reativar em `docs/DESKTOP.md`.

## Correções residuais pré-piloto — Unidade 3 (CI/env, 15/12/2026)

- **§4.4 (itens 5, 6, 7):** workflow final revisado em
  `docs/ci/ci-quality-gate.yml` (+ `desktop-windows.yml`), pronto para
  copiar sobre `.github/workflows/` — passo exato, secrets/variables,
  environment `commercial-approval` com required reviewers e required
  status checks documentados no cabeçalho do arquivo. A integração do
  agente não tem permissão `workflows`: a ativação continua sendo do
  Miguel (copiar, commit/push, configurar environment/secrets).
  Gate novo `scripts/check-playwright-report.mjs`: conta skipped do
  relatório JSON do Playwright e reprova a aprovação comercial se o
  autenticado obrigatório foi ignorado, se o relatório falta ou se nada
  executou. Job de aprovação humana só em main/release/dispatch, atrás
  do environment protection.
- **§4.5 (itens 8, 9):** env rigoroso espelhado em `src/lib/env.ts` e
  `scripts/check-env.mjs`: identidade do projeto (produção só
  `egfnckltqroptiefzacz`; staging exige `VITE_SUPABASE_PROJECT_REF`
  explícito de homologação e nunca o de produção), categoria da chave
  pública (JWT `anon` com ref conferindo ou `sb_publishable_...`),
  `service_role`/`sb_secret_`/variável `VITE_*SECRET*` rejeitados em
  qualquer ambiente, URL fictícia + chave inválida rejeitada.
  `check-env --publication` obrigatório em `build`, `build:staging`,
  `desktop:dist` e `desktop:publish` (este último bloqueado:
  distribuição manual, item 10); publicação sem `VITE_APP_ENV`
  explícito não assume development.

## Auditoria Revisão 2 — Unidade C (§5.1–§5.4, 15/12/2026)

- **§5.1 Ambientes (bloqueio de publicação corrigido):** o validador
  identificava o Supabase de desenvolvimento como produção. Agora:
  `production` = `ynmigmkgvcdlzwhcoejn` (oficial, Bar do Naldo);
  `development` = `egfnckltqroptiefzacz` (aceito só como development);
  `staging` = terceiro projeto isolado com `VITE_SUPABASE_PROJECT_REF`
  explícito, diferente dos dois. Espelhado em `src/lib/env.ts` e
  `scripts/check-env.mjs`, com os cinco cenários testados (dev como
  produção rejeitado; oficial como produção aceito; dev como
  development aceito; dev como staging rejeitado; oficial como
  development/staging rejeitado). `check-env --probe` faz verificação
  de conectividade somente leitura (GET `/rest/v1/` com a chave
  pública, exige HTTP 200) atrás de flag explícita; sem a flag,
  nenhuma rede é acessada e o build offline não quebra.
  `.env.example`, `supabase/config.toml` (egfn = desenvolvimento,
  documentado) e variáveis dos workflows atualizados.
- **§5.2 Offline:** migration `202612150006` — venda
  `synced_from_offline` só entra com autorização offline registrada
  válida (mesma empresa, mesmo terminal, mesmo usuário, jti existente
  e não revogado, venda criada dentro da janela de validade, terminal
  provisionado ativo, `client_operation_id` presente). Sem autorização,
  terminal de outra empresa, jti adulterado ou venda nova disfarçada
  (inclusive via service_role): bloqueado. Replay não duplica.
  Empresa suspensa com vendas legítimas pendentes: preserva e
  reconcilia. Superadmin total preservado.
- **§5.3 Somente consulta:** com licença suspensa/vencida, consulta/
  exportação/reconciliação seguem; UPDATE de preço/campos comerciais
  de produtos e variantes, UPDATE em clientes, avanço de pedidos
  (segmento/compra; cancelar é reconciliação) e ajuste de estoque
  (`adjust_stock` com assert explícito) são bloqueados no banco, em
  defesa em profundidade sobre RLS/gates de INSERT existentes.
  **Decisão CRM/operacoes:** a auto-habilitação pelo proprietário
  permanece (compatibilidade do onboarding), mas `crm`/`operacoes`
  só operam dentro do plano contratado (`allowed_modules`), no banco
  e no front — plano sem o módulo bloqueia mesmo auto-habilitado.
  Quem vende mesas/comandas precisa incluir `operacoes` no plano.
- **§5.4 CI:** job Playwright recebe as variáveis Supabase de
  homologação (mesmas do build staging) em `docs/ci/` e
  `.github/workflows/`; comando de concorrência com `set -o pipefail`
  para o `tee` não mascarar falha. Passo exato do Miguel (secrets,
  variables de homologação/produção, environment
  `commercial-approval` com required reviewers, required checks)
  documentado no cabeçalho do workflow.

## Diagnóstico CI vermelho — 15/12/2026 (runs #104 e #105)

- **Suíte completa:** falhou no run #104 (`47f4d2c`) e passou no #105
  (`f9c0adb`, só workflow) e localmente (391/391, UTC/CI=true) —
  flakiness a observar; nenhum teste removido/afrouxado.
- **Build staging (job quality, #105):** variables de homologação
  ausentes/inválidas no GitHub → fail-fast de env derruba o job e
  pula migrations/audit. Correção em `docs/ci/ci-quality-gate.yml`:
  staging só com homologação válida; senão `build:dev` + aviso.
  **Miguel copia `docs/ci/` sobre `.github/workflows/`** (integração
  sem permissão workflows) e configura as variables do terceiro
  projeto isolado.
- **Concorrência PostgreSQL (job database, #105):** morria em ~2s;
  no #104 o `tee` mascarava ("verde" em 2s), o `pipefail` expôs.
  Causa provável: symlinks `native/lib/*.so` do embedded-postgres
  não criados no runner. Correção:
  `autoRehydrateSymlinks: true` no script.
- **Playwright (job e2e):** #104 rotas públicas passaram, gate
  reprovou autenticado ignorado (sem secrets E2E — honesto). #105:
  job passou a exportar `VITE_APP_ENV=staging` sem variables e o app
  morreu no fail-fast. Correção em `playwright.config.ts`: sem
  homologação válida, servidor local sobe em development; gate
  autenticado segue reprovando até secrets configurados.
- **Supabase Preview:** a integração GitHub do Supabase está ligada
  ao projeto **oficial** (`ynmigmkgvcdlzwhcoejn`) e tenta aplicar as
  migrations do repo nele (falha: `user_profiles.is_superadmin` não
  existe no oficial — schema real diverge da baseline). **Não editar
  a baseline para "passar"**: isso poderia fazer a integração avançar
  sobre o banco oficial. Passo do Miguel: no painel do Supabase do
  projeto oficial, desconectar/desativar a integração GitHub (ou
  apontá-la para o projeto de desenvolvimento `egfn`), até a
  migração do oficial ser feita com inventário + backup +
  homologação. A correção de schema entra no plano de migração.
- **Desktop Windows (tag v1.20.0):** falhou em "Typecheck + testes"
  no runner Windows; instalador nem gerado. Observar no próximo run.
- **Run seguinte (`0997c73`):** Playwright E2E passou (gate segue
  reprovando sem secrets E2E — honesto); concorrência ainda morreu
  em ~2s (symlinks não eram a causa, ou não só) → script ganhou modo
  Postgres externo (`PHASE39_PG_HOST`) e o workflow em `docs/ci/`
  usa service container `postgres:16`. Suíte completa falhou de novo
  nesse run (passou no #105 e local 391/391) — flakiness real a
  caçar com o log do job (exige login no GitHub).

## Auditoria Revisão 3 — §10-A, 8 ajustes de código (15/12/2026)

Migration `202612150011_audit_rev3_security.sql` + front/Edge/CI.
Escopo v1.20.0 congelado; fiscal segue bloqueado para todos
(documento real) e módulo fiscal só do superadmin Nexa.

1. **Promoção por e-mail removida (crítica):** trigger
   `trg_promote_official_superadmin` apagado. Autoridade única =
   `platform_staff` (UUID autenticado + `nexa_admin` + ativo),
   concessão por operação administrativa controlada.
   `user_profiles.is_superadmin` virou espelho derivado (trigger
   força o valor a partir de `platform_staff`); front e Edges não
   leem mais a flag. O superadmin do Miguel já tinha registro
   legítimo em `platform_staff` no dev e foi preservado.
2. **Revogação efetiva (crítica):** `get_platform_role()` sem
   fallback na flag; revogar/desativar em `platform_staff`
   sincroniza o espelho e remove os privilégios na hora.
3. **Provisionamento de cargos restrito (crítica):**
   `provision_default_company_roles` só processo interno de
   criação de empresa ou admin autorizado daquela empresa;
   `EXECUTE` revogado de `authenticated` (cross-tenant bloqueia).
4. **Offline pelo checkout real (alta):** venda legítima anterior
   ao vencimento/suspensão sincroniza pelo `checkout_sale_v2`
   completo (autorização validada no checkout, permissão da
   autorização, efeitos internos sem bloqueio da licença atual);
   sem `jti` bloqueia; reenvio não duplica.
5. **Renovação/revogação offline (alta):** renovação marca a
   anterior como supersedida (`superseded_at`), pendente legítima
   anterior reconcilia e venda nova com a antiga bloqueia; emissão
   transacional via RPC `issue_offline_authorization` (só
   `service_role` da Edge; erro ao persistir = não emitir); teto
   de vendas por autorização com lock. Offline segue piloto/
   desabilitado comercialmente.
6. **Subfunções de plano no backend (alta):**
   `estoque_avancado` (inventário físico + lotes),
   `pagamentos_divididos` (checkout + 2º pagamento),
   `permissoes_avancadas` (cargo personalizado/matriz) e
   `personalizacao_comprovantes` (logo/papel/rodapé/barras)
   rejeitados fora do plano em RPC/trigger, homologados nos 4
   planos por testes de API/RPC (PGlite, migrations reais).
7. **Release exige conectividade (alta):** `npm run release:check`
   e `desktop:dist` rodam `check-env --publication --probe`
   obrigatoriamente (build local não exige rede); ambiente omitido
   apontando ao oficial bloqueia mesmo fora de publicação.
   Procedimento em `docs/DEPLOYMENT.md`.
8. **CI concorrência com PostgreSQL externo (alta):** service
   container `postgres:16` + `PHASE39_PG_*` no job `database` de
   `docs/ci/ci-quality-gate.yml`, pronto para o Miguel copiar sobre
   `.github/workflows/` (integração sem permissão workflows).
   Homologação obrigatória não é substituída por build dev.

Testes novos: `src/test/audit-rev3-security.test.ts` (12 cenários).
Pendências externas §10-B continuam do Miguel (integração
GitHub→oficial, homologação isolada, variables/secrets, aprovação
humana, pipeline completa, Hostinger).
