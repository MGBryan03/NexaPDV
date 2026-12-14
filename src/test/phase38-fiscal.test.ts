import { describe, expect, it } from "vitest";
import {
  FISCAL_ADAPTER_REGISTRY,
  FISCAL_DOCUMENT_STATUSES,
  fiscalAdapterRegistered,
  fiscalEmissionBlockers,
  fiscalTransitionAllowed,
  isValidAccessKey,
  type FiscalReadinessInput,
} from "@/lib/fiscal-rules";
import { assertFiscalItemsClassified, validateFiscalReadiness } from "@/services/fiscal.service";

const READY: FiscalReadinessInput = {
  fiscalEnabled: true,
  providerCode: "focus_nfe",
  environment: "homologation",
  emissionEnabled: true,
  homologationVerified: true,
  productionApproved: false,
  adapterRegistered: true,
  cnpj: "12.345.678/0001-90",
  legalName: "EMPRESA TESTE LTDA",
  uf: "SP",
  taxRegime: "simples_nacional",
  ie: "110042490114",
  certStatus: "valid",
  certExpiresAt: "2027-12-31",
  cscConfigured: true,
  docModel: "65",
  now: new Date("2026-12-14T10:00:00Z"),
};

describe("Fase 38.19 — adaptador ausente = bloqueio explícito", () => {
  it("nenhum adaptador real está registrado (módulo bloqueado)", () => {
    expect(Object.keys(FISCAL_ADAPTER_REGISTRY)).toEqual([]);
    expect(fiscalAdapterRegistered("focus_nfe")).toBe(false);
    expect(fiscalAdapterRegistered("disabled")).toBe(false);
    expect(fiscalAdapterRegistered(null)).toBe(false);
  });

  it("mesmo com tudo configurado, sem adaptador no código a emissão é bloqueada", () => {
    const blockers = fiscalEmissionBlockers(READY);
    expect(blockers.some((b) => b.includes("Adaptador"))).toBe(true);
  });

  it("provedor disabled bloqueia com motivo explícito", () => {
    const blockers = fiscalEmissionBlockers({ ...READY, providerCode: "disabled" });
    expect(blockers[0]).toContain("Nenhum provedor fiscal selecionado");
  });

  it("homologação não verificada e produção sem aprovação bloqueiam", () => {
    expect(
      fiscalEmissionBlockers({ ...READY, homologationVerified: false }).some((b) =>
        b.includes("Homologação"),
      ),
    ).toBe(true);
    expect(
      fiscalEmissionBlockers({ ...READY, environment: "production" }).some((b) =>
        b.includes("Produção aguarda aprovação"),
      ),
    ).toBe(true);
  });

  it("CSC ausente bloqueia NFC-e, mas não é exigido para NF-e", () => {
    expect(
      fiscalEmissionBlockers({ ...READY, cscConfigured: false }).some((b) => b.includes("CSC")),
    ).toBe(true);
    expect(
      fiscalEmissionBlockers({ ...READY, cscConfigured: false, docModel: "55" }).some((b) =>
        b.includes("CSC"),
      ),
    ).toBe(false);
  });

  it("certificado vencido bloqueia mesmo com status valid", () => {
    const blockers = fiscalEmissionBlockers({ ...READY, certExpiresAt: "2026-01-01" });
    expect(blockers.some((b) => b.includes("vencido"))).toBe(true);
  });

  it("validateFiscalReadiness espelha os bloqueios (configuração vazia)", () => {
    const issues = validateFiscalReadiness({ provider: "disabled" });
    expect(issues.length).toBeGreaterThan(3);
    expect(issues.some((i) => i.includes("bloqueada"))).toBe(true);
  });
});

describe("Fase 38.19 — máquina de estados fiscal", () => {
  it("status canônicos alinhados com o CHECK do banco", () => {
    expect(FISCAL_DOCUMENT_STATUSES).toEqual([
      "draft",
      "pending",
      "processing",
      "authorized",
      "rejected",
      "comm_error",
      "cancel_requested",
      "cancelled",
    ]);
  });

  it("transições válidas do ciclo de vida", () => {
    expect(fiscalTransitionAllowed("draft", "pending")).toBe(true);
    expect(fiscalTransitionAllowed("pending", "authorized")).toBe(true);
    expect(fiscalTransitionAllowed("pending", "rejected")).toBe(true);
    expect(fiscalTransitionAllowed("processing", "comm_error")).toBe(true);
    expect(fiscalTransitionAllowed("comm_error", "pending")).toBe(true);
    expect(fiscalTransitionAllowed("rejected", "pending")).toBe(true);
    expect(fiscalTransitionAllowed("authorized", "cancel_requested")).toBe(true);
    expect(fiscalTransitionAllowed("cancel_requested", "cancelled")).toBe(true);
    expect(fiscalTransitionAllowed("cancel_requested", "authorized")).toBe(true);
  });

  it("transições inválidas são rejeitadas (sem atalho para autorizado/cancelado)", () => {
    expect(fiscalTransitionAllowed("draft", "authorized")).toBe(false);
    expect(fiscalTransitionAllowed("authorized", "cancelled")).toBe(false);
    expect(fiscalTransitionAllowed("authorized", "pending")).toBe(false);
    expect(fiscalTransitionAllowed("cancelled", "authorized")).toBe(false);
    expect(fiscalTransitionAllowed("cancelled", "pending")).toBe(false);
    expect(fiscalTransitionAllowed("rejected", "authorized")).toBe(false);
    expect(fiscalTransitionAllowed("pending", "cancelled")).toBe(false);
    expect(fiscalTransitionAllowed("qualquer", "authorized")).toBe(false);
    expect(fiscalTransitionAllowed("pending", "status_inventado")).toBe(false);
  });
});

describe("Fase 38.19 — sem fabricação de documento/classificação", () => {
  it("chave de acesso real tem 44 dígitos", () => {
    expect(isValidAccessKey("3".repeat(44))).toBe(true);
    expect(isValidAccessKey("123")).toBe(false);
    expect(isValidAccessKey(null)).toBe(false);
    expect(isValidAccessKey("")).toBe(false);
  });

  it("item sem NCM/CFOP cadastrados bloqueia (nada é presumido)", () => {
    expect(() =>
      assertFiscalItemsClassified([{ name: "Produto X", qty: 1, unit_price: 10, total: 10 }]),
    ).toThrow(/sem classificação fiscal/);
    expect(() => assertFiscalItemsClassified([])).toThrow(/nenhum item/);
    expect(() =>
      assertFiscalItemsClassified([
        { name: "Produto X", ncm: "22021000", cfop: "5102", qty: 1, unit_price: 10, total: 10 },
      ]),
    ).not.toThrow();
  });
});
