# NexaPDV — Relatório geral do que foi feito

**Data:** 17/12/2026
**Versão:** v1.20.0 (escopo congelado; classificação: aprovado para piloto acompanhado / candidato avançado de homologação, **não** produção ampla)
**Estado no fechamento deste relatório:** main em `bd3526e` antes deste documento; desenvolvimento com 68/68 migrations; última suíte registrada 537/537 (vitest). Oficial e VPS sem virada executada — a janela é sábado, 19/12/2026.

> Este relatório consolida fases, auditorias, correções, preparação de implantação e pendências. Números são os verificados nos commits/registros citados; o que ainda não foi executado está marcado como pendente, sem ser apresentado como feito. Não contém segredos, identificadores internos de empresas nem dados pessoais de clientes.

## 1. Resumo executivo

O NexaPDV saiu de um PDV/ERP em desenvolvimento para um produto em preparação final de implantação no primeiro cliente (Bar do Naldo, plano Essencial de R$ 100/mês, com uma única exceção combinada: personalização de comprovantes como concessão individual da empresa dele; todo o resto segue à risca o plano mais básico).

Feito até aqui, em linhas gerais:

- Motor comercial unificado, homologação técnica e release comercial concluídos (Fases 38, 39 e 40).
- Oito rodadas de auditoria/correção tratadas e pushadas (Etapa A, residuais, Revisões 2, 3, 4 e 8, relatório final de implantação e consolidação sem PITR).
- Planos, cargos, cobrança e vazamentos de plano corrigidos em tela e no banco.
- Banco oficial inventariado somente leitura, backup lógico feito e restaurado em cópia isolada, migração testada na cópia com reconciliação zerada e rollback provado.
- VPS de produção preparada e ensaiada sem derrubar o sistema legado; snapshot criado em 17/12 (expira em 18/12 — criar outro na sexta).
- Resta executar a janela: sexta 18/12 congelamento/preparação final, sábado 19/12 virada, testes no fim de semana e operação acompanhada a partir de segunda 21/12, se tudo ficar certo.

## 2. Fases do produto

### Fase 38 — Motor comercial unificado (concluída em 14/12/2026)

- 11/11 unidades entregues e pushadas.
- Edge Functions republicadas e ativas; Outbox com agendamento (pg_cron + pg_net + Vault) funcionando.
- Cenário contra banco real encontrou e corrigiu bugs de produção (ex.: retorno/estorno em caixa e agendamento do Outbox).
- Dados de homologação expurgados pelo caminho oficial guardado e auditável.
- Decisões conservadoras registradas, entre elas: estoque negativo recusado na venda presencial e divergência quantificada no offline; Pix estático/manual até existir PSP real homologado; fiscal bloqueado sem provedor; Outbox via pg_cron/pg_net.
- Regra permanente: nunca desabilitar o trigger de guarda de estoque; corrigir os serviços.

### Fase 39 — Homologação técnica real (concluída em 14/12/2026)

- Evidências reproduzíveis de dependências, testes unitários/integração/concorrência, Playwright, atualizações/CI/monitoramento.
- Nenhum item reprovado; itens físicos de Windows/periféricos (39.15/39.16) ficaram pendentes de teste em equipamento real.
- O aplicativo usado pelo cliente atual é um atalho para a página web, portanto o checklist físico do desktop não trava a virada web; ele continua pendente para distribuição desktop.

### Fase 40 — Release comercial e v1.20.0 (concluída em 15/12/2026)

- Catálogo comercial, feature flags estáveis/piloto, importação validada, Super Admin, manuais e preparação de piloto/publicação sem execução prematura.
- Miguel fechou a v1.20.0 “Aprovado para Piloto”.
- Fiscal e Pix automático **não vendáveis** até homologação específica.

## 3. Auditorias e correções

