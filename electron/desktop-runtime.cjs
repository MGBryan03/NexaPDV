const { app, BrowserWindow, ipcMain, shell } = require("electron");
const path = require("path");
const fs = require("fs");
const os = require("os");
const dns = require("dns");

let autoUpdater = null;
try {
  autoUpdater = require("electron-updater").autoUpdater;
} catch {
  autoUpdater = null;
}

const LOG_DIR = path.join(app.getPath("userData"), "logs");
const LOG_FILE = path.join(LOG_DIR, "nexapdv-desktop.log");

function writeDesktopLog(level, message, meta = null) {
  try {
    if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });
    // Rotação simples se passar de 2 MB
    if (fs.existsSync(LOG_FILE) && fs.statSync(LOG_FILE).size > 2 * 1024 * 1024) {
      const backup = path.join(LOG_DIR, "nexapdv-desktop.prev.log");
      if (fs.existsSync(backup)) fs.unlinkSync(backup);
      fs.renameSync(LOG_FILE, backup);
    }
    const line = `[${new Date().toISOString()}] [${level.toUpperCase()}] ${message}${
      meta ? ` | ${JSON.stringify(meta)}` : ""
    }\n`;
    fs.appendFileSync(LOG_FILE, line, "utf8");
  } catch {
    // Nunca quebra a aplicação por falha de log
  }
}

function readRecentLogs(maxLines = 80) {
  try {
    if (!fs.existsSync(LOG_FILE)) return [];
    const lines = fs.readFileSync(LOG_FILE, "utf8").trim().split("\n");
    return lines.slice(-maxLines);
  } catch {
    return [];
  }
}

function checkDnsConnectivity(hostname = "supabase.co") {
  return new Promise((resolve) => {
    const start = Date.now();
    dns.lookup(hostname, (err) => {
      resolve({
        ok: !err,
        latencyMs: Date.now() - start,
        error: err ? err.code || err.message : null,
      });
    });
  });
}

function setupWindowHardeningAndRecovery(win) {
  // 1. Bloqueio de navegação externa dentro da janela do PDV
  win.webContents.on("will-navigate", (event, targetUrl) => {
    const isLocalFile = targetUrl.startsWith("file://");
    const isLocalDev = targetUrl.startsWith("http://localhost:8181");
    if (!isLocalFile && !isLocalDev) {
      event.preventDefault();
      writeDesktopLog("warn", "Navegação externa bloqueada pela política de segurança", {
        targetUrl,
      });
    }
  });

  // 2. Popups externos abrem no navegador padrão do Windows (nunca dentro do Electron)
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://") || url.startsWith("http://")) {
      shell.openExternal(url);
    }
    return { action: "deny" };
  });

  // 3. Recuperação automática após travamento do processo de renderização
  win.webContents.on("render-process-gone", (_event, details) => {
    writeDesktopLog(
      "error",
      "Processo de renderização encerrado inesperadamente; reiniciando janela",
      details,
    );
    if (!win.isDestroyed()) {
      setTimeout(() => win.reload(), 800);
    }
  });

  win.on("unresponsive", () => {
    writeDesktopLog("warn", "Janela do PDV ficou sem responder (unresponsive)");
  });

  win.on("responsive", () => {
    writeDesktopLog("info", "Janela do PDV voltou a responder");
  });
}

function setupAutoUpdater(getMainWindow) {
  // Pré-piloto §4.6: atualização automática desativada até homologação
  // da assinatura de código (distribuição manual). Este arquivo é
  // legado não utilizado; a trava fica mesmo assim.
  return;

  if (!autoUpdater || !app.isPackaged) return;

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;

  autoUpdater.on("checking-for-update", () => {
    writeDesktopLog("info", "Verificando atualizações do NexaPDV...");
  });

  autoUpdater.on("update-available", (info) => {
    writeDesktopLog("info", "Nova versão disponível para download", { version: info.version });
    const win = getMainWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send("desktop:update-status", { status: "available", version: info.version });
    }
  });

  autoUpdater.on("update-downloaded", (info) => {
    writeDesktopLog("info", "Atualização baixada e pronta para instalar", {
      version: info.version,
    });
    const win = getMainWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send("desktop:update-status", {
        status: "downloaded",
        version: info.version,
      });
    }
  });

  autoUpdater.on("error", (err) => {
    writeDesktopLog("error", "Falha no auto-updater", { message: err?.message });
  });

  setTimeout(() => {
    autoUpdater.checkForUpdatesAndNotify().catch(() => {});
  }, 5000);
}

