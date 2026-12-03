export interface PrinterDeviceInfo {
  name: string;
  displayName: string;
  description: string;
  status: number;
  isDefault: boolean;
}

export interface DesktopStationInfo {
  isDesktop: boolean;
  appVersion: string;
  electronVersion: string;
  platform: string;
  arch: string;
  hostname: string;
  terminalId: string;
  dbEngine: string;
  openAtLogin: boolean;
  printerPrefs: {
    receiptPrinter: string;
    kitchenPrinter: string;
    silentPrint: boolean;
    paperWidth: "80mm" | "58mm";
  };
  userDataPath: string;
}

export interface DesktopDiagnosticsResult {
  checkedAt: string;
  internetOnline: boolean;
  dbOk: boolean;
  dbEngine: string;
  terminalId: string;
  printersCount: number;
  defaultPrinter: string | null;
  memoryMb: number;
  uptimeSec: number;
}

export interface DesktopUpdateStatus {
  status: "checking" | "available" | "not-available" | "downloading" | "downloaded" | "error";
  version?: string;
  percent?: number;
  message?: string;
}

declare global {
  interface Window {
    nexaDesktop?: {
      isDesktop: boolean;
      getStationInfo: () => Promise<DesktopStationInfo>;
      setOpenAtLogin: (enabled: boolean) => Promise<{ ok: boolean; openAtLogin: boolean }>;
      listPrinters: () => Promise<PrinterDeviceInfo[]>;
      savePrinterPrefs: (prefs: Partial<DesktopStationInfo["printerPrefs"]>) => Promise<DesktopStationInfo["printerPrefs"]>;
      printSilent: (payload: { html: string; target?: "receipt" | "kitchen"; printerName?: string }) => Promise<{ ok: boolean; mode: string }>;
      runDiagnostics: () => Promise<DesktopDiagnosticsResult>;
      getLogs: () => Promise<string[]>;
      openLogsFolder: () => Promise<{ ok: boolean }>;
      installUpdateNow: () => Promise<{ ok: boolean }>;
      onUpdateStatus: (cb: (data: DesktopUpdateStatus) => void) => () => void;
    };
  }
}

export function isDesktopApp(): boolean {
  return typeof window !== "undefined" && Boolean(window.nexaDesktop?.isDesktop);
}

export async function printReceiptSmart(params: {
  html: string;
  target?: "receipt" | "kitchen";
  fallbackBrowserPrint: () => void;
}) {
  if (isDesktopApp() && window.nexaDesktop) {
    try {
      const info = await window.nexaDesktop.getStationInfo();
      if (info.printerPrefs?.silentPrint) {
        const res = await window.nexaDesktop.printSilent({
          html: params.html,
          target: params.target || "receipt",
        });
        if (res?.ok) return;
      }
    } catch {
      // Fallback para impressão padrão se falhar
    }
  }
  params.fallbackBrowserPrint();
}