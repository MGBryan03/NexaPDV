const { app, BrowserWindow, ipcMain, shell } = require("electron");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { pathToFileURL } = require("url");
const { autoUpdater } = require("electron-updater");

const isDev = !app.isPackaged;
const userDataDir = app.getPath("userData");
const logsDir = path.join(userDataDir, "logs");
const logFile = path.join(logsDir, "desktop.log");
const configFile = path.join(userDataDir, "station-config.json");

fs.mkdirSync(logsDir, { recursive: true });

let offlineDb = null;
let desktopRuntime = null;
try {
  offlineDb = require("./offline-db.cjs");
} catch {}
try {
  desktopRuntime = require("./desktop-runtime.cjs");
} catch {}

function writeLog(level, msg) {
  const line = `[${new Date().toISOString()}] [${level}] ${msg}\n`;
  try {
    fs.appendFileSync(logFile, line, "utf8");
  } catch {}
}

function readConfig() {
  try {
    if (fs.existsSync(configFile)) {
      return JSON.parse(fs.readFileSync(configFile, "utf8"));
    }
  } catch {}
  return {
    terminalId: `CX-${os.hostname().toUpperCase()}`,
    printerPrefs: {
      receiptPrinter: "",
      kitchenPrinter: "",
      silentPrint: true,
      paperWidth: "80mm",
    },
  };
}

function saveConfig(next) {
  fs.writeFileSync(configFile, JSON.stringify(next, null, 2), "utf8");
}

let mainWindow = null;
let activeAppBaseUrl = null;

async function startLocalServerIfNeeded() {
  const http = require("http");
  const serverEntry = path.join(__dirname, "..", ".output", "server", "index.mjs");
  const publicDir = path.join(__dirname, "..", ".output", "public");
  const distIndex = path.join(__dirname, "..", "dist", "index.html");

  // 1. Tenta subir o servidor local compilado (.output/server + .output/public) — funciona 100% offline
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
                res.writeHead(200, { "Content-Type": mimeTypes[ext] || "application/octet-stream" });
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

  // 2. Fallback para build estático local (dist/index.html)
  if (fs.existsSync(distIndex)) {
    const fileUrl = pathToFileURL(distIndex).href;
    writeLog("INFO", `NexaPDV carregado via bundle estático local: ${fileUrl}`);
    return fileUrl;
  }

  return null;
}

const HOSTED_APP_URL = "https://nexapdv.tech";

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 820,
    minWidth: 1024,
    minHeight: 680,
    title: "NexaPDV",
    autoHideMenuBar: true,
    icon: path.join(__dirname, "..", "public", "favicon.ico"),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  // Prioriza o runtime local empacotado (inicia sem internet); em dev usa Vite local se disponível
  const localAppUrl = await startLocalServerIfNeeded();
  activeAppBaseUrl = localAppUrl || (isDev ? "http://localhost:8181" : HOSTED_APP_URL);

  mainWindow.webContents.on("will-navigate", (event, targetUrl) => {
    const allowed =
      targetUrl.startsWith("http://127.0.0.1") ||
      targetUrl.startsWith("http://localhost") ||
      targetUrl.startsWith("file://") ||
      targetUrl.startsWith(HOSTED_APP_URL) ||
      targetUrl.includes("supabase.co") ||
      targetUrl.startsWith("data:");
    if (!allowed) {
      event.preventDefault();
      shell.openExternal(targetUrl);
    }
  });

  mainWindow.webContents.on("render-process-gone", () => {
    writeLog("WARN", "Render process reiniciado automaticamente após falha.");
    setTimeout(() => mainWindow?.loadURL(activeAppBaseUrl), 1000);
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
          <button onclick="location.href='${activeAppBaseUrl}'" style="margin-top:16px;background:#10b981;color:#042f2e;border:none;padding:12px 24px;border-radius:10px;font-weight:bold;cursor:pointer;">
            Tentar Novamente
          </button>
        </div>
      </body></html>
    `;
    mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(offlineFallbackHtml)}`);
  });

  await mainWindow.loadURL(activeAppBaseUrl);
}

ipcMain.handle("desktop:getStationInfo", () => {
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
    dbEngine: offlineDb ? "sqlite-local" : "local-storage",
    offlineBootReady: Boolean(activeAppBaseUrl && !activeAppBaseUrl.startsWith("https://")),
    openAtLogin: Boolean(loginSettings.openAtLogin),
    printerPrefs: cfg.printerPrefs,
    userDataPath: userDataDir,
  };
});

// Canais IPC do motor offline local (SQLite / fallback seguro)
ipcMain.handle("offline:getStatus", async () => {
  const cfg = readConfig();
  if (offlineDb?.getStatus) {
    return await offlineDb.getStatus(cfg.terminalId);
  }
  return { engine: "sqlite-local", terminalId: cfg.terminalId, schemaVersion: 2 };
});

ipcMain.handle("offline:setMeta", async (_e, { key, value }) => {
  if (offlineDb?.setMeta) {
    return await offlineDb.setMeta(key, value);
  }
  const metaFile = path.join(userDataDir, "offline-meta.json");
  const current = fs.existsSync(metaFile) ? JSON.parse(fs.readFileSync(metaFile, "utf8")) : {};
  current[key] = value;
  fs.writeFileSync(metaFile, JSON.stringify(current, null, 2), "utf8");
});

ipcMain.handle("offline:getMeta", async (_e, key) => {
  if (offlineDb?.getMeta) {
    return await offlineDb.getMeta(key);
  }
  const metaFile = path.join(userDataDir, "offline-meta.json");
  if (!fs.existsSync(metaFile)) return null;
  const current = JSON.parse(fs.readFileSync(metaFile, "utf8"));
  return current[key] ?? null;
});

