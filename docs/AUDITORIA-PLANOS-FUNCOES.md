# Auditoria planos × funções — 15/12/2026

Fonte da verdade: itens marcados nos cards de cada plano (site e Minha
Assinatura, `saas_plans.features`). O acesso real (menu, rotas,
serviços, triggers e `company_feature_enabled` no banco) tem que bater
exatamente com o card. Catálogo canônico único:
`PLAN_CATALOG` em `src/lib/commercial-catalog.ts`, espelhado em
`saas_plans.allowed_modules` pela migration
`202612150010_plan_catalog_modules_audit.sql`.

## Matriz final (o que cada plano libera de verdade)

| Função                                                         | Essencial | Pro   | Business | Enterprise              |
| -------------------------------------------------------------- | --------- | ----- | -------- | ----------------------- |
| PDV / frente de caixa / histórico de vendas                    | ✓         | ✓     | ✓        | ✓                       |
| Produtos e estoque básico                                      | ✓         | ✓     | ✓        | ✓                       |
| Caixa (abertura/fechamento)                                    | ✓         | ✓     | ✓        | ✓                       |
| Equipe básica (convites, cargos padrão) e configurações        | ✓         | ✓     | ✓        | ✓                       |
| Dashboard administrativo e relatórios avançados                | —         | ✓     | ✓        | ✓                       |
| Estoque avançado / inventário / lotes / reposição              | —         | ✓     | ✓        | ✓                       |
| Pagamentos divididos / divisão da conta                        | —         | ✓     | ✓        | ✓                       |
| Cargos personalizados e permissões avançadas                   | —         | ✓     | ✓        | ✓                       |
| Personalização de comprovantes                                 | —*        | ✓     | ✓        | ✓                       |
| Financeiro completo / contas a pagar e receber / lucratividade | —         | —     | ✓        | ✓                       |
| Compras e fornecedores                                         | —         | —     | ✓        | ✓                       |
| CRM / fiado / fidelidade                                       | —         | —     | ✓        | ✓                       |
| Módulo específico do segmento (mesas/comandas etc.)            | —         | —     | ✓        | ✓                       |
| Integrações / API / webhooks                                   | —         | —     | —        | ✓                       |
| E-commerce / pedidos online (NexaCommerce)                     | —         | —     | —        | ✓                       |
| Múltiplas filiais                                              | —         | —     | —        | ✓                       |
| Offline                                                        | —         | —     | —        | piloto acompanhado*     |
| Aplicativo desktop avançado                                    | —         | —     | —        | aguardando homologação* |
| Fiscal NFC-e/NF-e                                              | —         | —     | —        | — (bloqueado)*          |
| Terminais de caixa                                             | 1         | até 3 | até 5    | adicionais por contrato |

\* Personalização de comprovantes no Essencial só por concessão
individual documentada da empresa (`company_feature_concessions`,
migration 202612160002; hoje: Bar do Naldo, combinado no plano
atual) — nunca para todo Essencial e a empresa não se concede.
Offline/desktop/fiscal não são promessa comercial liberada só pelo plano: offline exige
canal pilot + autorização explícita da empresa; desktop aguarda
homologação física Windows; fiscal não consta de nenhum card e segue
bloqueado para todos (só o superadmin Nexa acessa a tela para teste;
emissão real exige provedor e certificado homologados).

Cargos (Proprietário/Gerente/Financeiro/Estoquista/Caixa) operam
dentro do plano: cargo nunca amplia o plano. Superadmin Nexa tem
acesso total. Licença suspensa/vencida: somente consulta/exportação
do que a empresa já tinha; operação nova bloqueada.

## Divergências encontradas e corrigidas

1. Essencial liberava dashboard/relatórios, financeiro, CRM/fiado e
   compras/fornecedores (itens do Pro/Business nos cards).
2. Pro liberava financeiro/CRM/compras e integrações/API/omnichannel
   (itens do Business/Enterprise).
3. Business liberava integrações/API e anunciava "Emissão fiscal
   NFC-e/NF-e" sem provedor homologado; Enterprise anunciava fiscal
   completo e não provisionava e-commerce.
4. `operacoes`, `nexacommerce` e `offline` liberavam por
   concessão/canal sem o plano correspondente. Agora concessão
   individual documentada (`segment_ops`, `nexacommerce`,
   `nexa_payments`, offline autorizado, experimental pilot) é
   preservada em `enabled_modules`, mas só ativa dentro do
   plano/canal — volta a valer no upgrade, sem apagar dados.
5. Fallback sem plano/assinatura liberava o núcleo inteiro
   (compras/CRM/financeiro/relatórios); agora é o Essencial estrito.
6. `max_branches` Pro/Business era 2 sem múltiplas filiais no card;
   agora 1 (múltiplas filiais só no Enterprise).
7. Subfunções do Pro dentro de telas do Essencial estavam abertas:
   abas de estoque avançado/inventário, pagamentos divididos/divisão
   da conta e cargos personalizados/matriz editável agora exigem as
   subfunções do plano (`estoque_avancado`, `pagamentos_divididos`,
   `permissoes_avancadas`, `personalizacao_comprovantes`).
8. Cards fallback do site/Minha Assinatura e highlights padrão
   divergiam do banco; agora vêm do catálogo canônico. SuperAdmin não
   consegue mais marcar fiscal nem salvar plano canônico com módulos
   fora do catálogo. Manual fiscal virou aviso de homologação.

## Empresas existentes, novas e troca de plano

- A migration reconcilia `enabled_modules` de todas as empresas pelo
  plano vigente (sync estrito da 202612150008), preservando concessões
  documentadas e gravando `company_plan_history`. Nenhum dado
  operacional é apagado; histórico continua consultável.
