# Matriz de Conformidade Comercial, Jurídica e Técnica (Etapa 40.14)

| # | Tópico Exigido (40.14) | Documento / Cláusula | Processo / Mecanismo Técnico Real no Sistema |
| :---: | :--- | :--- | :--- |
| 1 | **Contrato de implantação** | `01-MINUTA-CONTRATO...` (Seção 2) | Fluxo padronizado em 10 etapas (`docs/POP_IMPLANTACAO_CLIENTES.md`) |
| 2 | **Licenciamento de software** | `01-MINUTA-CONTRATO...` (Seção 1) | Controle de planos e `enabled_modules` no banco (`saas_subscriptions`) |
| 3 | **Mensalidades e renovação** | `01-MINUTA-CONTRATO...` (Seção 3) | Gestão de assinaturas, vencimentos e faturas no painel Super Admin |
| 4 | **Política de suporte** | `docs/POLITICA_SUPORTE_SLA.md` | Central de chamados (`saas_support_tickets`) com matriz P1–P5 |
| 5 | **Desenvolvimento personalizado** | `01-MINUTA-CONTRATO...` (Seção 4.2) | Escopo separado da mensalidade, sujeito a orçamento e aprovação |
| 6 | **Política de privacidade** | `02-POLITICA-PRIVACIDADE-LGPD.md` | Transparência de coleta, finalidade e canais de atendimento |
| 7 | **Tratamento de dados pessoais** | `02-POLITICA-PRIVACIDADE-LGPD.md` | RLS multiempresa, controle de permissões por cargo e sanitização de logs |
| 8 | **Retenção e exportação de informações** | `01-MINUTA-CONTRATO...` (Seção 5) | Exportação CSV/Excel em Produtos, Relatórios e Financeiro + janela de 30 dias |
| 9 | **Cancelamento de assinatura** | `01-MINUTA-CONTRATO...` (Seção 5.1) | Suspensão/encerramento auditado no Super Admin preservando histórico |
| 10 | **Responsabilidades sobre equipamentos** | `01-MINUTA-CONTRATO...` (Seção 6.1) | Checklist de pré-requisitos locais no POP de implantação |
| 11 | **Responsabilidades sobre serviços externos** | `01-MINUTA-CONTRATO...` (Seção 6.2) | Bloqueio de serviços não homologados e operação de contingência |
| 12 | **Disponibilidade e recuperação do serviço** | `01-MINUTA-CONTRATO...` (Seção 7) | Monitoramento `/api/health`, backups e `docs/RUNBOOK_RECUPERACAO_V1_20.md` |
| 13 | **Propriedade intelectual** | `01-MINUTA-CONTRATO...` (Seção 8.1) & `LICENSE` | Código proprietário protegido e aviso de direitos reservados |
| 14 | **Direitos de uso das bibliotecas de terceiros** | `01-MINUTA-CONTRATO...` (Seção 8.2) & `THIRD_PARTY_NOTICES.md` | Inventário completo de licenças open-source na raiz do repositório |

> **Nota de Governança:** Todos os documentos desta pasta requerem **revisão jurídica e contábil** formal antes de assinatura em escala comercial.