| Rodada | Resultado registrado |
|---|---|
| Auditoria Fase 40 — Etapa A | 8/8; flags reais em front/banco/Edge, plano/licença respeitados, fiscal negado a todos, offline fail-closed só piloto |
| Correções residuais pré-piloto | 10/10; canal de release e autorização offline protegidos, módulos parciais exigem concessão individual, auto-update sem assinatura desligado, validação estrita de ambiente |
| Revisão 2 | Ambiente oficial × desenvolvimento corrigidos em todo o projeto; offline só com autorização legítima; modo consulta realmente somente leitura; CI preparada |
| Revisão 3 | Superadmin só por registro legítimo em `platform_staff` (promoção por e-mail removida), revogação efetiva, provisionamento de cargos restrito, offline pelo checkout real, subfunções de plano no backend, release exige conectividade |
| Revisão 4 | Escrita direta em vendas fechada fora do motor transacional; testes com papel autenticado real; roteiro de migração incremental do oficial |
| Relatório final de implantação | Legado preservado isolado por 7–14 dias (não excluir no sábado), rollback funcional provado na cópia, backup final sem contagens fixas, empresa real identificada com trava, cronograma de 46 verificações sexta→segunda |
| Consolidação sem PITR | Status de empresa com fonte canônica única; saldo histórico de fiado/parcial preservado na migração; limites do backup lógico e política pós-virada documentados |
| Revisão 8 | Permissões comerciais por cargo no backend, webhook comercial desabilitado com correções, ordem única de locks em cobrança, concorrência provada em PostgreSQL real, harness às 68 migrations |

Commits de referência recentes: `2992a22` (Revisão 8), `5a7b0ad` (cobrança), `fb85f93` (status canônico + consolidação), `98dccc7` (vazamentos do Essencial), `4c506f3` (Revisão 4), `ae6fd84` (Revisão 3), `73139d0` (planos × funções).

## 4. Planos, cargos e acesso

Os itens marcados nos cards de cada plano são a fonte da verdade do que cada plano libera:

- **Essencial:** PDV, histórico de vendas, produtos/estoque básico, caixa, equipe e configurações básicas. Sem dashboard, relatórios avançados, financeiro, CRM/fiado, compras ou integrações.
- **Pro:** Essencial + dashboard/relatórios avançados, estoque avançado/inventário, pagamentos divididos, cargos personalizados/permissões avançadas e personalização de comprovantes.
- **Business:** Pro + financeiro/contas/lucratividade, compras/fornecedores, CRM/fiado/fidelidade e módulo de segmento.
- **Enterprise:** Business + integrações/API/webhooks, e-commerce/pedidos online e múltiplas filiais; offline somente em piloto acompanhado autorizado; desktop avançado aguardando homologação.
- **Fiscal (NFC-e/NF-e):** fora de todos os cards e bloqueado para todos até provedor homologado.

Regras implementadas e verificadas:

- Empresa nova nasce exatamente no plano contratado; upgrade/downgrade ativa/desativa exatamente o que entra/sai, inclusive em sessão aberta, sem precisar relogar.
- Proprietário tem tudo **do plano contratado**; demais cargos seguem a matriz de Equipe e Permissões.
- Superadmin legítimo da Nexa tem acesso total para testar e melhorar o sistema; isso não libera emissão fiscal real, que segue bloqueada para todos.
- Vazamentos do Essencial encontrados em revisão visual e corrigidos em tela e backend: fiado, cargos/matriz de permissões, etapas do roteiro de implantação fora do plano, preço/sincronização de e-commerce no produto, estoque ideal/variações, taxa de entrega/serviço, terminal acima do limite, painel desktop fora do piloto, indicador offline indevido e escrita direta em tabelas de módulos fora do plano.
- **Única exceção do Bar do Naldo:** personalização de comprovantes, como concessão individual documentada só para a empresa dele. Não libera a função para outras empresas do Essencial e deve ser preservada na migração.
- Faixa “ambiente de desenvolvimento” com comportamento fail-safe: produção nunca a exibe, mesmo se variável de ambiente faltar ou divergir.
- Tela de assinatura coerente: plano ativo aparece como ativo; fatura do mesmo plano é renovação pendente; upgrade pendente aparece só no plano alvo; sem pedir pagamento para “liberar” plano já ativo.
- Status de empresa/licença com fonte única de verdade; valor desconhecido aparece como divergência explícita, nunca mascarado como ativo/pendente contraditório.

## 5. Modelo fiscal combinado

