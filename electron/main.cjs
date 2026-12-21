const { app, BrowserWindow, ipcMain, shell, net } = require("electron");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { pathToFileURL } = require("url");
const { autoUpdater } = require("electron-updater");

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
  process.exit(0);
}

const isDev = !app.isPackaged;
const LOCAL_SCHEMA_VERSION = 2;
// Fase 39.17: a base de updates só pode ser HTTPS (ou HTTP em loopback,
// para homologação local). Qualquer outro valor é ignorado e cai no
// domínio oficial — um env adulterado não pode apontar o updater para
// um servidor arbitrário em texto claro.
function resolveUpdateBaseUrl(raw) {
  const fallback = "https://nexapdv.tech";
  if (!raw) return fallback;
  try {
    const u = new URL(raw);
    const loopback = u.hostname === "127.0.0.1" || u.hostname === "localhost";
    if (u.protocol === "https:" || (u.protocol === "http:" && loopback)) {
      return raw.replace(/\/+$/, "");
    }
  } catch {}
  return fallback;
}
const HOSTINGER_DOWNLOADS_BASE = resolveUpdateBaseUrl(process.env.NEXAPDV_UPDATE_BASE_URL);
// Pré-piloto §4.6 (item 10) — ALTERNATIVA ESCOLHIDA: distribuição MANUAL
// controlada. Não há certificado de assinatura de código homologado,
// então a atualização automática fica DESATIVADA: nada é verificado,
// baixado ou instalado sozinho (verifyUpdateCodeSignature: false no
// electron-builder.yml só é aceitável nesta condição). Versões novas são
// entregues pelo instalador oficial, com conferência do operador.
// Reativar exige: certificado + verifyUpdateCodeSignature: true +
// cadeia de distribuição homologada (docs/DESKTOP.md).
const AUTO_UPDATE_ENABLED = false;
const HOSTINGER_CHANGELOG_URL = "https://nexapdv.tech";

const userDataDir = app.getPath("userData");
const logsDir = path.join(userDataDir, "logs");
const backupsDir = path.join(userDataDir, "backups");
const logFile = path.join(logsDir, "desktop.log");
const configFile = path.join(userDataDir, "station-config.json");
const crashMarkerFile = path.join(userDataDir, "active-session.lock");

fs.mkdirSync(logsDir, { recursive: true });
fs.mkdirSync(backupsDir, { recursive: true });

let offlineDb = null;
try {
  offlineDb = require("./offline-db.cjs");
} catch {}
// NOTA (Fase 39): electron/desktop-runtime.cjs é legado não utilizado —
// nenhum export dele era chamado e os canais IPC kebab-case dele nunca
// foram registrados. O require foi removido; o arquivo fica como
// candidato a exclusão após homologação no Windows.

let isCriticalOperationActive = false;
// Fase 39.17: versão já baixada e verificada pelo electron-updater
// (sha512 do latest.yml). installUpdateNow só instala se houver uma.
let downloadedUpdateVersion = null;

function sanitizeLogText(raw) {
  return String(raw || "")
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, "[CPF_REDACTED]")
    .replace(/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g, "[CNPJ_REDACTED]")
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "[EMAIL_REDACTED]")
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, "Bearer [TOKEN_REDACTED]");
}

function writeLog(level, msg) {
  const line = `[${new Date().toISOString()}] [${level}] ${sanitizeLogText(msg)}\n`;
  try {
    fs.appendFileSync(logFile, line, "utf8");
  } catch {}
}

function readConfig() {
  const defaults = {
    terminalId: `CX-${os.hostname().toUpperCase()}`,
    terminalLabel: "Caixa Principal",
    companyId: "",
    releaseChannel: "stable",
    schemaVersion: LOCAL_SCHEMA_VERSION,
    setupCompleted: false,
    printerPrefs: {
      receiptPrinter: "",
      kitchenPrinter: "",
      silentPrint: true,
      paperWidth: "80mm",
      autoOpenDrawer: false,
      marginMm: 2,
      fontScale: 100,
    },
    peripherals: {
      barcodeScannerMode: "hid_keyboard",
      barcodeSuffix: "Enter",
      scaleProtocol: "none",
      scalePort: "",
      cashDrawerMode: "printer_rj11",
    },
  };
  try {
    if (fs.existsSync(configFile)) {
      const parsed = JSON.parse(fs.readFileSync(configFile, "utf8"));
      return {
        ...defaults,
        ...parsed,
        printerPrefs: { ...defaults.printerPrefs, ...(parsed.printerPrefs || {}) },
        peripherals: { ...defaults.peripherals, ...(parsed.peripherals || {}) },
      };
    }
  } catch {}
  return defaults;
}