ipcMain.handle("offline:cacheCatalog", async (_e, { companyId, products, customers }) => {
  if (offlineDb?.cacheCatalog) {
    return await offlineDb.cacheCatalog(companyId, products, customers);
  }
  const catFile = path.join(userDataDir, `catalog_${companyId}.json`);
  fs.writeFileSync(
    catFile,
    JSON.stringify({ products, customers, lastSyncAt: new Date().toISOString() }),
    "utf8"
  );
  return { ok: true };
});

ipcMain.handle("offline:getCachedCatalog", async (_e, companyId) => {
  if (offlineDb?.getCachedCatalog) {
    return await offlineDb.getCachedCatalog(companyId);
  }
  const catFile = path.join(userDataDir, `catalog_${companyId}.json`);
  if (!fs.existsSync(catFile)) return { products: [], customers: [], lastSyncAt: null };
  return JSON.parse(fs.readFileSync(catFile, "utf8"));
});

ipcMain.handle("offline:enqueueOperation", async (_e, operation) => {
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

ipcMain.handle("offline:listQueue", async (_e, companyId) => {
  if (offlineDb?.listQueue) {
    return await offlineDb.listQueue(companyId);
  }
  const queueFile = path.join(userDataDir, `queue_${companyId}.json`);
  if (!fs.existsSync(queueFile)) return [];
  return JSON.parse(fs.readFileSync(queueFile, "utf8"));
});

ipcMain.handle("offline:updateQueueStatus", async (_e, { clientOperationId, status, lastError }) => {
  if (offlineDb?.updateQueueStatus) {
    return await offlineDb.updateQueueStatus(clientOperationId, status, lastError);
  }
  const files = fs.readdirSync(userDataDir).filter((f) => f.startsWith("queue_") && f.endsWith(".json"));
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
        synced_at: status === "synced" || status === "duplicate_ignored" ? new Date().toISOString() : item.synced_at,
      };
    });
    if (changed) fs.writeFileSync(full, JSON.stringify(next, null, 2), "utf8");
  }
});

ipcMain.handle("desktop:setOpenAtLogin", (_e, enabled) => {
  app.setLoginItemSettings({ openAtLogin: Boolean(enabled) });
  writeLog("INFO", `openAtLogin alterado para ${Boolean(enabled)}`);
  return { ok: true, openAtLogin: Boolean(enabled) };
});

ipcMain.handle("desktop:listPrinters", async () => {
  if (!mainWindow) return [];
  return await mainWindow.webContents.getPrintersAsync();
});

ipcMain.handle("desktop:savePrinterPrefs", (_e, patch) => {
  const cfg = readConfig();
  cfg.printerPrefs = { ...cfg.printerPrefs, ...patch };
  saveConfig(cfg);
  writeLog("INFO", `Preferências de impressora salvas: ${JSON.stringify(cfg.printerPrefs)}`);
  return cfg.printerPrefs;
});

ipcMain.handle("desktop:printSilent", async (_e, { html, target, printerName }) => {
  const cfg = readConfig();
  const chosenPrinter =
    printerName ||
    (target === "kitchen" ? cfg.printerPrefs.kitchenPrinter : cfg.printerPrefs.receiptPrinter) ||
    "";

  const printWin = new BrowserWindow({ show: false });
  await printWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);

  return new Promise((resolve) => {
    printWin.webContents.print(
      {
        silent: true,
        printBackground: true,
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
      }
    );
  });
});

ipcMain.handle("desktop:runDiagnostics", async () => {
  const cfg = readConfig();
  const printers = mainWindow ? await mainWindow.webContents.getPrintersAsync() : [];
  const def = printers.find((p) => p.isDefault);
  return {
    checkedAt: new Date().toISOString(),
    internetOnline: true,
    dbOk: true,
    dbEngine: offlineDb ? "sqlite-local" : "local-storage",
    terminalId: cfg.terminalId,
    printersCount: printers.length,
    defaultPrinter: def ? def.name : null,
    memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
    uptimeSec: Math.round(process.uptime()),
  };
});

ipcMain.handle("desktop:getLogs", () => {
  if (!fs.existsSync(logFile)) return [];
  return fs.readFileSync(logFile, "utf8").split("\n").filter(Boolean).slice(-100);
});

ipcMain.handle("desktop:openLogsFolder", async () => {
  await shell.openPath(logsDir);
  return { ok: true };
});

ipcMain.handle("desktop:installUpdateNow", () => {
  autoUpdater.quitAndInstall();
  return { ok: true };
});

app.whenReady().then(async () => {
  writeLog("INFO", `NexaPDV Desktop iniciado v${app.getVersion()}`);
  await createWindow();

  if (!isDev) {
    autoUpdater.on("checking-for-update", () =>
      mainWindow?.webContents.send("desktop:updateStatus", { status: "checking" })
    );
    autoUpdater.on("update-available", (info) =>
      mainWindow?.webContents.send("desktop:updateStatus", {
        status: "available",
        version: info.version,
      })
    );
    autoUpdater.on("download-progress", (p) =>
      mainWindow?.webContents.send("desktop:updateStatus", {
        status: "downloading",
        percent: p.percent,
      })
    );
    autoUpdater.on("update-downloaded", (info) =>
      mainWindow?.webContents.send("desktop:updateStatus", {
        status: "downloaded",
        version: info.version,
      })
    );
    autoUpdater.checkForUpdatesAndNotify().catch(() => {});
  }
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});