- Empresa nova nasce exatamente com o plano contratado (sem
  assinatura, Essencial estrito).
- Upgrade ativa o que entra; downgrade desativa o que sai, com efeito
  imediato na sessão aberta (realtime + invalidação já existentes).
- Editar o texto livre do card no SuperAdmin não concede módulo: quem
  decide é `allowed_modules` do catálogo canônico. Para mudar o que
  um plano libera, altere o catálogo e uma migration nova.

## Testes

- `src/test/plan-catalog-matrix.test.ts`: matriz completa plano ×
  módulo, dashboard fora do Essencial, offline só Enterprise piloto,
  fiscal fora de todos os cards/planos, limites e espelho na migration.
- `src/test/access-plan-roles.test.ts`: front + banco (PGlite) com
  planos divergentes pré-auditoria corrigidos pela 202612150010,
  empresa nova, upgrade/downgrade ida e volta, concessões preservadas
  inativas fora do plano, cargos e superadmin.

## Vazamentos do Essencial — 16/12/2026 (prints do Miguel)

Subfunções dentro de telas do Essencial estavam abertas mesmo com a
matriz acima correta no menu/rotas. Correção na migration
`202612160002_plan_leaks_essencial_audit.sql` + front; testes em
`src/test/plan-leaks-essencial.test.ts` (11 cenários, PGlite com
todas as migrations + política do front).

| Achado                                                                                                                                        | Plano correto                           | Onde vazava                                                                                     | Correção                                                                                                                                                                                                                                           |
| --------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pagamento parcial/saldo pendente (conta a receber), métodos fiado/vale-presente/crédito do cliente e dados do cliente no fechamento           | Business+ (CRM/financeiro)              | UI do PDV (só exigia PDV) e backend (checkout aceitava `allow_partial`/fiado em qualquer plano) | UI só com CRM; triggers em `sales`/`sale_payments`/`financial_entries`/`customer_ledger`/saldos de `customers` recusam operação nova fora do plano (baixa/estorno/reconciliação offline preservados)                                               |
| Matriz de permissões visível e cargo personalizado atribuível                                                                                 | Pro+ (`permissoes_avancadas`)           | Tela Equipe (matriz sempre visível; convite/troca aceitavam cargo personalizado legado)         | Essencial vê só equipe básica (convite com cargos padrão); backend recusa convite/troca para cargo personalizado fora do Pro+                                                                                                                      |
| Etapa "Instalação dos terminais" (e seleção do segmento) no roteiro                                                                           | Desktop Enterprise / segmento Business+ | Roteiro fixo de 13 etapas para todos                                                            | Roteiro filtrado pelo plano/concessão e renumerado (`src/lib/onboarding-steps.ts`); segmento fora do Business não concede `segment_ops`                                                                                                            |
| Preço Online/E-commerce e Sincronizar com e-commerce no produto                                                                               | Enterprise                              | Formulário do produto e backend (gravável em qualquer plano)                                    | Campos só com e-commerce; backend recusa preço online/sync fora do Enterprise e produto básico nasce fora do canal                                                                                                                                 |
| Personalização de comprovantes visível/editável no Essencial                                                                                  | Pro+ ou concessão individual            | Modal do cupom (backend já recusava) e onboarding (largura da bobina)                           | Campos só Pro+/concessão; concessão documentada por empresa (`company_feature_concessions`, só Nexa concede, com motivo) mantém a função combinada do Bar do Naldo sem liberar todo Essencial; passo 30 da implantação concede por UUID confirmado |
| Estoque ideal/reposição, variações e múltiplos códigos no produto                                                                             | Pro+ (`estoque_avancado`)               | Formulário/listagem/exportação CSV e backend                                                    | Campos/seções/coluna só Pro+; importação ignora estoque ideal fora do plano; backend recusa                                                                                                                                                        |
| Taxa de entrega/serviço no fechamento                                                                                                         | Business+ (segmento)                    | UI do PDV e backend                                                                             | Campos só com módulo do segmento; backend recusa taxa nova fora do plano                                                                                                                                                                           |
| Novo Terminal no caixa e painel Desktop no Configurar Empresa                                                                                 | Limite do card / Enterprise             | UI (backend já limitava terminais)                                                              | Formulário some no limite do plano; painel desktop só com `nexa_desktop`                                                                                                                                                                           |
| Indicador/motor offline para todos                                                                                                            | Enterprise piloto autorizado            | Header                                                                                          | Só com offline autorizado ou fila pendente para reconciliar                                                                                                                                                                                        |
| INSERT direto em tabelas de módulo (fornecedores, vale-presente, cupons, contas bancárias, centros de custo, transferências, títulos manuais) | Business+                               | Backend (RLS de tenant apenas)                                                                  | Gates de INSERT por módulo, como os já existentes de clientes/compras/API                                                                                                                                                                          |
| Empresa se concedendo subfunção do Pro via `enabled_modules`                                                                                  | Pro+                                    | Backend (`protect_company_commercial_fields`)                                                   | Subfunções saem da lista de auto-habilitação; quem provisiona é o plano ou a Nexa                                                                                                                                                                  |

Já estava certo e foi confirmado sem refazer: menu e URL direta de
Dashboard/relatórios, financeiro, CRM, compras, integrações/API
(`/integracoes` bloqueia com "Módulo não autorizado"), pedidos
online, operação do segmento e fiscal; abas de estoque avançado;
pagamentos divididos/divisão da conta; criar/editar cargo
personalizado e matriz; limites de terminais/usuários/filiais no
backend; superadmin total e proprietário dentro do plano.