function saveConfig(next) {
  fs.writeFileSync(configFile, JSON.stringify(next, null, 2), "utf8");
}

function backupLocalDataBeforeUpdate() {
  try {
    const stamp = `${app.getVersion()}-${Date.now()}`;
    // Inclui o subdiretório do banco offline (nexapdv-offline/*.sqlite),
    // que a versão anterior NÃO copiava (só o nível raiz do userData).
    const collect = (dir, prefix) =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const rel = prefix ? `${prefix}_${entry.name}` : entry.name;
        if (entry.isDirectory()) {
          return entry.name === "backups" || entry.name === "logs"
            ? []
            : collect(path.join(dir, entry.name), rel);
        }
        return /\.(db|sqlite|json)$/.test(entry.name)
          ? [{ src: path.join(dir, entry.name), dest: `${stamp}_${rel}` }]
          : [];
      });
    const filesToBackup = collect(userDataDir, "");
    for (const { src, dest } of filesToBackup) {
      fs.copyFileSync(src, path.join(backupsDir, dest));
    }
    writeLog(
      "INFO",
      `Backup preventivo de dados locais concluído (${filesToBackup.length} arquivos).`,
    );
    return true;
  } catch (err) {
    writeLog("ERROR", `Falha ao criar backup preventivo: ${err.message}`);
    return false;
  }
}

function validateIpcSender(event) {
  const url = event?.senderFrame?.url || event?.sender?.getURL?.() || "";
  if (!url) return false;
  return (
    url.startsWith("http://127.0.0.1") ||
    url.startsWith("http://localhost") ||
    url.startsWith("file://")
  );
}
let mainWindow = null;
let activeAppBaseUrl = null;

async function startLocalServerIfNeeded() {
  // Em desenvolvimento o renderer é o Vite (porta 8181, ver vite.config.mts
  // e script desktop:dev). Nunca servir um .output antigo por cima dele.
  if (isDev) return null;
  const http = require("http");
  const serverEntry = path.join(__dirname, "..", ".output", "server", "index.mjs");
  const publicDir = path.join(__dirname, "..", ".output", "public");
  const distIndex = path.join(__dirname, "..", "dist", "index.html");

  if (fs.existsSync(serverEntry)) {
    const mimeTypes = {
      ".html": "text/html; charset=utf-8",
      ".js": "application/javascript; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".json": "application/json",
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".svg": "image/svg+xml",
      ".ico": "image/x-icon",
      ".woff": "font/woff",
      ".woff2": "font/woff2",
      ".ttf": "font/ttf",
    };

    try {
      const mod = await import(pathToFileURL(serverEntry).href);
      const nitroApp = mod.default || mod;

      return await new Promise((resolve) => {
        const server = http.createServer(async (req, res) => {
          try {
            const rawUrl = req.url || "/";
            const cleanPath = rawUrl.split("?")[0];

            if (cleanPath !== "/") {
              const staticFile = path.join(publicDir, cleanPath);
              if (fs.existsSync(staticFile) && fs.statSync(staticFile).isFile()) {
                const ext = path.extname(staticFile).toLowerCase();
                res.writeHead(200, {
                  "Content-Type": mimeTypes[ext] || "application/octet-stream",
                });
                fs.createReadStream(staticFile).pipe(res);
                return;
              }
            }

            const fullUrl = `http://127.0.0.1${rawUrl}`;
            const webReq = new Request(fullUrl, {
              method: req.method,
              headers: req.headers,
            });

            const webRes = await nitroApp.fetch(webReq);
            res.statusCode = webRes.status;
            webRes.headers.forEach((value, key) => {
              if (key.toLowerCase() !== "content-encoding") {
                res.setHeader(key, value);
              }
            });

            const buf = Buffer.from(await webRes.arrayBuffer());
            res.end(buf);
          } catch (err) {
            writeLog("ERROR", `Erro na requisição local ${req.url}: ${err.message}`);
            res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
            res.end("Erro interno no runtime local NexaPDV.");
          }
        });

        server.listen(0, "127.0.0.1", () => {
          const addr = server.address();
          const port = typeof addr === "object" && addr ? addr.port : 43175;
          const localUrl = `http://127.0.0.1:${port}`;
          writeLog("INFO", `NexaPDV Offline Runtime ativo em ${localUrl}`);
          resolve(localUrl);
        });
      });
    } catch (err) {
      writeLog("ERROR", `Falha ao iniciar servidor local empacotado: ${err.message}`);
    }
  }

  if (fs.existsSync(distIndex)) {
    const fileUrl = pathToFileURL(distIndex).href;
    writeLog("INFO", `NexaPDV carregado via bundle estático local: ${fileUrl}`);
    return fileUrl;
  }

  return null;
}