- A papelada fiscal é do cliente: certificado A1 no CNPJ dele, inscrição estadual, credenciamento SEFAZ para NFC-e e CSC.
- A tecnologia de emissão é da Nexa: contratar e homologar provedor de API fiscal e integrar.
- Módulo e configuração fiscal são **somente do superadmin Nexa**. O cliente não vê no menu, não altera certificado/CSC/provedor/configuração e não cria documentos fictícios; no máximo consulta notas emitidas e status em leitura.
- Confirmado invisível/bloqueado para cliente em menu, URL direta e banco. Emissão real segue bloqueada até provedor e certificado homologados.

## 6. Cobrança e assinatura

Correções fechadas após revisão das telas pelo Miguel:

- **Uma fatura pendente por empresa:** gerar nova fatura (outro plano ou ciclo) cancela/desconsidera automaticamente a anterior pendente, com auditoria e garantia no banco; duplo clique não duplica.
- **Fila do superadmin:** pedidos de troca/renovação visíveis com empresa, plano atual → desejado, ciclo, valor, vencimento, cupom e comprovante; aprovar/recusar/cancelar com justificativa e auditoria, inclusive na própria empresa.
- **Plano atual intacto enquanto aguarda:** gerar fatura não remove permissões; o plano só muda na aprovação do superadmin ou no vencimento sem renovação, seguindo tolerância/suspensão.
- **Anual no total integral:** card e QR exibem/cobram o total do ano já com o desconto comercial, nunca um valor mensal parcelado disfarçado.
- **Permissões comerciais por cargo:** consultar assinatura é de proprietário, gerente e superadmin; trocar plano, gerar fatura, usar cupom, registrar comprovante e renovar é só de proprietário e superadmin; aprovar é só superadmin; caixa, estoquista e financeiro não têm acesso comercial.
- **Webhook comercial desabilitado** com travas de ambiente/segredo/banco e correções de idempotência, ordem de eventos e fatura fechada; Pix automático continua não vendável até homologação com PSP.
- **Concorrência provada** em PostgreSQL real: solicitações simultâneas, aprovação simultânea, cancelamento × aprovação e último cupom resultam em uma fatura aberta, uma extensão e um vencedor, sem deadlock nos cenários executados.
- Varredura adicional corrigiu cupom reutilizável, fatura pendente vencida eterna, aprovação duplicada, downgrade imediato indevido, preço adulterável pelo cliente, planos legados ainda vendáveis e ações que eram apenas visuais sem efeito real.

## 7. Ambientes e banco de dados

### Desenvolvimento

- Supabase de desenvolvimento separado do oficial; todas as migrations e correções recentes foram aplicadas somente nele.
- Estado registrado: **68/68 migrations**; última suíte completa registrada **537/537** testes vitest, além de checks transacionais em PostgreSQL real da Revisão 8.
- Dados de teste antigos foram limpos com escopo confirmado; contas de teste atuais não são as contas oficiais de lançamento.

### Oficial / produção

- Supabase oficial é o banco do Bar do Naldo/Hostinger. Nunca recebeu as migrations novas diretamente: inventário somente leitura encontrou esquema legado de 7 tabelas, nenhuma migration nova registrada e políticas antigas permissivas que serão fechadas na migração homologada.
- Inventário agregado do cliente real: 225 produtos, estoque total 2.779, 648 vendas, 1.978 itens e 8 sessões de caixa; demais empresas encontradas eram de teste e serão excluídas somente na janela, após backup validado.
- Backup lógico feito fora do git e restore provado em PostgreSQL isolado descartável, com contagens/somas conferindo.
- Migração incremental testada somente na cópia isolada: reconciliação com diferenças zero, empresa real preservada no Essencial, empresas de teste fora do modelo novo, RLS fechado, idempotência e rollback funcional testados. Ensaio completo mais recente às 68 migrations: 42 verificações aprovadas e nenhuma falha registrada.
- Identidade da empresa real e das empresas de teste conferidas somente leitura contra o oficial, com trava para abortar em divergência; identificadores internos ficam fora do git.
- Integração automática GitHub → banco oficial confirmada desativada pelo Miguel no painel.
- Auth oficial corrigido: endereço público apontando para o domínio oficial e redirects liberados; fluxo de recuperação de senha volta a ter destino válido.
- **PITR não contratado por decisão do Miguel** (custo mensal mínimo acima do plano do cliente). Proteção adotada: backup lógico validado, backup final no congelamento de sábado, cópia externa e backup lógico automático próprio após a virada, com proposta/check-in em 22/12/2026.
- Legado será preservado isolado por 7–14 dias após a virada; exclusão definitiva só depois, com confirmações e retenção cumpridas.

