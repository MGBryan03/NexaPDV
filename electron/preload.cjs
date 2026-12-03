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
