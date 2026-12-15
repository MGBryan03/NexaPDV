# NEXAPDV

### Plataforma de gestão comercial, ponto de venda e gestão empresarial

![Version](https://img.shields.io/badge/version-1.20.0-blue)
![React](https://img.shields.io/badge/React-19-61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Database-4169E1)
![Electron](https://img.shields.io/badge/Electron-Desktop-47848F)
![License](https://img.shields.io/badge/license-Proprietary-red)

---

## Sobre o projeto

O NexaPDV é uma plataforma modular de gestão comercial desenvolvida para atender pequenos e médios estabelecimentos, centralizando operações de vendas, estoque, caixa, gestão financeira e administração empresarial.

O projeto evolui continuamente para uma solução ERP integrada, com suporte a múltiplos estabelecimentos, integrações comerciais e canais de venda físicos e digitais.

A plataforma é desenvolvida e mantida por **Miguel Bryan Silva de Oliveira**.

**Website:** https://nexapdv.tech

---

## Release comercial (Fase 40)

Candidata comercial com catálogo oficial de módulos, feature flags
stable/pilot e planos preliminares em `docs/FASE40-UNIDADE1-CATALOGO-FLAGS-PLANOS.md`,
`docs/FASE40-UNIDADE2-MIGRACAO-DEMO-IMPORTACAO.md` e
`docs/FASE40-UNIDADE3-PILOTO-PUBLICACAO-PRONTIDAO.md`. Fiscal e pagamento
automático não são anunciados até homologação.

## Objetivos

- Simplificar as operações comerciais.
- Centralizar informações administrativas e financeiras.
- Melhorar o controle de vendas e estoque.
- Proporcionar segurança e rastreabilidade das operações.
- Integrar estabelecimentos físicos e lojas virtuais.
- Oferecer uma arquitetura modular e escalável.
- Permitir a evolução contínua da plataforma.

---

## Módulos da plataforma

### Ponto de venda

- Registro de vendas.
- Leitura de códigos de barras.
- Gerenciamento de carrinho.
- Pagamentos múltiplos.
- Descontos e acréscimos.
- Vendas suspensas.
- Cancelamentos e devoluções.
- Impressão de comprovantes.

### Gestão de estoque

- Cadastro de produtos.
- Categorias e variações.
- Controle de entradas e saídas.
- Movimentações de estoque.
- Inventário.
- Controle de custos.
- Alertas de reposição.

### Controle de caixa

- Abertura e fechamento de caixa.
- Sangrias e suprimentos.
- Controle por operador.
- Histórico de movimentações.
- Conferência de valores.

### Gestão empresarial

- Dashboard administrativo.
- Relatórios gerenciais.
- Cadastro de clientes.
- CRM e fidelização.
- Cadastro de fornecedores.
- Gestão de compras.
- Contas a pagar e receber.
- Fluxo de caixa.
- DRE gerencial.

### Integrações comerciais

- API REST versionada.
- Autenticação por chaves de integração.
- Controle de escopos.
- Sincronização de produtos.
- Integração de estoque.
- Recebimento de pedidos externos.
- Estrutura para integração com e-commerces White Label.
- Webhooks e monitoramento de integrações.

### Aplicativo desktop

- Aplicativo Windows desenvolvido com Electron.
- Integração com impressoras.
- Suporte a periféricos comerciais.
- Armazenamento local.
- Estrutura de sincronização offline.
- Distribuição de atualizações.

### Administração da plataforma

- Gerenciamento de empresas.
- Controle de usuários.
- Cargos e permissões.
- Planos e assinaturas.
- Gerenciamento de licenças.
- Painel administrativo.
- Central de suporte.

### Recursos em desenvolvimento e homologação

- Motor offline completo.
- Sincronização omnichannel.
- Confirmação automática de pagamentos.
- Integração fiscal com provedores autorizados.
- Automação de assinaturas.
- Monitoramento avançado.

A disponibilidade comercial de cada recurso depende de sua homologação, configuração e plano contratado.

---

## Tecnologias utilizadas

| Tecnologia | Finalidade |
|---|---|
| React | Interface |
| TypeScript | Tipagem e desenvolvimento |
| TanStack Start | Framework da aplicação |
| TanStack Router | Gerenciamento de rotas |
| TanStack Query | Consultas e gerenciamento de estado remoto |
| Vite | Desenvolvimento e compilação |
| Nitro | Runtime e build do servidor |
| Tailwind CSS | Estilização |
| Shadcn/UI | Componentes de interface |
| Radix UI | Componentes acessíveis |
| Supabase | Autenticação, banco e serviços |
| PostgreSQL | Persistência de dados |
| Drizzle | Estrutura de migrações |
| Electron | Aplicativo desktop |
| SQLite | Armazenamento local |
| Zod | Validação de dados |
| Vitest | Testes automatizados |

---

## Arquitetura

A plataforma adota uma arquitetura modular, separando interface, regras de negócio, acesso a dados e serviços de integração.

```text
NexaPDV/
├── src/
│   ├── components/
│   ├── features/
│   ├── hooks/
│   ├── integrations/
│   ├── lib/
│   ├── repositories/
│   ├── routes/
│   ├── services/
│   ├── types/
│   └── test/
├── supabase/
│   └── functions/
├── drizzle/
│   └── migrations/
├── electron/
├── public/
├── package.json
├── vite.config.ts
└── README.md
```

A estrutura é continuamente aprimorada conforme a evolução dos módulos.

---

## Requisitos

- Node.js 22.12 ou superior, em versão compatível com as dependências.
- npm.
- Git.
- Projeto Supabase configurado.
- Banco PostgreSQL compatível.
- Windows para homologação do aplicativo desktop.

---

## Instalação

Clone o repositório autorizado:

```bash
git clone <URL_DO_REPOSITORIO>
cd NexaPDV
```

Instale as dependências:

```bash
npm ci
```

Configure as variáveis de ambiente:

```env
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
```

Variáveis administrativas e credenciais do banco devem ser configuradas exclusivamente nos ambientes autorizados do servidor.

Nunca incluir credenciais privadas em arquivos públicos, no frontend ou no repositório Git.

---

## Desenvolvimento local

```bash
npm run dev
```

Endereço padrão de desenvolvimento:

```text
http://localhost:8181
```

---

## Comandos disponíveis

| Comando | Descrição |
|---|---|
| npm run dev | Executar ambiente de desenvolvimento |
| npm run build | Compilar a aplicação |
| npm run build:dev | Compilar em modo de desenvolvimento |
| npm run preview | Visualizar o build |
| npm run lint | Verificar qualidade do código |
| npm run format | Formatar o código |
| npm run test | Executar testes automatizados |
| npm run test:watch | Executar testes em modo contínuo |
| npm run app | Executar aplicativo Electron |
| npm run desktop:dev | Executar ambiente desktop |
| npm run desktop:dist | Gerar instalador Windows |
| npm run desktop:publish | Distribuir versão desktop autorizada |

Comandos de publicação devem ser executados somente após homologação e aprovação da versão.

---

## Banco de dados

O NexaPDV utiliza PostgreSQL através da infraestrutura Supabase.

As alterações de esquema devem ser versionadas e testadas antes de serem aplicadas em produção.

A arquitetura contempla:

- Autenticação.
- Isolamento multiempresa.
- Políticas Row Level Security.
- Funções transacionais.
- Controle de permissões.
- Auditoria de operações.
- Integridade dos registros comerciais.

---

## Integrações

A API do NexaPDV permite comunicação com aplicações externas autorizadas, incluindo plataformas de e-commerce e sistemas comerciais.

As integrações devem utilizar autenticação, controle de escopos, validação de dados e mecanismos de prevenção de duplicidades.

O acesso direto e irrestrito ao banco de dados não é permitido para integrações externas.

---

## Segurança

O desenvolvimento da plataforma segue princípios de segurança e integridade operacional:

- Menor privilégio.
- Validação de operações sensíveis no backend.
- Isolamento dos dados.
- Proteção de credenciais.
- Rastreabilidade.
- Versionamento de alterações.
- Backups e recuperação.
- Homologação de funcionalidades críticas.

Recursos fiscais, financeiros e de integração dependem de configuração e validação específica antes de sua utilização em produção.

---

## Ambientes

| Ambiente | Finalidade |
|---|---|
| Desenvolvimento | Implementação de alterações |
| Homologação | Testes e validações |
| Produção | Operações comerciais autorizadas |

Os ambientes devem possuir configurações independentes e credenciais devidamente protegidas.

---

## Documentação técnica

- [Arquitetura de Infraestrutura e Ambientes](docs/INFRASTRUCTURE.md)
- [Governança de Banco de Dados e Migrações](docs/DATABASE.md)
- [Política de Backup e Restauração](docs/BACKUP-RESTORE.md)
- [Checklist de Deploy, Smoke Tests e Rollback](docs/DEPLOYMENT.md)
- [Histórico de Atualizações](CHANGELOG.md)
- [Política de Segurança](SECURITY.md)

---

## Versionamento

O projeto adota versionamento semântico como referência para organização das versões:

```text
MAJOR.MINOR.PATCH
```

- MAJOR: alterações relevantes de arquitetura ou compatibilidade.
- MINOR: novas funcionalidades compatíveis.
- PATCH: correções e melhorias incrementais.

As versões deverão ser acompanhadas de documentação e histórico de alterações.

---

## Documentação de instalação e homologação (Fase 39)

- Instalação reproduzível só com o repositório: `docs/INSTALACAO-REPRODUZIVEL.md`
- Checklists físicos Windows/periféricos: `docs/FASE39-CHECKLISTS-FISICOS-WINDOWS-PERIFERICOS.md`
- Atualizações, CI e monitoramento: `docs/FASE39-UNIDADE5-ATUALIZACOES-CI-MONITORAMENTO.md`
- Relatório de evidências da Fase 39: `docs/FASE39-RELATORIO-EVIDENCIAS.md`

---

## Licenciamento

O NexaPDV é um software proprietário destinado à utilização comercial mediante autorização e contratação.

O código próprio, a identidade visual e os componentes proprietários da plataforma são protegidos pelos direitos aplicáveis.

A reprodução, redistribuição, comercialização não autorizada ou disponibilização indevida do código proprietário depende de autorização expressa do titular.

Bibliotecas e componentes de terceiros permanecem sujeitos às suas respectivas licenças.

---

## Desenvolvedor

**Miguel Bryan Silva de Oliveira**

Desenvolvimento de software, arquitetura de sistemas e soluções de gestão empresarial.

- GitHub: https://github.com/MGBryan03
- LinkedIn: https://www.linkedin.com/in/miguel-oliveira-2ba6a7172/
- Website: https://nexapdv.tech

---

**© 2026 NexaPDV — Miguel Bryan Silva de Oliveira.**

Todos os direitos reservados sobre o código proprietário.