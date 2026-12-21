export type PaperWidth = "58mm" | "80mm";
export type Pos58Profile = "standard" | "compact" | "left0";

export interface PaperSettingsLike {
  company_id?: string | null;
  paper_width?: string | null;
  printer_name?: string | null;
}

const POS58_NAME = /(pos[-_ ]?58|58mm|mtp[-_ ]?(ii|2)|mini)/i;

function scopePart(value?: string | null): string {
  return encodeURIComponent((value || "default").trim().toLowerCase() || "default");
}

/**
 * A preferência física da estação é válida, mas nunca pode vazar entre
 * empresas ou impressoras. As chaves antigas genéricas
 * (`nexapdv:paper-width`/`nexapdv:pos58-profile`) são ignoradas e
 * removidas: foi esse vazamento que transformou um banco em 58mm numa
 * impressão em 80mm no computador do cliente.
 */
export function paperWidthStorageKey(settings: PaperSettingsLike): string {
  return `nexapdv:paper-width:${scopePart(settings.company_id)}:${scopePart(settings.printer_name)}`;
}

export function pos58ProfileStorageKey(settings: PaperSettingsLike): string {
  return `nexapdv:pos58-profile:${scopePart(settings.company_id)}:${scopePart(settings.printer_name)}`;
}

function storage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function clearLegacyPaperStorage(): void {
  const store = storage();
  if (!store) return;
  try {
    store.removeItem("nexapdv:paper-width");
    store.removeItem("nexapdv:pos58-profile");
  } catch {
    // Storage indisponível não pode bloquear a impressão.
  }
}

export function readStationPaperWidth(settings: PaperSettingsLike): PaperWidth | null {
  const store = storage();
  if (!store || !settings.company_id) return null;
  try {
    const saved = store.getItem(paperWidthStorageKey(settings));
    return saved === "58mm" || saved === "80mm" ? saved : null;
  } catch {
    return null;
  }
}

export function saveStationPaperWidth(settings: PaperSettingsLike, width: PaperWidth): void {
  const store = storage();
  if (!store || !settings.company_id) return;
  try {
    store.setItem(paperWidthStorageKey(settings), width);
    clearLegacyPaperStorage();
  } catch {
    // A configuração do banco continua sendo a fonte principal.
  }
}

export function getPos58Profile(settings: PaperSettingsLike = {}): Pos58Profile {
  const store = storage();
  if (!store || !settings.company_id) return "standard";
  try {
    const profile = store.getItem(pos58ProfileStorageKey(settings));
    return profile === "compact" || profile === "left0" || profile === "standard"
      ? profile
      : "standard";
  } catch {
    return "standard";
  }
}

export function savePos58Profile(settings: PaperSettingsLike, profile: Pos58Profile): void {
  const store = storage();
  if (!store || !settings.company_id) return;
  try {
    store.setItem(pos58ProfileStorageKey(settings), profile);
    clearLegacyPaperStorage();
  } catch {
    // Calibração local é complementar; nunca bloqueia salvar no banco.
  }
}

export type PaperWidthSource = "printer-name" | "station" | "company" | "default-58";

export function resolvePaperWidthWithSource(settings: PaperSettingsLike): {
  width: PaperWidth;
  source: PaperWidthSource;
} {
  clearLegacyPaperStorage();
  if (settings.printer_name && POS58_NAME.test(settings.printer_name)) {
    return { width: "58mm", source: "printer-name" };
  }
  const station = readStationPaperWidth(settings);
  if (station) return { width: station, source: "station" };
  if (settings.paper_width === "58mm" || settings.paper_width === "80mm") {
    return { width: settings.paper_width, source: "company" };
  }
  return { width: "58mm", source: "default-58" };
}

/** Resolução única usada por venda, segunda via, caixa, DANFE e teste. */
export function resolvePaperWidth(settings: PaperSettingsLike): PaperWidth {
  return resolvePaperWidthWithSource(settings).width;
}

export interface ThermalLayout {
  pageMm: PaperWidth;
  /** Sintaxe válida de @page: duas medidas explícitas, sem `auto`. */
  pageSizeCss: string;
  contentMm: string;
  leftMm: string;
  fontBase: string;
  fontMeta: string;
  fontBig: string;
}

export function thermalLayout(
  width: PaperWidth,
  profile: Pos58Profile = "standard",
): ThermalLayout {
  if (width === "80mm") {
    return {
      pageMm: "80mm",
      pageSizeCss: "80mm 297mm",
      contentMm: "62mm",
      leftMm: "6mm",
      fontBase: "11px",
      fontMeta: "10px",
      fontBig: "15px",
    };
  }
  return {
    pageMm: "58mm",
    pageSizeCss: "58mm 297mm",
    contentMm: profile === "compact" ? "32mm" : profile === "left0" ? "42mm" : "38mm",
    leftMm: profile === "compact" ? "2mm" : profile === "left0" ? "1mm" : "7mm",
    fontBase: profile === "compact" ? "8.5px" : "10px",
    fontMeta: profile === "compact" ? "8px" : "9px",
    fontBig: profile === "compact" ? "10.5px" : "12px",
  };
}
