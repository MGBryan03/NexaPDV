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

// Carrega seus módulos locais existentes em electron/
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

async function startLocalServerIfNeeded() {
  const http = require("http");
  const serverEntry = path.join(__dirname, "..", ".output", "server", "index.mjs");
  const publicDir = path.join(__dirname, "..", ".output", "public");

  if (!fs.existsSync(serverEntry)) {
    writeLog("ERROR", `Bundle server não encontrado em ${serverEntry}`);
    return null;
  }

  const mimeTypes = {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
    ".woff2": "font/woff2",
  };

  let nitroApp = null;
  try {
    const mod = await import(pathToFileURL(serverEntry).href);
    nitroApp = mod.default || mod;
  } catch (err) {
    writeLog("ERROR", `Erro ao importar TanStack Start server: ${err.message}`);
    return null;
  }

  return new Promise((resolve) => {
    const server = http.createServer(async (req, res) => {
      try {
        const rawUrl = req.url || "/";
        const cleanPath = rawUrl.split("?")[0];

        // 1. Serve assets estáticos compilados em .output/public (JS, CSS, fontes, imagens)
        if (cleanPath !== "/") {
          const staticFile = path.join(publicDir, cleanPath);
          if (fs.existsSync(staticFile) && fs.statSync(staticFile).isFile()) {
            const ext = path.extname(staticFile).toLowerCase();
            res.writeHead(200, { "Content-Type": mimeTypes[ext] || "application/octet-stream" });
            fs.createReadStream(staticFile).pipe(res);
            return;
          }
        }

        // 2. Renderiza as rotas do TanStack Start via Web Request/Response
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
        res.end("Erro interno no servidor local NexaPDV.");
      }
    });

    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 43175;
      writeLog("INFO", `NexaPDV Desktop Server ativo em http://127.0.0.1:${port}`);
      resolve(`http://127.0.0.1:${port}`);
    });
  });
}

const HOSTED_APP_URL = "https://nexapdv.tech"; // <-- Troque aqui se o seu domínio na Hostinger for outro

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
    },
  });

  // Garante que apenas o domínio oficial e o Supabase abram dentro da janela
  mainWindow.webContents.on("will-navigate", (event, targetUrl) => {
    const allowed =
      targetUrl.startsWith(HOSTED_APP_URL) ||
      targetUrl.includes("supabase.co") ||
      targetUrl.startsWith("data:");
    if (!allowed) {
      event.preventDefault();
      shell.openExternal(targetUrl);
    }
  });

  // Recupera automaticamente se o processo travar
  mainWindow.webContents.on("render-process-gone", () => {
    writeLog("WARN", "Render process reiniciado automaticamente após falha.");
    setTimeout(() => mainWindow?.loadURL(HOSTED_APP_URL), 1000);
  });

  // Caso abra o PC sem internet, exibe tela amigável com botão de reconectar
  mainWindow.webContents.on("did-fail-load", (_event, errorCode, errorDescription) => {
    if (errorCode === -3) return; // Ignora cancelamento normal
    writeLog("ERROR", `Falha ao carregar ${HOSTED_APP_URL}: ${errorDescription}`);
    const offlineFallbackHtml = `
      <!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>NexaPDV — Sem Conexão</title></head>
      <body style="background:#071329;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;">
        <div style="text-align:center;max-width:420px;padding:32px;background:#0d1e3d;border-radius:16px;border:1px solid #1e293b;">
          <h2 style="margin-top:0;color:#10b981;">NexaPDV Desktop</h2>
          <p style="color:#cbd5e1;font-size:14px;">Não foi possível conectar ao servidor (${HOSTED_APP_URL}). Verifique o cabo de rede ou Wi-Fi do caixa.</p>
          <button onclick="location.href='${HOSTED_APP_URL}'" style="margin-top:16px;background:#10b981;color:#042f2e;border:none;padding:12px 24px;border-radius:10px;font-weight:bold;cursor:pointer;">
            Tentar Conectar Novamente
          </button>
        </div>
      </body></html>
    `;
    mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(offlineFallbackHtml)}`);
  });

  await mainWindow.loadURL(HOSTED_APP_URL);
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
    openAtLogin: Boolean(loginSettings.openAtLogin),
    printerPrefs: cfg.printerPrefs,
    userDataPath: userDataDir,
  };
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