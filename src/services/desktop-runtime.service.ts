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
  terminalLabel?: string;
  companyId?: string;
  releaseChannel?: "stable" | "beta";
  schemaVersion?: number;
  setupCompleted?: boolean;
  dbEngine: string;
  offlineBootReady?: boolean;
  openAtLogin: boolean;
  printerPrefs: {
    receiptPrinter: string;
    kitchenPrinter: string;
    silentPrint: boolean;
    paperWidth: "80mm" | "58mm";
    autoOpenDrawer?: boolean;
    marginMm?: number;
    fontScale?: number;
  };
  peripherals?: {
    barcodeScannerMode: "hid_keyboard";
    barcodeSuffix: "Enter" | "Tab";
    scaleProtocol: "none" | "toledo_prix" | "filizola" | "urano";
    scalePort: string;
    cashDrawerMode: "printer_rj11" | "none";
  };
  userDataPath: string;
}

export interface DesktopDiagnosticsResult {
  checkedAt: string;
  appVersion?: string;
  osVersion?: string;
  internetOnline: boolean;
  dbOk: boolean;
  dbEngine: string;
  schemaVersion?: number;
  terminalId: string;
  releaseChannel?: "stable" | "beta";
  printersCount: number;
  defaultPrinter: string | null;
  configuredPrinter?: string | null;
  memoryMb: number;
  uptimeSec: number;
  queuePending?: number;
  criticalOperationActive?: boolean;
  downloadedUpdateVersion?: string | null;
}

export interface DesktopUpdateStatus {
  status:
    | "checking"
    | "available"
    | "not-available"
    | "downloading"
    | "downloaded"
    | "error"
    | "recovered_crash";
  version?: string;
  percent?: number;
  message?: string;
  error?: string;
  changelogUrl?: string;
}

declare global {
  interface Window {
    nexaDesktop?: {
      isDesktop: boolean;
      getStationInfo: () => Promise<DesktopStationInfo>;
      setOpenAtLogin: (enabled: boolean) => Promise<{ ok: boolean; openAtLogin: boolean }>;
      listPrinters: () => Promise<PrinterDeviceInfo[]>;
      savePrinterPrefs: (
        prefs: Partial<DesktopStationInfo["printerPrefs"]>,
      ) => Promise<DesktopStationInfo["printerPrefs"]>;
      saveTerminalConfig: (cfg: {
        terminalId?: string;
        terminalLabel?: string;
        companyId?: string;
        setupCompleted?: boolean;
        peripherals?: Partial<NonNullable<DesktopStationInfo["peripherals"]>>;
      }) => Promise<unknown>;
      printSilent: (payload: {
        html: string;
        target?: "receipt" | "kitchen";
        printerName?: string;
      }) => Promise<{ ok: boolean; mode: string; error?: string }>;
      openCashDrawer: (opts?: {
        printerName?: string;
      }) => Promise<{ ok: boolean; printer?: string; error?: string }>;
      runDiagnostics: () => Promise<DesktopDiagnosticsResult>;
      exportSanitizedDiagnostics: () => Promise<Record<string, unknown>>;
      getLogs: () => Promise<string[]>;
      openLogsFolder: () => Promise<{ ok: boolean }>;
      setReleaseChannel: (
        channel: "stable" | "beta",
      ) => Promise<{ releaseChannel: "stable" | "beta" }>;
      checkForUpdates: () => Promise<{
        ok: boolean;
        channel: "stable" | "beta";
        currentVersion: string;
        updateInfo?: { version?: string } | null;
        changelogUrl?: string;
        message?: string;
      }>;
      installUpdateNow: () => Promise<{ ok: boolean; error?: string }>;
      setCriticalOperation: (active: boolean) => Promise<{ ok: boolean }>;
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
