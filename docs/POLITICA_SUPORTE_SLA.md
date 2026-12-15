# Política de Suporte, Atendimento e Níveis de Serviço — NexaERP / NexaPDV
**Versão:** 1.0 (Vigência a partir da release v1.20.0)  
**Diretriz Operacional:** Compromissos realistas compatíveis com a capacidade atual de engenharia e operação, sem promessas de disponibilidade ininterrupta 24/7.

---

## 1. Horários e Canais Oficiais de Atendimento
- **Horário comercial padrão:** Segunda a sexta-feira, das **08:00 às 18:00** (horário de Brasília), exceto feriados nacionais.
- **Plantão restrito para incidentes críticos (P1):** Sábados das **08:00 às 14:00** exclusivamente para estabelecimentos totalmente impedidos de registrar vendas no caixa.
- **Canais oficiais:**
  1. **Central de Suporte dentro do NexaPDV** (canal principal para registro, anexo de evidências e rastreio de protocolo).
  2. **WhatsApp / Contato Comercial de Suporte** (para triagem rápida e alinhamento de acesso remoto em chamados P1/P2).
- **Chamados fora do horário:** Podem ser abertos a qualquer momento na Central do sistema e entram na fila no início do próximo turno útil.

---

## 2. Matriz de Prioridades e Prazos (Primeira Resposta × Resolução)
> **Importante:** O **prazo de primeira resposta** é o tempo máximo para análise inicial, triagem e contato com o cliente. O **prazo de resolução** varia conforme a complexidade técnica (configuração, correção de código ou dependência de terceiros como internet/provedor).

| Categoria | Exemplo Prático | Prioridade | Primeira Resposta (Alvo) | Meta de Contorno / Resolução |
| :---: | :--- | :---: | :---: | :--- |
| **P1** | Estabelecimento totalmente impedido de vender no caixa | **Crítica** | Até **1 hora** (em horário de atendimento/plantão) | Contorno operacional imediato em até **4 horas**; correção definitiva conforme complexidade |
| **P2** | Saldo de estoque ou relatório financeiro inconsistente, sem parar o caixa | **Alta** | Até **4 horas úteis** | Análise e saneamento em até **1 a 2 dias úteis** |
| **P3** | Funcionalidade secundária indisponível (ex.: exportação específica, filtro) | **Média** | Até **1 dia útil** | Correção em até **3 a 5 dias úteis** ou próxima atualização programada |
| **P4** | Dúvida de utilização operacional já coberta nos manuais | **Normal** | Até **1 dia útil** | Orientação direta e envio do manual correspondente no mesmo atendimento |
| **P5** | Solicitação de melhoria ou nova funcionalidade | **Planejamento** | Até **3 dias úteis** | Avaliação de viabilidade e entrada no *roadmap* (sem prazo fixo de entrega) |

---

## 3. Escopo: Incluso na Mensalidade × Cobrado Separadamente

### O que está INCLUSO na mensalidade
- Correção de falhas comprovadas (bugs) nas funcionalidades homologadas do plano contratado.
- Atualizações evolutivas e de segurança da versão estável (`stable`).
- Orientação operacional básica para dúvidas sobre fluxos do dia a dia (caixa, vendas, estoque, financeiro).
- Apoio remoto pontual para diagnóstico de falhas do sistema.

### O que é COBRADO SEPARADAMENTE (Serviço Avulso / Sob Orçamento)
- **Nova implantação / reimplantação completa** após troca de equipamentos ou formatação de computadores do cliente.
- **Treinamento presencial ou turmas extras** além do pacote inicial previsto na contratação.
- **Importação/saneamento complexo de planilhas** fora do modelo padrão do sistema.
- **Visitas técnicas presenciais** (sujeitas à disponibilidade de agenda, taxa de deslocamento e hora técnica).
- **Desenvolvimento de funcionalidades exclusivas / customizações sob medida** (sujeitas à aprovação técnica e orçamento próprio).
- **Suporte a problemas externos ao NexaPDV:** queda de internet local, rede Wi-Fi instável, vírus/defeito no Windows, troca de cabo de impressora ou falha física de hardware.

---

## 4. Condições para Suporte Remoto e Visitas Presenciais
- **Suporte Remoto:** Realizado somente mediante autorização explícita do responsável pelo estabelecimento (via ferramenta segura de acesso remoto ou sessão temporária auditada do Super Admin), durante o horário comercial.
- **Visitas Presenciais:** Atendidas sob agendamento prévio quando o problema não puder ser resolvido remotamente, com valores de deslocamento e atendimento informados antes da saída do técnico.

---

## 5. Procedimentos em Caso de Indisponibilidade
1. **Comunicação transparente:** Em caso de instabilidade na infraestrutura em nuvem ou manutenção emergencial, os clientes ativos são avisados pelos canais oficiais com status e previsão de normalização.
2. **Operação de contingência no estabelecimento:**
   - Se o estabelecimento possuir modo offline habilitado, continua operando localmente e sincroniza após o retorno.
   - Caso contrário, orienta-se o registro manual temporário (talão/planilha de contingência) para lançamento posterior assim que o serviço estabilizar.
3. **Sem garantia de disponibilidade ininterrupta (24/7):** Por utilizar infraestrutura gerenciada de terceiros e equipe enxuta de operação, o contrato não promete disponibilidade de 100% nem atendimento presencial imediato fora da janela comercial.
