# Cobrança Nexa — reconciliação manual e webhook (Revisão 8 §5.2–§5.5)

Procedimento administrativo do superadmin Nexa para pagamentos que
não correspondem à fatura vigente, e estado da cobrança automática.
Vale a partir de 16/12/2026. Bar do Naldo: Essencial R$ 100/mês,
cobrança manual, única concessão individual é a personalização de
comprovantes.

## Permissões comerciais por cargo (§5.2, no banco)

| Operação                                  | Proprietário | Gerente | Caixa/Estoquista/Financeiro | Superadmin |
| ----------------------------------------- | ------------ | ------- | --------------------------- | ---------- |
| Consultar assinatura/faturas              | Sim          | Sim     | Não                         | Sim        |
| Solicitar upgrade/downgrade, gerar fatura | Sim          | Não     | Não                         | Sim        |
| Cancelar fatura, cupom, comprovante/nota  | Sim          | Não     | Não                         | Sim        |
| Alterar renovação automática              | Sim          | Não     | Não                         | Sim        |
| Aprovar/recusar pagamento                 | Não          | Não     | Não                         | Sim        |

Gerente não tem permissão comercial de escrita (decisão conservadora
da Revisão 8); conceder isso um dia é decisão nova do Miguel, com
migration e teste próprios. A regra vive nas RPCs
(`billing_assert_company_actor`) e na RLS de leitura
(`billing_actor_can_read`), não só na tela.

## Pagamento de fatura substituída/cancelada/duplicado/valor incorreto (§5.3)

Cenário: o cliente copia o código PIX de uma fatura, solicita outro
plano (a fatura anterior é cancelada automaticamente — só a última
vale) e depois paga o código antigo. O cancelamento no NexaPDV não
garante que o código copiado pare de funcionar no app bancário.
**O recebimento nunca é ignorado e nunca ativa nada automaticamente.**

| Evento                                                      | Tratamento                                                    |
| ----------------------------------------------------------- | ------------------------------------------------------------- |
| Pagamento da fatura vigente, valor exato                    | Aprovação normal na fila do superadmin, com justificativa     |
| Pagamento de fatura substituída/cancelada/recusada/expirada | Reconciliação manual (passos abaixo); sem ativação automática |
| Pagamento duplicado (mesma fatura paga 2x)                  | Identificar, registrar e tratar como crédito ou devolução     |
| Pagamento com valor incorreto (menor ou maior)              | Não ativar automaticamente; completar, creditar ou devolver   |
| Pagamento após cancelamento                                 | Analisar crédito ou devolução com o cliente                   |

### Passos da reconciliação manual (superadmin)

1. **Identificar**: conferir no extrato da conta recebedora o valor,
   a data/hora e o pagador; localizar a empresa e as faturas dela
   (vigente, substituídas/canceladas e pagas) no painel Superadmin.
   Se o cliente enviou comprovante, conferir contra o extrato — o
   comprovante sozinho não aprova nada.
2. **Registrar antes de decidir**: anotar o caso (empresa, valor,
   data, fatura correspondente se houver, canal) no registro
   operacional da Nexa. Nenhum recebimento fica só na memória ou no
   extrato sem registro.
3. **Decidir com o cliente**, nesta ordem de preferência:
   - **Aproveitar como crédito**: se existe fatura vigente do mesmo
     valor (ou o cliente quer o plano da fatura paga), aprovar a
     fatura **vigente** na fila com justificativa citando o pagamento
     recebido fora dela (data/valor). Nunca "reabrir" nem aprovar a
     fatura cancelada: a baixa é sempre na fatura vigente, para o
     histórico continuar íntegro e auditável.
   - **Crédito para o próximo ciclo**: se já está tudo pago, registrar
     o crédito e abater na próxima fatura gerando-a pelo fluxo normal
     (cupom/desconto administrativo auditado, se aplicável) — nunca
     editando valor de fatura na mão.
   - **Devolução**: devolver pelo mesmo meio (PIX para a chave do
     pagador) quando o cliente não quer crédito, pagou duplicado ou
     o valor não corresponde a nenhum plano. Guardar o comprovante da
     devolução junto ao registro do passo 2.
4. **Valor incorreto**: menor que a fatura = não aprovar até
   complementar a diferença ou o cliente aceitar plano/ciclo do valor
   pago (gerando fatura nova pelo fluxo normal); maior = aprovar a
   vigente e tratar a diferença como crédito/devolução. Nunca ajustar
   `final_amount` direto no banco.
5. **Fechar o caso**: registrar a decisão final (aproveitado como
   crédito em qual fatura / devolvido em qual data) e avisar o
   cliente. Caso sem decisão em até 5 dias úteis volta para a pauta
   do superadmin — não expira em silêncio.

Não existe (nem é necessário agora) sistema automático de
devoluções; o procedimento acima é o controle. Se um dia o webhook
for homologado, pagamento em fatura fechada continua caindo aqui:
a RPC recusa a ativação automática e grava evento
`webhook_paid_on_closed_invoice` para esta fila manual.

## Webhook de cobrança automática: DESABILITADO (§5.4)

Manter desabilitado comercialmente até homologação específica com
gateway real. Três travas, todas precisam estar ligadas para
processar — hoje nenhuma está:

1. `SAAS_BILLING_WEBHOOK_ENABLED=true` no ambiente da Edge
   `nexapdv-api` (ausente = desligado, responde 503);
2. `SAAS_BILLING_WEBHOOK_SECRET` presente (assinatura HMAC);
3. `saas_billing_settings.webhook_active = true` no banco (a RPC
   recusa com `WEBHOOK_DISABLED` sem isso; hoje `false` e
   `gateway_provider = 'pix_manual'`).

Correções já aplicadas para a homologação futura (migration
`202612160005`): `company_id` do evento confrontado com a empresa
dona da fatura dentro da RPC; evento registrado **antes** do
processamento financeiro, com idempotência pela unique
`(scope, provider_code, provider_event_id)` — erro de inserção que
não é duplicado propaga, nunca vira "replay"; evento
antigo/fora de ordem (`past_due`/`canceled`) não suspende licença
mais recente; fatura fechada nunca ativa automaticamente (§5.3).
Homologar exige ainda: gateway escolhido, eventos reais de teste,
valor/moeda confrontados e ensaio de replay/fora de ordem — fora do
escopo da janela do Bar do Naldo, que segue manual.

## Concorrência (§5.5)

Ordem única de locks nas RPCs financeiras: **assinatura → fatura →
cupom**. Cenários provados em PostgreSQL real
(`scripts/billing-rev8-real-pg.mjs`, também no CI): solicitações
idênticas, dois upgrades diferentes, aprovação simultânea,
cancelamento durante aprovação, último cupom simultâneo e
solicitação × confirmação — resultado: 1 fatura aberta, 1 extensão
de licença, sem deadlock e sem inconsistência.
