const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("nexaDesktop", {
  isDesktop: true,
  getStationInfo: () => ipcRenderer.invoke("desktop:getStationInfo"),
  setOpenAtLogin: (enabled) => ipcRenderer.invoke("desktop:setOpenAtLogin", enabled),
  listPrinters: () => ipcRenderer.invoke("desktop:listPrinters"),
  savePrinterPrefs: (prefs) => ipcRenderer.invoke("desktop:savePrinterPrefs", prefs),
  printSilent: (payload) => ipcRenderer.invoke("desktop:printSilent", payload),
  runDiagnostics: () => ipcRenderer.invoke("desktop:runDiagnostics"),
  getLogs: () => ipcRenderer.invoke("desktop:getLogs"),
  openLogsFolder: () => ipcRenderer.invoke("desktop:openLogsFolder"),
  installUpdateNow: () => ipcRenderer.invoke("desktop:installUpdateNow"),
  onUpdateStatus: (cb) => {
    const listener = (_event, data) => cb(data);
    ipcRenderer.on("desktop:updateStatus", listener);
    return () => ipcRenderer.removeListener("desktop:updateStatus", listener);
  },
});

contextBridge.exposeInMainWorld("nexaOffline", {
  isElectron: true,
  getStatus: () => ipcRenderer.invoke("offline:getStatus"),
  setMeta: (key, value) => ipcRenderer.invoke("offline:setMeta", { key, value }),
  getMeta: (key) => ipcRenderer.invoke("offline:getMeta", key),
  cacheCatalog: (companyId, products, customers) =>
    ipcRenderer.invoke("offline:cacheCatalog", { companyId, products, customers }),
  getCachedCatalog: (companyId) => ipcRenderer.invoke("offline:getCachedCatalog", companyId),
  enqueueOperation: (operation) => ipcRenderer.invoke("offline:enqueueOperation", operation),
  listQueue: (companyId) => ipcRenderer.invoke("offline:listQueue", companyId),
  updateQueueStatus: (clientOperationId, status, lastError) =>
    ipcRenderer.invoke("offline:updateQueueStatus", { clientOperationId, status, lastError }),
});