## 8. VPS, Hostinger e publicação

- Hostinger é uma VPS KVM1 com Ubuntu 24.04. Acesso SSH por chave foi configurado pelo Miguel e testado com aprovação dele.
- Achado da preparação antecipada de 17/12: **o sistema legado roda na mesma VPS** (proxy web existente → gerenciador de processos → Node local). Por isso a preparação não derrubou nem substituiu o que está no ar.
- Preparado sem virada: usuário de serviço, diretórios de releases, swap, limite de logs, backup do frontend legado com hashes e configurações finais prontas sem ativar.
- Ensaio em porta interna/loopback verde: health, tela de login, ausência da faixa de desenvolvimento e reinício do serviço conferidos, com o legado intacto respondendo.
- Node 22 identificado no caminho correto da VPS; as unidades preparadas apontam para ele, evitando a versão antiga presente em outro caminho.
- Snapshot da VPS criado no painel em 17/12/2026 às 07:58. **Ele expira em 18/12/2026**, portanto um novo snapshot deve ser criado na sexta antes da preparação final/janela.
- Valores oficiais de variáveis e segredos entram somente na janela, fora do chat e fora do git. A maior parte pode ser obtida/gerada na hora pelas conexões autorizadas; qualquer valor que só exista com o Miguel será pedido por formulário seguro.

## 9. CI e qualidade

- CI Quality Gate cobre typecheck, lint, testes, build, migrations/banco, Playwright e auditoria de dependências, conforme workflow ativo.
- Run #138 registrou jobs técnicos verdes; aprovação comercial deve ser feita somente no run do commit final congelado na sexta, sem push depois do congelamento.
- Miguel já copiou o passo novo da Revisão 8 para o workflow ativo e conferiu o item “Supabase Preview” no painel, segundo relato dele em 17/12.
- Encoding UTF-8 protegido por configuração do repo e teste de guarda após regressões anteriores.
- Instalador Windows da tag v1.20.0 não foi gerado no runner em tentativa anterior; distribuição desktop continua dependente de homologação física e assinatura.

## 10. Contribuições recentes do Miguel

Além das decisões de produto, plano, fiscal, janela e PITR, Miguel também fez commits próprios recentes, preservados e incorporados a este relatório:

- `f7d3b36` — atualizou o workflow de CI com o passo novo da Revisão 8 e ajustes no workflow desktop. Impacto: o passo de cobrança passou a existir no workflow ativo, não só na cópia documental.
- `e2aac9e` — adicionou o passo “Cobrança Rev8 em PostgreSQL real” ao workflow ativo e sincronizou a cópia em `docs/ci`. Impacto: os checks transacionais de cobrança entram na esteira oficial.
- `f716893` — atualizou o Vite para corrigir advisory crítica apontada no `npm audit`. Impacto: tratou a vulnerabilidade na dependência de build.
- `8580e5d` — fixou Vite 8.1.7 compatível com TanStack Start e sem advisories high/critical no audit, segundo a mensagem do commit. Impacto: mantém a correção de segurança sem quebrar a compatibilidade do framework.

Não foi encontrada, nesta conferência, necessidade de reverter esses commits. A validação final deles faz parte do CI do commit congelado na sexta.

## 11. Janela de implantação combinada

- **Sexta, 18/12/2026:** criar snapshot novo da VPS, harness completo com backup recente às 68 migrations, pré-voo somente leitura do oficial, congelar commit definitivo, aprovar somente o CI desse commit, preparação final da VPS e deploy de ensaio sem apontar o público.
- **Sábado, 19/12/2026 cedo:** bar fechado; backup final no congelamento, migração homologada, Essencial com a única concessão de comprovantes, superadmin oficial novo e troca de credenciais, Edge Functions e segredos, publicação, validação e decisão de manter ou rollback.
- **Sábado/domingo:** testes com o acesso do cliente.
- **Segunda, 21/12/2026:** operação acompanhada se tudo estiver certo.
- **Terça, 22/12/2026:** check-in para propor/implantar o backup lógico automático próprio após o primeiro dia de operação.
- Rollback previsto em camadas: aplicação/releases, proxy/DNS, banco com procedimento funcional testado e preservação do legado; nunca restaurar backup por cima de transações novas sem reconciliação.

