# Fase 39.15/39.16 — Checklists físicos Windows e periféricos (matriz a preencher)

Data: 14/12/2026. **Nada aqui foi executado ainda** — estes cenários só
existem numa máquina Windows real com periféricos reais. Nenhum modelo de
impressora/leitor/gaveta/balança é anunciado como compatível: compatibilidade
só passa a existir para o modelo exato que preencher esta matriz com
"Aprovado" e evidência. A página `/download` foi corrigida na Unidade 5
para dizer isso explicitamente.

Como preencher: uma cópia desta matriz por terminal/modelo testado.
Registrar versão do app, versão/build do Windows, data, quem testou e
evidência (foto/vídeo/log exportado do diagnóstico sanitizado).
Resultado por item: ✅ Aprovado · ❌ Reprovado (descrever) · ⏳ Não testado.

Pré-condições: instalador gerado com `npm run desktop:dist` no Windows
(ou artifact do job `docs/ci/desktop-windows.yml`), empresa/usuário de
**homologação**, produtos de teste, caixa de teste.

## 39.15 — Instalação, atualização e ciclo de vida (Windows)

| # | Cenário | Passos resumidos | Esperado | Resultado / evidência |
| --- | --- | --- | --- | --- |
| 1 | Instalação limpa | PC/VM sem NexaPDV; rodar `NexaPDV-Setup-<versão>.exe` | Instala sem admin (perMachine=false), cria atalhos, abre, pede provisionamento/login; aviso SmartScreen registrado (sem assinatura) | ⏳ |
| 2 | Primeiro provisionamento | Login homologação, configurar terminal/impressora, sincronizar catálogo | Terminal identificado, catálogo local presente, diagnóstico OK | ⏳ |
| 3 | Offline pós-provisionamento | Desligar rede (Wi-Fi/cabo), reiniciar app, vender offline | App abre do bundle local (não do site), venda entra na fila offline com limites respeitados | ⏳ |
| 4 | Reinício com pendentes | Com venda offline pendente, fechar app e/ou reiniciar o Windows; reabrir com rede | Fila preservada (nada perdido/duplicado), sync conclui, estoque baixa 1× | ⏳ |
| 5 | Atualização preservando config/dados | Instalar versão N, configurar terminal/impressora, gerar pendente; atualizar p/ N+1 pelo updater | Config, catálogo, fila e banco local preservados; backup preventivo em `userData/backups`; versão nova abre | ⏳ |
| 6 | Update com venda pendente | Venda offline pendente + update baixado; instalar update | Instala sem perder a pendente; após reabrir, sync conclui 1× | ⏳ |
| 7 | Update durante venda em andamento | Carrinho com itens / pagamento aberto; tentar "Instalar agora" | **Bloqueado** com mensagem (guarda de operação crítica 39.17); após finalizar/cancelar a venda, libera | ⏳ |
| 8 | Update interrompido | Baixar update e interromper (fechar app / desligar rede / matar processo) no download e na instalação | App anterior continua íntegro ou instalador retoma; dados locais intactos; sem estado meio-atualizado | ⏳ |
| 9 | Reinstalação por cima | Rodar o mesmo instalador sobre instalação existente | Reinstala sem apagar `userData` (config/fila/banco preservados) | ⏳ |
| 10 | Desinstalação | Desinstalar pelo Windows | App removido; `deleteAppDataOnUninstall=false` → dados locais permanecem (registrar se é o desejado p/ LGPD/retirada do terminal); reinstalar recupera o estado | ⏳ |
| 11 | Outro PC como novo terminal | Segundo PC, mesma empresa, terminal novo | Terminal distinto (ID próprio), sem colisão de caixa/fila; vendas dos dois sincronizam | ⏳ |
| 12 | Usuário sem admin | Conta Windows padrão (sem privilégio) instala, usa, atualiza, imprime | Tudo funciona sem elevação; nenhum passo pede admin | ⏳ |
| 13 | Abertura com o Windows | Ativar "abrir ao iniciar", reiniciar | App sobe sozinho e íntegro | ⏳ |
| 14 | Queda de energia simulada | Desligar VM/PC no meio de venda offline e de sync | Ao voltar: fila consistente, sem venda duplicada nem perdida; marcador de crash detectado no log | ⏳ |
| 15 | Multi-monitor / DPI | 2 monitores, escalas 100%/125%/150% | PDV utilizável, sem corte de elementos críticos | ⏳ |

## 39.16 — Periféricos (uma linha por modelo físico testado)

Preencher marca/modelo/firmware/conexão (USB/rede/serial) de cada item.
Sem linha preenchida e aprovada = **compatibilidade não anunciada**.

| # | Periférico / cenário | O que provar | Modelo testado | Resultado / evidência |
| --- | --- | --- | --- | --- |
| 1 | Impressora térmica 80mm | Cupom de venda legível, corte, acentos, QR Pix, impressão silenciosa (sem diálogo), reimpressão | ⏳ | ⏳ |
| 2 | Impressora térmica 58mm | Idem em 58mm, sem corte lateral de valores | ⏳ | ⏳ |
| 3 | Impressora de cozinha/comanda | Roteamento caixa × cozinha, se usado | ⏳ | ⏳ |
| 4 | Impressora desligada/sem papel no meio da venda | Venda **não** é perdida; erro claro; reimprimir depois | ⏳ | ⏳ |
| 5 | Leitor de código de barras (HID teclado) | Leitura rápida sequencial, sufixo Enter/Tab, EAN-13 e código interno, produto inexistente | ⏳ | ⏳ |
| 6 | Gaveta de dinheiro (RJ11 via impressora) | Pulso abre a gaveta no fechamento em dinheiro e no botão manual; não abre em Pix/cartão (se configurado) | ⏳ | ⏳ |
| 7 | Balança (protocolo configurado: toledo_prix/filizola/urano) | Peso estável entra no item por peso, tara, peso zero/instável tratado, desconexão no meio | ⏳ | ⏳ |
| 8 | Troca de periférico com app aberto | Desconectar/reconectar USB durante o turno | Recupera sem reiniciar o app ou erro claro com caminho de recuperação | ⏳ |
| 9 | Dois terminais, uma impressora de rede | Impressões simultâneas sem mistura de cupons | ⏳ | ⏳ |

Observações de código relevantes (não substituem o teste físico):
impressão silenciosa e gaveta RJ11 rodam com janela `sandbox: true`
desde a Unidade 1 — os itens 1/2/6 provam que isso não quebrou nada;
a configuração de periféricos vive em `station-config.json`
(`printerPrefs`/`peripherals`) e deve sobreviver ao item 5 do 39.15.
