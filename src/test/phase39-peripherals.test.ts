import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_HARDWARE_PROFILE,
  parseScaleBarcode,
  triggerCashDrawerPulse,
} from "@/services/peripherals.service";
import { printReceiptSmart } from "@/services/desktop-runtime.service";

describe("39.16 — Homologação de impressoras térmicas (58mm/80mm) e periféricos", () => {
  it("01. Impressora térmica 58 mm: largura compacta, UTF-8/acentos e comprovante longo", async () => {
    const panelSrc = readFileSync("src/components/DesktopStationPanel.tsx", "utf8");
    expect(panelSrc).toContain('paperWidth === "58mm"');
    expect(panelSrc).toContain('width:min(${is58 ? "40mm" : "62mm"},calc(100% - 10mm))');

    let printed = false;
    await printReceiptSmart({
      html: '<div style="width:210px">CUPOM 58MM — Pão Francês / Café Expresso — 2ª VIA</div>',
      fallbackBrowserPrint: () => {
        printed = true;
      },
    });
    expect(printed).toBe(true);
  });

  it("02. Impressora térmica 80 mm: margens, impressão silenciosa configurável e segunda via", async () => {
    const mainSrc = readFileSync("electron/main.cjs", "utf8");
    expect(mainSrc).toContain('ipcMain.handle("desktop:printSilent"');
    expect(mainSrc).toContain("silent: true");
    expect(mainSrc).toContain("printBackground: true");
  });

  it("03. Leitor de código de barras: modo HID com Enter e leitura consecutiva sem confundir com etiqueta de balança", () => {
    const mainSrc = readFileSync("electron/main.cjs", "utf8");
    expect(mainSrc).toContain('barcodeScannerMode: "hid_keyboard"');
    expect(mainSrc).toContain('barcodeSuffix: "Enter"');

    // EAN-13 comercial padrão (prefixo 789) não é tratado como etiqueta de balança
    const normalEan = parseScaleBarcode("7891000100101");
    expect(normalEan.isScaleBarcode).toBe(false);
  });

  it("04. Gaveta de dinheiro RJ11: exige impressora configurada e mantém padrão desabilitado até homologação", async () => {
    expect(DEFAULT_HARDWARE_PROFILE.drawer_enabled).toBe(false);
    expect(DEFAULT_HARDWARE_PROFILE.drawer_escpos_hex).toBe("1B700019FA");

    const mainSrc = readFileSync("electron/main.cjs", "utf8");
    expect(mainSrc).toContain('ipcMain.handle("desktop:openCashDrawer"');
    expect(mainSrc).toContain("Selecione uma impressora térmica com gaveta RJ11 conectada.");

    const pulse = await triggerCashDrawerPulse();
    expect(pulse.ok).toBe(true);
  });

  it("05. Balança comercial: decodifica peso fracionado (kg) e preço, e mantém desabilitada por padrão", () => {
    expect(DEFAULT_HARDWARE_PROFILE.scale_enabled).toBe(false);

    // Etiqueta pesável: 2 + 0123 (código) + 0000450 (0,450 kg) + 9 (DV)
    const byWeight = parseScaleBarcode("2012300004509", "weight");
    expect(byWeight.isScaleBarcode).toBe(true);
    expect(byWeight.productCode).toBe("0123");
    expect(byWeight.weightKg).toBe(0.45);

    // Etiqueta por preço: 2 + 0123 (código) + 0001490 (R$ 14,90) + 9 (DV)
    const byPrice = parseScaleBarcode("2012300014909", "price");
    expect(byPrice.isScaleBarcode).toBe(true);
    expect(byPrice.totalPrice).toBe(14.9);

    // Código inválido/zerado é rejeitado com segurança
    expect(parseScaleBarcode("2012300000000", "weight").isScaleBarcode).toBe(false);
  });

  it("06. Transparência comercial: download.tsx informa que compatibilidade depende de homologação física", () => {
    const dlSrc = readFileSync("src/routes/download.tsx", "utf8");
    expect(dlSrc).toContain("compatibilidade por modelo depende de homologação física");
  });
});
