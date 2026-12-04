# Fase 34 — NexaPDV Desktop, Periféricos e Distribuição Profissional

## 1. Arquitetura Desktop & Segurança (Electron)
- **Execução 100% Offline:** Em produção (`app.isPackaged`), o `electron/main.cjs` inicializa exclusivamente o servidor local empacotado (`.output/server/index.mjs`) ou o bundle estático (`dist/index.html`), sem depender do servidor de desenvolvimento Vite.
- **Isolamento e Blindagem IPC:**
  - `contextIsolation: true` e `nodeIntegration: false` ativos em todas as janelas.
  - `webSecurity: true` e `allowRunningInsecureContent: false`.
  - Preload (`electron/preload.cjs`) restrito a uma lista branca explícita de canais (`ALLOWED_CHANNELS`) e validação de origem (`validateIpcSender`) em todos os handlers.
  - Trava de instância única (`app.requestSingleInstanceLock()`) para evitar concorrência no banco SQLite/JSON local e nas portas de periféricos.
  - Navegação externa (`will-navigate` / `setWindowOpenHandler`) bloqueada para domínios não autorizados, delegando apenas URLs `https://` seguras ao navegador padrão do sistema.
  - Sanitização automática de logs (`desktop.log`) removendo CPF, CNPJ, e-mail e tokens Bearer.

## 2. Compatibilidade de Periféricos Comerciais (Matriz Homologada)

| Categoria | Protocolo / Interface | Status de Suporte | Observações Técnicas |
| :--- | :--- | :--- | :--- |
| **Impressoras Térmicas 80mm** | Spooler Windows (USB, Rede TCP/IP, Bluetooth pareado) | **Suportado (Nativo)** | Impressão silenciosa sem diálogo (`printSilent`), largura `80mm` automática para Cupom Não Fiscal e DANFE NFC-e. |
| **Impressoras Térmicas 58mm** | Spooler Windows (USB, Bluetooth pareado) | **Suportado (Nativo)** | Layout compacto `58mm` (`216px` / `48mm` úteis) aplicado automaticamente em Cupom Não Fiscal e NFC-e. |
| **Leitores de Código de Barras** | USB HID / Sem Fio 2.4GHz (Emulação de Teclado + sufixo `Enter`) | **Suportado (Nativo)** | Compatível com EAN-13, EAN-8, Code 128 e etiquetas pesáveis padrão `2CCCCPPPPPPD`. |
| **Gaveta de Dinheiro** | Conector RJ11 ligado à impressora térmica (pulso ESC/POS via driver Windows) | **Suportado (Via Driver)** | Acionada pelo pulso configurado no driver da impressora térmica no Windows (`openCashDrawer`). Não há suporte a gavetas seriais diretas não testadas. |
| **Balanças de Checkout** | Etiqueta EAN-13 pesável (`2 + código + peso/preço`) ou Web Serial API (`9600 bps`, protocolos Toledo Prix / Filizola / Urano) | **Suportado (Etiqueta + Serial Padrão)** | Etiquetas pesáveis funcionam com qualquer leitor HID. Leitura serial direta requer cabo RS-232/USB configurado em modo contínuo (`9600, 8, N, 1`). |
| **Telas Touchscreen & Teclados** | Windows 10/11 HID Multi-touch / Teclado ABNT2 e programável | **Suportado (Nativo)** | Interface responsiva mínima `1024x680` com atalhos de teclado no PDV (`F2`, `F4`, `F8`, `F12`). |

> **Nota de Transparência:** Modelos proprietários que exijam DLLs fechadas de fabricantes específicos não listados acima não são declarados como universalmente compatíveis sem homologação prévia.

## 3. Procedimento de Instalação, Atualização e Distribuição (Hostinger)

### Estrutura no Servidor (`public_html/`)
```text
public_html/
├── downloads/
│   ├── stable/
│   │   ├── NexaPDV-Setup-1.20.0.exe
│   │   ├── latest.yml
│   │   └── SHA256SUMS.txt
│   └── beta/
│       ├── NexaPDV-Setup-1.21.0-beta.1.exe
│       └── latest.yml
└── docs/
    └── changelog.html
```

### Regras de Publicação e Atualização Segura
1. **Sem publicação automática:** O build gera os arquivos localmente em `release-hostinger/`. O upload para `public_html/downloads/stable/` (ou `beta/`) é sempre manual após aprovação.
2. **Preservação de Dados Locais:** O instalador NSIS possui `deleteAppDataOnUninstall: false` e `perMachine: false` (não exige administrador). Reinstalações e atualizações preservam intactos o banco local e a fila de vendas pendentes em `%APPDATA%\NexaPDV`.
3. **Backup Preventivo & Anti-Downgrade:** Antes de aplicar qualquer atualização (`installUpdateNow`), o processo principal copia os arquivos `.db`, `.sqlite` e `.json` para `%APPDATA%\NexaPDV\backups\`, bloqueia downgrade incompatível (`allowDowngrade: false`) e impede reinício enquanto houver venda crítica ativa.

## 4. Procedimento de Recuperação de Falhas
1. **Encerramento Inesperado (Queda de Energia / Crash):** Na próxima abertura, o `active-session.lock` detecta o fechamento abrupto, notifica o operador e mantém a fila offline (`offline-ledger` / SQLite) pronta para sincronização automática assim que houver internet.
2. **Restauração de Backup Local:** Caso ocorra corrupção em disco, copie o arquivo mais recente de `%APPDATA%\NexaPDV\backups\` para `%APPDATA%\NexaPDV\` com o aplicativo fechado e reabra o `NexaPDV.exe`.
3. **Falha de Impressão:** Uma venda confirmada nunca é cancelada ou duplicada se a impressora estiver sem papel ou desligada; o operador pode reimprimir a **Segunda Via** pelo histórico de vendas ou pelo módulo Fiscal.

## 5. Relatório de Homologação Windows (Status Atual)

### Validado em Código e Build
- [x] Gerador de instalador NSIS configurado (`electron-builder.yml` -> `release-hostinger/NexaPDV-Setup-1.20.0.exe` + `latest.yml`).
- [x] Inicialização offline sem Vite em produção (`startLocalServerIfNeeded` + `dist/index.html`).
- [x] Blindagem de segurança Electron (`contextIsolation`, `nodeIntegration: false`, trava de instância única, whitelist IPC, sanitização de logs).
- [x] Impressão térmica adaptativa `58mm` / `80mm` para Cupom Não Fiscal e DANFE NFC-e sem duplicar vendas.
- [x] Assistente de terminal, seletor de canal `stable`/`beta`, backup pré-atualização e exportação de diagnóstico sanitizado.

### Testes Pendentes de Execução Física em Estação Windows (Hardware Real)
Como este ambiente de desenvolvimento não possui periféricos físicos acoplados, os cenários abaixo permanecem marcados como **Pendentes de Homologação em Campo** até execução em terminal Windows com hardware real:
- [ ] Instalação limpa, atualização sobre versão anterior, reinstalação e desinstalação em Windows 10/11 físico.
- [ ] Teste físico de falta de papel e desconexão de cabo USB durante impressão térmica 58mm e 80mm.
- [ ] Acionamento físico de gaveta RJ11 e leitura contínua via balança serial RS-232/USB.
- [ ] Teste de reinicialização forçada (queda de energia) com fila offline pendente e recuperação de atualização interrompida.