## 12. Pendências, donos e datas

| Pendência | Dono | Quando |
|---|---|---|
| Snapshot novo da VPS (o de 17/12 expira em 18/12) | Miguel/Dexter no painel | Sexta 18/12 |
| Harness final às 68 migrations com backup recente e pré-voo somente leitura do oficial | Dexter | Sexta 18/12 |
| Congelar commit definitivo e aprovar somente o CI dele | Miguel + Dexter | Sexta 18/12 |
| Valores oficiais de variáveis/segredos na VPS e Edge Functions | Miguel + Dexter, fora do chat/git | Janela de sábado |
| Backup final, migração, superadmin oficial novo e troca de credenciais | Dexter com Miguel | Sábado 19/12 |
| Definir vencimento da assinatura Essencial do Bar do Naldo | Miguel | Na janela |
| Decidir anomalias históricas preservadas: venda com troco de R$ 8.019, produto com estoque −55 e sessão de caixa histórica aberta | Miguel | Antes/na janela, sem alterar histórico sem decisão |
| Testes com acesso do cliente e decisão de liberar segunda | Miguel + cliente | Fim de semana |
| Backup lógico automático próprio | Dexter propõe, Miguel aprova | Check-in 22/12 |
| Checklist físico Windows/periféricos, assinatura do instalador e feed de atualização | Miguel/provedor | Depois da virada web; não trava sábado |
| Provedor fiscal, certificado do cliente e homologação de emissão | Nexa + cliente | Antes de vender/anunciar fiscal |
| PSP Pix, webhook comercial e segredos de billing/origens | Miguel/provedor | Antes de vender Pix automático |

## 13. O que explicitamente ainda não foi feito

- A virada de produção ainda não aconteceu; banco oficial e publicação oficial seguem para sábado.
- Fiscal real e Pix automático não estão homologados nem vendáveis.
- Desktop Windows não está homologado fisicamente nem assinado para distribuição ampla.
- Backup automático próprio ainda é especificação/check-in, não rotina ativa.
- Legado ainda não foi excluído e não deve ser excluído no sábado; fica isolado por 7–14 dias.

## 14. Referências no repo

- `docs/DEPLOYMENT.md`
- `docs/IMPLANTACAO-VPS-SABADO.md`
- `docs/IMPLANTACAO-6-JANELA-BAR-DO-NALDO.md`
- `docs/IMPLANTACAO-4-HOSTINGER.md`
- `docs/IMPLANTACAO-5-INSTALADOR-WINDOWS.md`
- `docs/AUDITORIA-PLANOS-FUNCOES.md`
- `docs/COBRANCA-RECONCILIACAO-E-WEBHOOK.md`
- `docs/BACKUP-AUTOMATICO-POS-VIRADA.md`
- `docs/FASE39-RELATORIO-EVIDENCIAS.md`
- `docs/RELATORIO_PRONTIDAO_COMERCIAL_V1_20.md`
- `docs/AUDITORIA_REV10_RESPOSTA.md`

## Adendo — Revisão 10 (17/12/2026, após o fechamento acima)

Auditoria complementar §§5–12 implementada sem migration nem
funcionalidade nova (detalhe e checklist de 30 itens em
`docs/AUDITORIA_REV10_RESPOSTA.md`): workflow financeiro com
tolerância com prazo (fim da sexta) e gate no `release:check`;
instruções conflitantes de DNS eliminadas (DNS preservado, sem
baixar TTL, sem novo certificado); portas definitivas legado 3000 ×
novo 3001 (config inativa da VPS ajustada e conferida, ensaio de
sexta só em listener privado/túnel); histórico/runner em 69
migrations; hashes cada arquivo contra o próprio manifesto;
congelamento T0 efetivo e snapshot novo de sexta reforçados.
Restam do Miguel: copiar o workflow e aprovar a CI congelada na
sexta, snapshot no painel e vencimento do Naldo.
