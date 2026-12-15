# Fase 40 — Unidade 1: congelamento, inventário, flags e planos (40.1–40.3, 40.8)

## 40.1 Congelamento de funcionalidades

A versão atual é a **candidata comercial**. A partir daqui, só entram
correções de estabilidade, segurança, integridade e preparação comercial.
Ideias novas vão para o backlog abaixo, sem entrar na candidata.

Backlog pós-release (registrar, não implementar agora):

- Provedor fiscal real + certificado A1 + homologação SEFAZ.
- PSP Pix real com confirmação automática.
- Assinatura digital do instalador + feed de updates.
- Homologação física Windows/periféricos (39.15/39.16).
- Ajustes do lado White Label (idempotência estável, evidência de pagamento).

## 40.2 Inventário comercial

Fonte única em código: `src/lib/commercial-catalog.ts`
(`COMMERCIAL_MODULES` + `canAdvertise`). Resumo:

| Módulo | Status | Pode anunciar? |
|---|---|---|
| PDV, Estoque, Caixa, Compras, Financeiro, Relatórios | disponível | sim |
| CRM, Operações, Nexa Connect, NexaCommerce, Nexa Payments (Pix estático), Nexa Admin | parcial | só com ressalva |
| Integração experimental, Offline | piloto | não (só piloto autorizado) |
| Nexa Desktop | aguardando homologação física | não como pronto |
| Nexa Fiscal | desabilitado | nunca, até homologar |

Benefícios por área: PDV = agilidade; Estoque = controle; Financeiro =
visibilidade; Compras = fornecedores; CRM = relacionamento; Relatórios =
decisão; E-commerce = vendas online; Integrações = menos trabalho manual;
Offline homologado = continuidade nos limites autorizados.

## 40.3 Feature flags (stable × pilot)

- Núcleo (PDV, estoque, caixa, compras, financeiro, relatórios): ambos.
- Integração experimental e motor offline novo: só `release_channel='pilot'`
  **e** módulo explicitamente habilitado na empresa.
- Fiscal: ninguém, em nenhum canal.
- UI: `resolveFeatureAccess` em `src/lib/commercial-catalog.ts`.
- Backend: `public.company_feature_enabled(company_id, feature)` na
  migration `202612150001_phase40_3_feature_flags.sql` (adiciona
  `companies.release_channel`). **Não aplicada em produção** — aguarda
  autorização explícita da etapa de publicação (40.18).
- `usePermissions.fiscalIncluded` não é mais liberado por plano; só flag
  explícita da empresa, e a emissão continua bloqueada no backend.

## 40.8 Planos comerciais (preliminares)

Tabela em `COMMERCIAL_PLAN_TEMPLATES`
(`src/services/subscription.service.ts`), alinhada à spec:

| Plano | Implantação | Mensalidade |
|---|---|---|
| Essencial | R$ 400 | R$ 100 |
| Pro | R$ 700 | R$ 159,90 |
| Business | R$ 1.000 | R$ 229,90 |
| Enterprise | R$ 1.800+ | R$ 349,90+ |
| NexaCommerce | R$ 1.200 | R$ 149,90 |
| Omnichannel | R$ 2.490 | R$ 349,90 |
| Business 360 | R$ 3.990 | R$ 499,90 |
| Enterprise Integrado | R$ 6.000+ | R$ 799,90+ |

Regras: valores preliminares (considerar custos/impostos antes de
definitivos); nenhum plano inclui fiscal nem offline como promessa;
o acordo vigente do cliente atual (R$ 400 + R$ 100/mês) é preservado
(`resolveEffectiveContractPrice`) e só muda com renegociação autorizada.

## Site (40.15, antecipado nesta unidade)

Alegações corrigidas em `src/routes/site.tsx`: offline virou "piloto
acompanhado (homologação)" e a menção a serviços fiscais saiu do plano
Enterprise. Não anunciar fiscal, pagamento automático nem offline completo
antes da homologação.