function registerDesktopIpc(getMainWindow, offlineDb) {
  ipcMain.handle("desktop:get-station-info", async () => {
    const loginSettings = app.getLoginItemSettings();
    return {
      appVersion: app.getVersion(),
      electronVersion: process.versions.electron,
      platform: `${os.platform()} ${os.release()} (${os.arch()})`,
      hostname: os.hostname(),
      terminalId: offlineDb.getOrCreateTerminalId(),
      openAtLogin: Boolean(loginSettings.openAtLogin),
      isPackaged: app.isPackaged,
      logFilePath: LOG_FILE,
      defaultPrinter: offlineDb.getMeta("station_default_printer") || "",
      silentPrintEnabled: offlineDb.getMeta("station_silent_print") ?? true,
    };
  });

  ipcMain.handle("desktop:set-open-at-login", (_e, enabled) => {
    app.setLoginItemSettings({ openAtLogin: Boolean(enabled) });
    writeDesktopLog("info", "Configuração de inicialização com Windows alterada", {
      enabled: Boolean(enabled),
    });
    return { ok: true, openAtLogin: app.getLoginItemSettings().openAtLogin };
  });

  ipcMain.handle("desktop:list-printers", async () => {
    const win = getMainWindow();
    if (!win || win.isDestroyed()) return [];
    const printers = await win.webContents.getPrintersAsync();
    return printers.map((p) => ({
      name: p.name,
      displayName: p.displayName || p.name,
      isDefault: Boolean(p.isDefault),
      status: p.status,
    }));
  });

  ipcMain.handle("desktop:save-printer-prefs", (_e, { defaultPrinter, silentPrintEnabled }) => {
    offlineDb.setMeta("station_default_printer", defaultPrinter || "");
    offlineDb.setMeta("station_silent_print", Boolean(silentPrintEnabled));
    writeDesktopLog("info", "Preferências de impressora da estação atualizadas", {
      defaultPrinter,
      silentPrintEnabled,
    });
    return { ok: true };
  });

  ipcMain.handle("desktop:print-silent", async (_e, { html, deviceName }) => {
    const savedPrinter = offlineDb.getMeta("station_default_printer") || "";
    const targetDevice = deviceName || savedPrinter || undefined;

    return new Promise((resolve) => {
      const printWin = new BrowserWindow({
        show: false,
        webPreferences: {
          nodeIntegration: false,
          contextIsolation: true,
          sandbox: true,
        },
      });

      const encoded = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
      printWin.loadURL(encoded);

      printWin.webContents.once("did-finish-load", () => {
        printWin.webContents.print(
          {
            silent: true,
            printBackground: true,
            deviceName: targetDevice,
            margins: { marginType: "none" },
          },
          (success, failureReason) => {
            if (!success) {
              writeDesktopLog("error", "Falha na impressão silenciosa", {
                deviceName: targetDevice,
                failureReason,
              });
            } else {
              writeDesktopLog("info", "Cupom impresso silenciosamente", {
                deviceName: targetDevice,
              });
            }
            if (!printWin.isDestroyed()) printWin.close();
            resolve({ ok: success, error: failureReason || null });
          },
        );
      });
    });
  });

  ipcMain.handle("desktop:run-diagnostics", async () => {
    const dnsCloud = await checkDnsConnectivity("supabase.co");
    const dnsWeb = await checkDnsConnectivity("nexapdv.tech");
    const win = getMainWindow();
    const printers = win && !win.isDestroyed() ? await win.webContents.getPrintersAsync() : [];
    const savedPrinter = offlineDb.getMeta("station_default_printer") || "";
    const printerFound = !savedPrinter || printers.some((p) => p.name === savedPrinter);

    const report = {
      timestamp: new Date().toISOString(),
      terminalId: offlineDb.getOrCreateTerminalId(),
      internetOk: dnsCloud.ok || dnsWeb.ok,
      cloudLatencyMs: dnsCloud.latencyMs,
      printersDetected: printers.length,
      configuredPrinterReady: printerFound,
      configuredPrinterName: savedPrinter || "(Padrão do Windows)",
    };

    writeDesktopLog("info", "Diagnóstico da estação executado", report);
    return report;
  });

  ipcMain.handle("desktop:get-logs", () => readRecentLogs(80));
  ipcMain.handle("desktop:open-logs-folder", () => {
    if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });
    shell.openPath(LOG_DIR);
  });
  ipcMain.handle("desktop:install-update-now", () => {
    if (autoUpdater && app.isPackaged) {
      autoUpdater.quitAndInstall();
    }
  });
}

module.exports = {
  writeDesktopLog,
  setupWindowHardeningAndRecovery,
  setupAutoUpdater,
  registerDesktopIpc,
};
