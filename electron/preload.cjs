const { contextBridge, ipcRenderer } = require("electron");

const ALLOWED_CHANNELS = new Set([
  "desktop:getStationInfo",
  "desktop:setOpenAtLogin",
  "desktop:listPrinters",
  "desktop:savePrinterPrefs",
  "desktop:saveTerminalConfig",
  "desktop:printSilent",
  "desktop:openCashDrawer",
  "desktop:runDiagnostics",
  "desktop:exportSanitizedDiagnostics",
  "desktop:getLogs",
  "desktop:openLogsFolder",
  "desktop:setReleaseChannel",
  "desktop:checkForUpdates",
  "desktop:installUpdateNow",
  "desktop:setCriticalOperation",
  "offline:getStatus",
  "offline:setMeta",
  "offline:getMeta",
  "offline:cacheCatalog",
  "offline:getCachedCatalog",
  "offline:enqueueOperation",
  "offline:listQueue",
  "offline:updateQueueStatus",
]);

function safeInvoke(channel, payload) {
  if (!ALLOWED_CHANNELS.has(channel)) {
    return Promise.reject(new Error(`Canal IPC não autorizado: ${channel}`));
  }
  return ipcRenderer.invoke(channel, payload);
}

contextBridge.exposeInMainWorld("nexaDesktop", {
  isDesktop: true,
  getStationInfo: () => safeInvoke("desktop:getStationInfo"),
  setOpenAtLogin: (enabled) => safeInvoke("desktop:setOpenAtLogin", Boolean(enabled)),
  listPrinters: () => safeInvoke("desktop:listPrinters"),
  savePrinterPrefs: (prefs) => safeInvoke("desktop:savePrinterPrefs", prefs),
  saveTerminalConfig: (cfg) => safeInvoke("desktop:saveTerminalConfig", cfg),
  printSilent: (payload) => safeInvoke("desktop:printSilent", payload),
  openCashDrawer: (opts) => safeInvoke("desktop:openCashDrawer", opts),
  runDiagnostics: () => safeInvoke("desktop:runDiagnostics"),
  exportSanitizedDiagnostics: () => safeInvoke("desktop:exportSanitizedDiagnostics"),
  getLogs: () => safeInvoke("desktop:getLogs"),
  openLogsFolder: () => safeInvoke("desktop:openLogsFolder"),
  setReleaseChannel: (channel) => safeInvoke("desktop:setReleaseChannel", channel),
  checkForUpdates: () => safeInvoke("desktop:checkForUpdates"),
  installUpdateNow: () => safeInvoke("desktop:installUpdateNow"),
  setCriticalOperation: (active) => safeInvoke("desktop:setCriticalOperation", Boolean(active)),
  onUpdateStatus: (cb) => {
    if (typeof cb !== "function") return () => {};
    const listener = (_event, data) => cb(data);
    ipcRenderer.on("desktop:updateStatus", listener);
    return () => ipcRenderer.removeListener("desktop:updateStatus", listener);
  },
});

contextBridge.exposeInMainWorld("nexaOffline", {
  isElectron: true,
  getStatus: () => safeInvoke("offline:getStatus"),
  setMeta: (key, value) => safeInvoke("offline:setMeta", { key, value }),
  getMeta: (key) => safeInvoke("offline:getMeta", key),
  cacheCatalog: (companyId, products, customers) =>
    safeInvoke("offline:cacheCatalog", { companyId, products, customers }),
  getCachedCatalog: (companyId) => safeInvoke("offline:getCachedCatalog", companyId),
  enqueueOperation: (operation) => safeInvoke("offline:enqueueOperation", operation),
  listQueue: (companyId) => safeInvoke("offline:listQueue", companyId),
  updateQueueStatus: (clientOperationId, status, lastError) =>
    safeInvoke("offline:updateQueueStatus", { clientOperationId, status, lastError }),
});
