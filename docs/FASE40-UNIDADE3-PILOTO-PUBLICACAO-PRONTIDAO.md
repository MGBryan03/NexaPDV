# Fase 40 — Unidade 3: piloto, publicação e prontidão (40.15–40.20)

## 40.15 Site comercial

Site por benefícios em `src/routes/site.tsx`, preços dos planos e
demonstração interativa. Regra aplicada: só anunciar funcionalidade
homologada — fiscal saiu das alegações, offline virou "piloto
acompanhado (homologação)" e pagamento automático não é prometido
(Pix estático com confirmação manual). Demonstração, orçamento,
atendimento e suporte são os canais de conversão.

## 40.16 Piloto acompanhado

Referência de 7–14 dias, com o cliente atual se concordar e os testes
estiverem concluídos, ou outro cliente autorizado. Observar: vendas,
estoque, caixa, impressão, usabilidade, desempenho, financeiro, offline
(se habilitado), integrações e chamados de suporte. O piloto encerra
por critérios atendidos (operações conferidas sem divergência relevante),
não por número de dias. Execução depende do Miguel e do cliente.

## 40.17 Interrupção imediata do piloto

Parar e conter na hora se ocorrer: vazamento entre empresas; perda de
vendas; duplicação de operações; corrupção de estoque; confirmação
indevida de pagamento; fiscal incorreto; falha que impede operar; erro
financeiro relevante; atualização comprometendo dados locais. Sem
expansão com bloqueio crítico aberto. Procedimento: preservar operações
e evidências, comunicar o cliente, recuperar versão compatível e
reconciliar (40.6).

## 40.18 Publicação Hostinger (preparar; não executar sem autorização)

Sequência: aprovar a candidata → backup → verificar recuperação e
rollback → migrações pendentes (inclui `202612150001` de flags) →
configurações de produção e segredos → build estável → instalador
homologado → atualização controlada em janela de menor impacto →
verificar autenticação e licenças → conferências comerciais → monitorar
→ registrar a versão publicada. **Nada disto foi executado em produção
nesta fase**; cada etapa de produção exige autorização explícita separada.

## 40.19 Indicadores da Nexa

`src/lib/commercial-metrics.ts` calcula, de forma pura e testada:
clientes ativos, MRR, ARR, ticket médio, churn, inadimplência, custo por
cliente, chamados, tempo médio de primeira resposta, receita de
implantação/personalizada e margem operacional. Começar simples
(planilha/Super Admin) e evoluir com dados reais autorizados.

## 40.20 Relatório de prontidão comercial

Versão avaliada: candidata pós-Fase 39 (main com unidades 1–3 da Fase 40).
Decisão de engenharia documentada — não é certificação externa.

| Área | Classificação |
|---|---|
| PDV, estoque, caixa, compras, financeiro, relatórios | Aprovado para piloto |
| CRM, operações, Nexa Connect, NexaCommerce, Pix estático, Super Admin | Aprovado para homologação (parcial) |
| Offline, integração experimental | Aprovado para piloto autorizado |
| Desktop/instalador/periféricos | Aprovado para homologação (físico pendente) |
| Fiscal, Pix automático | Reprovado para venda (desabilitado até homologar) |
| Publicação Hostinger | Não aprovada ainda — depende de autorização e do roteiro 40.18 |

**Classificação geral: Aprovado para piloto acompanhado**, não aprovado
para produção ampla. Riscos e dependências: homologação física Windows,
provedor fiscal/certificado, PSP Pix, assinatura do instalador,
migração validada em cópia isolada e aceite do cliente piloto.
