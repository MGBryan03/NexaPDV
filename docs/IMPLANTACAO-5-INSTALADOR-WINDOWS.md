# Implantação controlada v1.20.0 — Item 5: Instalador Windows

> Preparação documental de 16/12/2026. **Nenhuma homologação física
> foi feita** e nenhum binário foi executado nesta preparação.
> O instalador só é distribuído depois do checklist físico abaixo,
> preenchido numa máquina Windows real com periféricos reais
> (matriz detalhada: `docs/FASE39-CHECKLISTS-FISICOS-WINDOWS-PERIFERICOS.md`,
> itens 39.15/39.16 — todos ainda ⏳).

## 1. Workflow/pacote prontos (conferido em 16/12/2026)

- `docs/ci/desktop-windows.yml` e `.github/workflows/desktop-windows.yml`
  estão **idênticos** (conferido por diff nesta preparação): o
  workflow já está copiado para `.github/workflows/`, não falta
  copiar nada.
- Gatilhos: manual (`workflow_dispatch`) ou tag `v*`. Nunca bloqueia
  PR e **nunca publica sozinho**: o `.exe` sai como artifact
  `nexapdv-windows-installer` (retenção 30 dias) para homologação e
  distribuição manual.
- Runner `windows-latest`, Node 22, `npm ci`, typecheck + testes
  antes de empacotar, depois `npm run desktop:dist`
  (= `check-env --publication --probe` + `vite build` +
  `electron-builder --win nsis --x64`, saída em `release-hostinger/`).
- Variáveis de produção do job (GitHub **Variables**, só nomes):
  `PROD_VITE_SUPABASE_URL`, `PROD_VITE_SUPABASE_ANON_KEY`,
  `PROD_VITE_SUPABASE_PROJECT_REF` (oficial). Sem elas, o
  `check-env --probe` reprova o build — comportamento desejado.
- Config do pacote: `electron-builder.yml` (fonte única) —
  `appId: tech.nexapdv.desktop`, NSIS x64, `perMachine: false`
  (instala sem admin), atalhos desktop/menu, pt_BR,
  `deleteAppDataOnUninstall: false`, artefato
  `NexaPDV-Setup-<versão>.exe`. Sem bloco `publish`.
- **Auto-update desabilitado**: `AUTO_UPDATE_ENABLED=false` em
  `electron/main.cjs`; "verificar atualizações" responde que a
  atualização automática está desativada até a homologação da
  assinatura e não chama o feed. Distribuição é manual.
- **Assinatura pendente**: `forceCodeSigning: false`,
  `verifyUpdateCodeSignature: false`; sem certificado o instalador
  sai sem assinatura e o SmartScreen pode avisar. Para assinar:
  secrets `CSC_LINK`/`CSC_KEY_PASSWORD` no GitHub (nomes apenas) e
  revisão dessas flags. Reativar auto-update exige certificado +
  `verifyUpdateCodeSignature: true` + feed homologado.

### Gerar o instalador candidato

1. Confirmar as 3 Variables `PROD_*` no GitHub (valores pelo painel).
2. Actions → "NexaPDV Desktop Windows (manual)" → Run workflow no
   commit aprovado (ou tag `v1.20.0`).
3. Baixar o artifact, registrar SHA-256 do
   `NexaPDV-Setup-1.20.0.exe`, commit e data. Esse hash acompanha
   qualquer distribuição manual.

> Nota histórica: o job desktop da tag v1.20.0 já falhou no runner
> uma vez e o instalador não foi gerado. Se falhar de novo, tratar o
> log do job — não gerar instalador fora do workflow para "atalhar".

## 2. Checklist físico (Windows real — pendente do responsável)

Pré-condições: Windows limpo (PC ou VM sem NexaPDV), conta padrão
sem admin, empresa/usuário de **homologação**, produtos e caixa de
teste, periféricos reais conectados. Uma cópia da matriz 39.15/39.16
por terminal/modelo, com versão do app, build do Windows, data, quem
testou e evidência (foto/vídeo/log sanitizado).

### Instalação e ciclo de vida

- [ ] Instalação limpa: instala sem admin, cria atalhos, abre e pede
      provisionamento/login; registrar o aviso do SmartScreen
      (esperado sem assinatura).
- [ ] Primeiro provisionamento: login de homologação, terminal
      identificado, catálogo sincronizado, diagnóstico OK.
- [ ] Reinstalação por cima preserva `userData` (config, fila, banco
      local); desinstalação remove o app e mantém dados locais
      (`deleteAppDataOnUninstall: false` — registrar se é o desejado).
- [ ] Usuário Windows sem admin instala, usa, imprime e atualiza
      manualmente sem elevação.
- [ ] Abertura com o Windows (se ativada) sobe íntegra; multi-monitor
      e DPI 100%/125%/150% sem corte de elementos críticos.

### Periféricos (modelo exato registrado por item)

- [ ] Impressora térmica **80mm**: cupom legível, corte, acentos,
      QR Pix, impressão silenciosa, reimpressão.
- [ ] Impressora térmica **58mm**: idem, sem corte lateral de valores.
- [ ] Impressora desligada/sem papel no meio da venda: venda não se
      perde, erro claro, reimprime depois.
- [ ] Leitor de código de barras (HID): leitura sequencial rápida,
      sufixo Enter/Tab, EAN-13 e código interno, produto inexistente.
- [ ] Gaveta de dinheiro (RJ11 via impressora): abre no fechamento
      em dinheiro e no botão manual; não abre em Pix/cartão se assim
      configurado.
- [ ] Balança (protocolo configurado): peso estável entra no item,
      tara, peso zero/instável tratado, desconexão no meio.
- [ ] Troca de periférico com app aberto (desconectar/reconectar USB)
      recupera sem reiniciar ou com erro claro e caminho de volta.

Compatibilidade só existe para o modelo exato aprovado com
evidência; nenhum modelo é anunciado como compatível antes disso
(a página `/download` já diz isso).

### Offline / reconexão

- [ ] Offline pós-provisionamento: sem rede, app abre do bundle
      local, venda entra na fila offline com limites respeitados.
      (Offline comercial continua bloqueado para venda; isto é
      homologação de piloto autorizado, não liberação comercial.)
- [ ] Reinício do app/Windows com venda pendente: fila preservada,
      nada perdido/duplicado; ao voltar a rede, sync conclui e o
      estoque baixa uma única vez.
- [ ] Queda de energia simulada no meio de venda offline e de sync:
      fila consistente ao voltar, sem duplicar nem perder venda.

### Atualização

- [ ] Confirmar na prática que o auto-update está desabilitado
      (mensagem no app, nenhuma chamada ao feed).
- [ ] Atualização manual N → N+1 pelo instalador preserva config,
      catálogo, fila e banco local, inclusive com venda pendente.
- [ ] Assinatura: enquanto pendente, registrar o comportamento do
      SmartScreen em cada instalação; não instruir cliente a ignorar
      avisos sem o hash SHA-256 conferido.

## 3. Critério de liberação

Distribuir o instalador (mesmo manualmente) só com: matriz 39.15/39.16
preenchida e aprovada nos itens aplicáveis ao terminal do cliente,
hash SHA-256 registrado e decisão explícita do responsável sobre
distribuir sem assinatura ou aguardar o certificado.

## Pendente do responsável (Miguel)

Configurar as Variables `PROD_*` (e, quando houver, secrets
`CSC_LINK`/`CSC_KEY_PASSWORD`); disparar o workflow; executar todo o
checklist físico no Windows com os periféricos; decidir sobre
certificado de assinatura e distribuição manual.