// O app empacotado roda 100% do bundle local (.output/dist). Não há
// fallback para o site hospedado: sem bundle local, mostramos a tela
// local de erro (data:) em vez de carregar https://nexapdv.tech.
// O domínio hospedado continua usado só para updates/changelog.

async function createWindow() {
  const hadUncleanExit = fs.existsSync(crashMarkerFile);
  if (hadUncleanExit) {
    writeLog("WARN", "Detecção de encerramento anterior inesperado. Dados locais preservados.");
  }
  try {
    fs.writeFileSync(
      crashMarkerFile,
      JSON.stringify({ startedAt: new Date().toISOString(), pid: process.pid }),
    );
  } catch {}

  mainWindow = new BrowserWindow({
    width: 1366,
    height: 820,
    minWidth: 1024,
    minHeight: 680,
    title: `NexaPDV v${app.getVersion()}`,
    autoHideMenuBar: true,
    icon: path.join(__dirname, "..", "public", "favicon.ico"),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      sandbox: true,
    },
  });

  const localAppUrl = await startLocalServerIfNeeded();
  activeAppBaseUrl = localAppUrl || (isDev ? "http://localhost:8181" : null);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) {
      shell.openExternal(url);
    }
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, targetUrl) => {
    const allowed =
      targetUrl.startsWith("http://127.0.0.1") ||
      targetUrl.startsWith("http://localhost") ||
      targetUrl.startsWith("file://") ||
      targetUrl.includes("supabase.co") ||
      targetUrl.startsWith("data:");
    if (!allowed) {
      event.preventDefault();
      if (targetUrl.startsWith("https://")) {
        shell.openExternal(targetUrl);
      }
    }
  });

  mainWindow.webContents.on("render-process-gone", () => {
    writeLog("WARN", "Render process reiniciado automaticamente após falha.");
    if (activeAppBaseUrl) setTimeout(() => mainWindow?.loadURL(activeAppBaseUrl), 1000);
  });

  mainWindow.webContents.on("did-fail-load", (_event, errorCode, errorDescription) => {
    if (errorCode === -3) return;
    writeLog("ERROR", `Falha ao carregar ${activeAppBaseUrl}: ${errorDescription}`);
    const offlineFallbackHtml = `
      <!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>NexaPDV — Inicialização Local</title></head>
      <body style="background:#071329;color:#fff;font-family:system-ui,-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;">
        <div style="text-align:center;max-width:440px;padding:32px;background:#0d1e3d;border-radius:16px;border:1px solid #1e293b;">
          <h2 style="margin-top:0;color:#10b981;">NexaPDV Desktop (Modo Offline)</h2>
          <p style="color:#cbd5e1;font-size:14px;">O runtime local não pôde ser iniciado automaticamente. Execute o build local do pacote desktop ou verifique a conexão de rede.</p>
          ${
            activeAppBaseUrl
              ? `<button onclick="location.href='${activeAppBaseUrl}'" style="margin-top:16px;background:#10b981;color:#042f2e;border:none;padding:12px 24px;border-radius:10px;font-weight:bold;cursor:pointer;">Tentar Novamente</button>`
              : `<p style="color:#fca5a5;font-size:13px;">Bundle local ausente no pacote. Reinstale o NexaPDV Desktop.</p>`
          }
        </div>
      </body></html>
    `;
    mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(offlineFallbackHtml)}`);
  });

  if (activeAppBaseUrl) {
    await mainWindow.loadURL(activeAppBaseUrl);
  } else {
    writeLog(
      "ERROR",
      "Bundle local (.output/dist) ausente no pacote; exibindo tela local de erro.",
    );
    mainWindow.webContents.emit("did-fail-load", {}, -6, "Bundle local ausente", "", true);
  }

  if (hadUncleanExit) {
    mainWindow.webContents.send("desktop:updateStatus", {
      status: "recovered_crash",
      message:
        "O sistema detectou um encerramento anterior inesperado e recuperou a estação com segurança.",
    });
  }
}

app.on("second-instance", () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});
ipcMain.handle("desktop:getStationInfo", (event) => {
  if (!validateIpcSender(event)) throw new Error("Origem IPC não autorizada.");
  const cfg = readConfig();
  const loginSettings = app.getLoginItemSettings();
  return {
    isDesktop: true,
    appVersion: app.getVersion(),
    electronVersion: process.versions.electron,
    platform: process.platform,
    arch: process.arch,
    hostname: os.hostname(),
    terminalId: cfg.terminalId,
    terminalLabel: cfg.terminalLabel,
    companyId: cfg.companyId,
    releaseChannel: cfg.releaseChannel || "stable",
    schemaVersion: LOCAL_SCHEMA_VERSION,
    setupCompleted: Boolean(cfg.setupCompleted),
    dbEngine: offlineDb ? "sqlite-local" : "local-storage",
    offlineBootReady: Boolean(activeAppBaseUrl && !activeAppBaseUrl.startsWith("https://")),
    openAtLogin: Boolean(loginSettings.openAtLogin),
    printerPrefs: cfg.printerPrefs,
    peripherals: cfg.peripherals,
    userDataPath: userDataDir,
  };
});

ipcMain.handle("desktop:saveTerminalConfig", (event, patch) => {
  if (!validateIpcSender(event)) throw new Error("Origem IPC não autorizada.");
  const cfg = readConfig();
  const next = {
    ...cfg,
    ...(typeof patch?.terminalId === "string" && patch.terminalId.trim()
      ? { terminalId: patch.terminalId.trim() }
      : {}),
    ...(typeof patch?.terminalLabel === "string"
      ? { terminalLabel: patch.terminalLabel.trim() }
      : {}),
    ...(typeof patch?.companyId === "string" ? { companyId: patch.companyId.trim() } : {}),
    ...(typeof patch?.setupCompleted === "boolean" ? { setupCompleted: patch.setupCompleted } : {}),
    ...(patch?.peripherals ? { peripherals: { ...cfg.peripherals, ...patch.peripherals } } : {}),
  };
  saveConfig(next);
  writeLog("INFO", `Configuração do terminal atualizada: ${next.terminalId}`);
  return next;
});

ipcMain.handle("desktop:setCriticalOperation", (event, active) => {
  if (!validateIpcSender(event)) throw new Error("Origem IPC não autorizada.");
  isCriticalOperationActive = Boolean(active);
  return { ok: true, isCriticalOperationActive };
});

ipcMain.handle("offline:getStatus", async (event) => {
  if (!validateIpcSender(event)) throw new Error("Origem IPC não autorizada.");
  const cfg = readConfig();
  if (offlineDb?.getStatus) {
    return await offlineDb.getStatus(cfg.terminalId);
  }
  return {
    engine: "sqlite-local",
    terminalId: cfg.terminalId,
    schemaVersion: LOCAL_SCHEMA_VERSION,
  };
});

ipcMain.handle("offline:setMeta", async (event, { key, value }) => {
  if (!validateIpcSender(event)) throw new Error("Origem IPC não autorizada.");
  if (offlineDb?.setMeta) {
    return await offlineDb.setMeta(key, value);
  }
  const metaFile = path.join(userDataDir, "offline-meta.json");
  const current = fs.existsSync(metaFile) ? JSON.parse(fs.readFileSync(metaFile, "utf8")) : {};
  current[key] = value;
  fs.writeFileSync(metaFile, JSON.stringify(current, null, 2), "utf8");
});

ipcMain.handle("offline:getMeta", async (event, key) => {
  if (!validateIpcSender(event)) throw new Error("Origem IPC não autorizada.");
  if (offlineDb?.getMeta) {
    return await offlineDb.getMeta(key);
  }
  const metaFile = path.join(userDataDir, "offline-meta.json");
  if (!fs.existsSync(metaFile)) return null;
  const current = JSON.parse(fs.readFileSync(metaFile, "utf8"));
  return current[key] ?? null;
});

ipcMain.handle("offline:cacheCatalog", async (event, { companyId, products, customers }) => {
  if (!validateIpcSender(event)) throw new Error("Origem IPC não autorizada.");
  if (offlineDb?.cacheCatalog) {
    return await offlineDb.cacheCatalog(companyId, products, customers);
  }
  const catFile = path.join(userDataDir, `catalog_${companyId}.json`);
  fs.writeFileSync(
    catFile,
    JSON.stringify({ products, customers, lastSyncAt: new Date().toISOString() }),
    "utf8",
  );
  return { ok: true };
});

ipcMain.handle("offline:getCachedCatalog", async (event, companyId) => {
  if (!validateIpcSender(event)) throw new Error("Origem IPC não autorizada.");
  if (offlineDb?.getCachedCatalog) {
    return await offlineDb.getCachedCatalog(companyId);
  }
  const catFile = path.join(userDataDir, `catalog_${companyId}.json`);
  if (!fs.existsSync(catFile)) return { products: [], customers: [], lastSyncAt: null };
  return JSON.parse(fs.readFileSync(catFile, "utf8"));
});

ipcMain.handle("offline:enqueueOperation", async (event, operation) => {
  if (!validateIpcSender(event)) throw new Error("Origem IPC não autorizada.");
  const cfg = readConfig();
  if (offlineDb?.enqueueOperation) {
    const res = await offlineDb.enqueueOperation({ ...operation, terminal_id: cfg.terminalId });
    return { ok: true, terminalId: res?.terminalId || cfg.terminalId };
  }
  const queueFile = path.join(userDataDir, `queue_${operation.company_id}.json`);
  const list = fs.existsSync(queueFile) ? JSON.parse(fs.readFileSync(queueFile, "utf8")) : [];
  if (!list.some((item) => item.client_operation_id === operation.client_operation_id)) {
    list.push({
      ...operation,
      terminal_id: cfg.terminalId,
      status: "pending",
      attempts: 0,
      last_error: null,
      created_at: new Date().toISOString(),
      synced_at: null,
    });
    fs.writeFileSync(queueFile, JSON.stringify(list, null, 2), "utf8");
  }
  return { ok: true, terminalId: cfg.terminalId };
});

ipcMain.handle("offline:listQueue", async (event, companyId) => {
  if (!validateIpcSender(event)) throw new Error("Origem IPC não autorizada.");
  if (offlineDb?.listQueue) {
    return await offlineDb.listQueue(companyId);
  }
  const queueFile = path.join(userDataDir, `queue_${companyId}.json`);
  if (!fs.existsSync(queueFile)) return [];
  return JSON.parse(fs.readFileSync(queueFile, "utf8"));
});

ipcMain.handle(
  "offline:updateQueueStatus",
  async (event, { clientOperationId, status, lastError }) => {
    if (!validateIpcSender(event)) throw new Error("Origem IPC não autorizada.");
    if (offlineDb?.updateQueueStatus) {
      return await offlineDb.updateQueueStatus(clientOperationId, status, lastError);
    }
    const files = fs
      .readdirSync(userDataDir)
      .filter((f) => f.startsWith("queue_") && f.endsWith(".json"));
    for (const f of files) {
      const full = path.join(userDataDir, f);
      const list = JSON.parse(fs.readFileSync(full, "utf8"));
      let changed = false;
      const next = list.map((item) => {
        if (item.client_operation_id !== clientOperationId) return item;
        changed = true;
        return {
          ...item,
          status,
          attempts: (item.attempts || 0) + 1,
          last_error: lastError ?? null,
          synced_at:
            status === "synced" || status === "duplicate_ignored"
              ? new Date().toISOString()
              : item.synced_at,
        };
      });
      if (changed) fs.writeFileSync(full, JSON.stringify(next, null, 2), "utf8");
    }
  },
);
ipcMain.handle("desktop:getLogs", (event) => {
  if (!validateIpcSender(event)) throw new Error("Origem IPC não autorizada.");
  try {
    if (!fs.existsSync(logFile)) return [];
    return fs
      .readFileSync(logFile, "utf8")
      .split("\n")
      .filter(Boolean)
      .slice(-80)
      .map(sanitizeLogText);
  } catch {
    return [];
  }
});

ipcMain.handle("desktop:openLogsFolder", async (event) => {
  if (!validateIpcSender(event)) throw new Error("Origem IPC não autorizada.");
  fs.mkdirSync(logsDir, { recursive: true });
  const error = await shell.openPath(logsDir);
  return { ok: !error, error: error || null };
});

ipcMain.handle("desktop:setOpenAtLogin", (event, enabled) => {
  if (!validateIpcSender(event)) throw new Error("Origem IPC não autorizada.");
  app.setLoginItemSettings({ openAtLogin: Boolean(enabled) });
  writeLog("INFO", `openAtLogin alterado para ${Boolean(enabled)}`);
  return { ok: true, openAtLogin: Boolean(enabled) };
});

ipcMain.handle("desktop:listPrinters", async (event) => {
  if (!validateIpcSender(event)) throw new Error("Origem IPC não autorizada.");
  if (!mainWindow) return [];
  return await mainWindow.webContents.getPrintersAsync();
});

ipcMain.handle("desktop:savePrinterPrefs", (event, patch) => {
  if (!validateIpcSender(event)) throw new Error("Origem IPC não autorizada.");
  const cfg = readConfig();
  cfg.printerPrefs = { ...cfg.printerPrefs, ...patch };
  saveConfig(cfg);
  writeLog("INFO", `Preferências de impressora salvas.`);
  return cfg.printerPrefs;
});

ipcMain.handle("desktop:printSilent", async (event, { html, target, printerName }) => {
  if (!validateIpcSender(event)) throw new Error("Origem IPC não autorizada.");
  const cfg = readConfig();
  const chosenPrinter =
    printerName ||
    (target === "kitchen" ? cfg.printerPrefs.kitchenPrinter : cfg.printerPrefs.receiptPrinter) ||
    "";

  const printWin = new BrowserWindow({
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  await printWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);

  return new Promise((resolve) => {
    printWin.webContents.print(
      {
        silent: true,
        printBackground: true,
        margins: { marginType: "none" },
        scaleFactor: 100,
        deviceName: chosenPrinter || undefined,
      },
      (success, failureReason) => {
        printWin.close();
        if (!success) {
          writeLog("ERROR", `Erro de impressão (${chosenPrinter || "Padrão"}): ${failureReason}`);
          resolve({ ok: false, mode: "electron", error: failureReason });
        } else {
          writeLog("INFO", `Impressão concluída (${chosenPrinter || "Padrão"})`);
          resolve({ ok: true, mode: "electron" });
        }
      },
    );
  });
});

ipcMain.handle("desktop:openCashDrawer", async (event, opts) => {
  if (!validateIpcSender(event)) throw new Error("Origem IPC não autorizada.");
  const cfg = readConfig();
  const chosenPrinter = opts?.printerName || cfg.printerPrefs.receiptPrinter || "";
  if (!chosenPrinter) {
    return { ok: false, error: "Selecione uma impressora térmica com gaveta RJ11 conectada." };
  }
  const kickWin = new BrowserWindow({
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  await kickWin.loadURL(
    `data:text/html;charset=utf-8,${encodeURIComponent("<html><body>&nbsp;</body></html>")}`,
  );
  return new Promise((resolve) => {
    kickWin.webContents.print(
      { silent: true, printBackground: false, deviceName: chosenPrinter },
      (success, failureReason) => {
        kickWin.close();
        if (!success) {
          resolve({ ok: false, error: failureReason || "Falha ao acionar gaveta via impressora." });
        } else {
          writeLog("INFO", `Pulso de abertura de gaveta enviado para ${chosenPrinter}`);
          resolve({ ok: true, printer: chosenPrinter });
        }
      },
    );
  });
});

ipcMain.handle("desktop:runDiagnostics", async (event) => {
  if (!validateIpcSender(event)) throw new Error("Origem IPC não autorizada.");
  const cfg = readConfig();
  const printers = mainWindow ? await mainWindow.webContents.getPrintersAsync() : [];
  const def = printers.find((p) => p.isDefault);
  // Fase 39.19: valores medidos, não fixos. internetOnline vem do
  // Electron (net.isOnline); dbOk reflete o motor offline carregado e
  // as filas locais legíveis; queuePending conta operações não
  // sincronizadas nas filas queue_*.json.
  let queuePending = 0;
  let queuesReadable = true;
  try {
    for (const f of fs
      .readdirSync(userDataDir)
      .filter((x) => x.startsWith("queue_") && x.endsWith(".json"))) {
      const list = JSON.parse(fs.readFileSync(path.join(userDataDir, f), "utf8"));
      queuePending += (Array.isArray(list) ? list : []).filter(
        (i) => i.status !== "synced" && i.status !== "duplicate_ignored",
      ).length;
    }
  } catch {
    queuesReadable = false;
  }
  return {
    checkedAt: new Date().toISOString(),
    appVersion: app.getVersion(),
    osVersion: `${os.type()} ${os.release()} (${os.arch()})`,
    internetOnline: net.isOnline(),
    dbOk: Boolean(offlineDb) && queuesReadable,
    queuePending,
    criticalOperationActive: isCriticalOperationActive,
    downloadedUpdateVersion,
    dbEngine: offlineDb ? "sqlite-local" : "local-storage",
    schemaVersion: LOCAL_SCHEMA_VERSION,
    terminalId: cfg.terminalId,
    releaseChannel: cfg.releaseChannel || "stable",
    printersCount: printers.length,
    defaultPrinter: def ? def.name : null,
    configuredPrinter: cfg.printerPrefs.receiptPrinter || null,
    memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
    uptimeSec: Math.round(process.uptime()),
  };
});

ipcMain.handle("desktop:exportSanitizedDiagnostics", async (event) => {
  if (!validateIpcSender(event)) throw new Error("Origem IPC não autorizada.");
  const cfg = readConfig();
  const printers = mainWindow ? await mainWindow.webContents.getPrintersAsync() : [];
  const recentLogs = fs.existsSync(logFile)
    ? fs.readFileSync(logFile, "utf8").split("\n").filter(Boolean).slice(-50).map(sanitizeLogText)
    : [];

  return {
    exportedAt: new Date().toISOString(),
    appVersion: app.getVersion(),
    electronVersion: process.versions.electron,
    osVersion: `${os.type()} ${os.release()} (${os.arch()})`,
    terminalId: cfg.terminalId,
    terminalLabel: cfg.terminalLabel,
    releaseChannel: cfg.releaseChannel || "stable",
    dbEngine: offlineDb ? "sqlite-local" : "local-storage",
    localSchemaVersion: LOCAL_SCHEMA_VERSION,
    offlineBootReady: Boolean(activeAppBaseUrl && !activeAppBaseUrl.startsWith("https://")),
    printersAvailable: printers.map((p) => ({ name: p.name, isDefault: Boolean(p.isDefault) })),
    printerPrefs: cfg.printerPrefs,
    peripherals: cfg.peripherals,
    recentLogs,
  };
});

function configureAutoUpdaterFeed(channel) {
  if (!AUTO_UPDATE_ENABLED) return false;
  const safeChannel = channel === "beta" ? "beta" : "stable";
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.allowDowngrade = false;
  autoUpdater.setFeedURL({
    provider: "generic",
    url: `${HOSTINGER_DOWNLOADS_BASE}/${safeChannel}`,
    channel: "latest",
  });
}

ipcMain.handle("desktop:setReleaseChannel", (event, channel) => {
  if (!validateIpcSender(event)) throw new Error("Origem IPC não autorizada.");
  const safeChannel = channel === "beta" ? "beta" : "stable";
  const cfg = readConfig();
  cfg.releaseChannel = safeChannel;
  saveConfig(cfg);
  if (!isDev) {
    configureAutoUpdaterFeed(safeChannel);
  }
  writeLog("INFO", `Canal de distribuição alterado para ${safeChannel}`);
  return { releaseChannel: safeChannel };
});

ipcMain.handle("desktop:checkForUpdates", async (event) => {
  if (!validateIpcSender(event)) throw new Error("Origem IPC não autorizada.");
  const cfg = readConfig();
  const channel = cfg.releaseChannel === "beta" ? "beta" : "stable";
  if (!AUTO_UPDATE_ENABLED) {
    // Distribuição manual: nenhuma chamada de rede ao feed de updates.
    return {
      ok: true,
      channel,
      currentVersion: app.getVersion(),
      updateInfo: null,
      autoUpdateDisabled: true,
      changelogUrl: HOSTINGER_CHANGELOG_URL,
      message:
        "Atualização automática desativada até a homologação da assinatura de código. " +
        "Novas versões são instaladas manualmente pelo instalador oficial NexaPDV.",
    };
  }
  if (isDev) {
    return {
      ok: true,
      channel,
      currentVersion: app.getVersion(),
      changelogUrl: HOSTINGER_CHANGELOG_URL,
      message: "Verificação de atualização simulada em modo de desenvolvimento.",
    };
  }
  configureAutoUpdaterFeed(channel);
  const res = await autoUpdater.checkForUpdates();
  return {
    ok: true,
    channel,
    currentVersion: app.getVersion(),
    updateInfo: res?.updateInfo || null,
    changelogUrl: HOSTINGER_CHANGELOG_URL,
  };
});

ipcMain.handle("desktop:installUpdateNow", (event) => {
  if (!validateIpcSender(event)) throw new Error("Origem IPC não autorizada.");
  if (!AUTO_UPDATE_ENABLED) {
    return {
      ok: false,
      error:
        "Atualização automática desativada (distribuição manual controlada até homologar a assinatura de código). Instale a nova versão pelo instalador oficial.",
    };
  }
  if (isCriticalOperationActive) {
    return {
      ok: false,
      error: "Finalize a venda ou operação crítica atual antes de reiniciar para atualizar.",
    };
  }
  if (!downloadedUpdateVersion) {
    return {
      ok: false,
      error:
        "Nenhuma atualização baixada ainda. Verifique atualizações e aguarde o download concluir.",
    };
  }
  if (!backupLocalDataBeforeUpdate()) {
    return {
      ok: false,
      error:
        "Backup preventivo dos dados locais falhou; atualização cancelada para preservar os dados.",
    };
  }
  autoUpdater.quitAndInstall();
  return { ok: true };
});

app.whenReady().then(async () => {
  writeLog("INFO", `NexaPDV Desktop iniciado v${app.getVersion()}`);
  await createWindow();

  if (!AUTO_UPDATE_ENABLED) {
    writeLog(
      "INFO",
      "Atualização automática desativada (pré-piloto 4.6): distribuição manual controlada até homologação da assinatura de código.",
    );
  } else if (!isDev) {
    const cfg = readConfig();
    configureAutoUpdaterFeed(cfg.releaseChannel || "stable");
    autoUpdater.on("update-downloaded", (info) => {
      downloadedUpdateVersion = info.version;
      backupLocalDataBeforeUpdate();
      mainWindow?.webContents.send("desktop:updateStatus", {
        status: "downloaded",
        version: info.version,
        changelogUrl: HOSTINGER_CHANGELOG_URL,
      });
    });
    autoUpdater.on("error", (err) => {
      writeLog("ERROR", `Erro no autoUpdater: ${err.message}`);
      mainWindow?.webContents.send("desktop:updateStatus", {
        status: "error",
        error: err.message,
      });
    });
    // Mesmo reativado no futuro: download/instalação nunca automáticos
    // sem revisão — autoDownload/autoInstallOnAppQuit seguem false.
    autoUpdater.checkForUpdates().catch(() => {});
  }
});

app.on("before-quit", () => {
  try {
    if (fs.existsSync(crashMarkerFile)) {
      fs.unlinkSync(crashMarkerFile);
    }
  } catch {}
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
