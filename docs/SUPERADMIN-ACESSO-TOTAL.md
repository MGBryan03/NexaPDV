# Superadmin Nexa — acesso total

Regra vigente desde 15/12/2026 (ordem do Miguel): o superadmin Nexa
legítimo acessa tudo no sistema, sem restrição de plano, flag
individual de módulo, canal (stable/pilot), módulo experimental ou
licença, para validar e melhorar o produto.

## Quem é superadmin (autoridade é o banco)

- Sessão autenticada (`auth.uid()`) de Administrador Nexa:
  `platform_staff` com `platform_role = 'nexa_admin'` e `active = true`,
  ou `user_profiles.is_superadmin = true` (via `get_platform_role()` /
  `is_nexa_admin()`), com perfil, quando existe, em status `ativo`.
- No banco: `public.is_nexa_superadmin_actor()` (migration
  `202612150005_superadmin_total_access.sql`).
- No front: `usePermissions` confirma via RPC `is_nexa_admin`; nenhuma
  flag de cliente concede acesso.
- Proprietário comum, `nexa_support`, anon e `service_role` puro não
  são superadmin. Chamadas sem ator humano (API por chave, webhooks,
  cron) continuam sujeitas à política comercial da empresa.

## O que fica liberado

- Front: todas as rotas autenticadas e itens de menu, `FeatureGate`
  nunca bloqueia, matriz de permissões total, qualquer plano.
- Serviços: `assertFeatureAccess` confirma no banco
  (`company_feature_enabled`), que reconhece o ator superadmin.
- Banco: `company_feature_enabled`/`company_feature_read_enabled`,
  `assert_company_feature`, triggers `trg_feature_gate_*` (inclusive
  pedido omnichannel), campos comerciais da empresa, licenciamento,
  limites de plano e permissões de cargo
  (`has_company_permission`, `cash_close_mode`, `get_my_permissions`,
  `upsert_company_role`) não bloqueiam o superadmin, mesmo com licença
  suspensa/vencida.
- Edge Functions com ator humano (fiscal, offline-auth): reconhecem o
  ator JWT confirmado no banco (`isNexaSuperadminActor`) e não aplicam
  licença/plano/canal/flag. Tetos de risco offline continuam valendo.

## O que continua bloqueado para todos

- Documento fiscal real: `INSERT` em `fiscal_documents` é negado para
  todos, inclusive superadmin e `service_role`, até existir provedor e
  certificado homologados. O superadmin acessa a tela fiscal, salva
  configuração/perfis e testa a operação, que termina no bloqueio
  honesto de adaptador não registrado — sem fabricar documento, chave,
  protocolo ou numeração. Fiscal continua desabilitado e não vendável.
- Módulo desconhecido: fail-closed, mesmo para o superadmin.
- Usuário inativo, isolamento multi-tenant/RLS, trigger de guarda de
  estoque e auditoria: inalterados.

## Testes

- `src/test/superadmin-total-access.test.ts`: política do front nos
  dois lados (superadmin × proprietário comum) e camadas.
- `src/test/phase39-integration.test.ts` (describe "Superadmin total"):
  empresa stable sem flags com licença suspensa — proprietário,
  superadmin por flag, `platform_staff`, `nexa_support`, anon,
  `service_role` e perfil inativo, incluindo venda real pelo checkout.
