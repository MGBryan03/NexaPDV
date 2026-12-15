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
| Personalização de comprovantes                                 | —         | ✓     | ✓        | ✓                       |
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

\* Não é promessa comercial liberada só pelo plano: offline exige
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
