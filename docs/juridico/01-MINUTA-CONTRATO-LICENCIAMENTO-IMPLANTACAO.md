# Minuta Referencial — Contrato de Implantação e Licenciamento SaaS (NexaERP / NexaPDV)
> **AVISO IMPORTANTE:** Este documento é uma **minuta operacional de referência** estruturada para organizar os termos comerciais do NexaERP / NexaPDV. Antes de ser utilizado como instrumento definitivo pela futura empresa, deverá ser **revisado e validado por advogado e contador habilitados**.

---

## 1. Objeto e Licenciamento de Software
1.1. Concessão de licença de uso temporária, não exclusiva e intransferível do software **NexaERP / NexaPDV**, na modalidade SaaS (*Software as a Service*), restrita aos módulos contratados e efetivamente homologados na versão vigente.  
1.2. Funcionalidades em desenvolvimento ou homologação (tais como emissão fiscal NFC-e/NF-e, confirmação automática de pagamentos e loja virtual White Label) **não integram o escopo obrigatório** salvo contratação específica após homologação oficial.

## 2. Implantação e Configuração Inicial
2.1. A implantação segue o Procedimento Operacional Padrão (`docs/POP_IMPLANTACAO_CLIENTES.md`), abrangendo criação do ambiente, importação de catálogo validado, configuração de usuários e treinamento inicial.  
2.2. A taxa de implantação é devida na contratação e remunera o esforço técnico inicial, não se confundindo com a mensalidade recorrente.

## 3. Mensalidades, Reajuste e Acordos Vigentes
3.1. A licença mensal é cobrada conforme o plano e limites contratados (usuários, terminais/caixas e módulos).  
3.2. Condições comerciais anteriormente acordadas (ex.: contratos legados vigentes) permanecem preservadas enquanto não houver aditivo ou renegociação expressa entre as partes.  
3.3. A inadimplência superior ao prazo de carência configurado poderá acarretar suspensão temporária do acesso operacional, preservando-se a integridade dos dados armazenados para regularização ou exportação.

## 4. Política de Suporte e Desenvolvimento Personalizado
4.1. O atendimento técnico segue os horários, canais e prioridades (P1 a P5) definidos em `docs/POLITICA_SUPORTE_SLA.md`.  
4.2. **Desenvolvimento personalizado:** Solicitações de recursos exclusivos ou customizações sob medida não estão inclusas na mensalidade e dependem de análise de viabilidade, orçamento próprio e cronograma aprovado por escrito.

## 5. Cancelamento, Retenção e Exportação de Informações
5.1. O contratante poderá solicitar o cancelamento da assinatura a qualquer momento, sem multa rescisória oculta, respeitando o fechamento do ciclo mensal vigente.  
5.2. **Exportação dos dados:** Antes ou até 30 (trinta) dias após o encerramento, o estabelecimento poderá exportar seus cadastros (produtos, clientes, vendas e relatórios) nos formatos padrão disponíveis no sistema (CSV/Excel), garantindo portabilidade das informações.  
5.3. Após o prazo de retenção contratual e obrigações legais aplicáveis, os dados operacionais do ambiente poderão ser excluídos definitivamente.

## 6. Responsabilidades sobre Equipamentos e Serviços Externos
6.1. **Equipamentos locais:** O contratante é responsável pela manutenção física, sistema operacional (Windows), rede elétrica, internet local, cabos, leitores de código de barras e impressoras térmicas do estabelecimento.  
6.2. **Serviços externos:** O NexaPDV não responde por indisponibilidades causadas por operadoras de internet, energia elétrica, provedores de nuvem, meios de pagamento externos ou serviços governamentais (SEFAZ) quando habilitados.

## 7. Disponibilidade e Recuperação do Serviço
7.1. A plataforma adota rotinas de backup, controle de migrações e plano de recuperação (`docs/RUNBOOK_RECUPERACAO_V1_20.md`), sem prometer disponibilidade ininterrupta de 100% (24/7).

## 8. Propriedade Intelectual e Bibliotecas de Terceiros
8.1. Todo o código-fonte proprietário, marca, identidade visual, arquitetura e documentação do NexaERP / NexaPDV pertencem exclusivamente ao titular **Miguel Bryan Silva de Oliveira** (ou pessoa jurídica sucessora), sendo vedada engenharia reversa, cópia ou redistribuição não autorizada.  
8.2. Bibliotecas de código aberto utilizadas na construção do software permanecem regidas por suas respectivas licenças, listadas integralmente em `THIRD_PARTY_NOTICES.md`.
