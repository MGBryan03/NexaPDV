// Regras puras do módulo fiscal (38.19). O banco é a autoridade
// (migration phase38_10: prepare/apply/configure RPCs); estas funções
// espelham as regras para testes e para a UI apresentar o bloqueio
// honestamente, sem decidir nada sozinhas.
//
// Estado vigente: NENHUM adaptador de provedor real está registrado.
// Emissão comercial permanece BLOQUEADA até existir adaptador validado
// em homologação com provedor real contratado (escolha do Miguel).
// Nada aqui fabrica documento, chave, protocolo, XML, NCM ou CFOP.

export const FISCAL_PROVIDER_CODES = [
  "disabled",
  "focus_nfe",
  "nuvem_fiscal",
  "plugnotas",
] as const;
export type FiscalProviderCode = (typeof FISCAL_PROVIDER_CODES)[number];

export const FISCAL_ENVIRONMENTS = ["disabled", "homologation", "production"] as const;
export type FiscalEnvironment = (typeof FISCAL_ENVIRONMENTS)[number];

/** Status canônicos de fiscal_documents (CHECK no banco, phase38_10). */
export const FISCAL_DOCUMENT_STATUSES = [
  "draft",
  "pending",
  "processing",
  "authorized",
  "rejected",
  "comm_error",
  "cancel_requested",
  "cancelled",
] as const;
export type FiscalDocumentStatus = (typeof FISCAL_DOCUMENT_STATUSES)[number];

/**
 * Transições permitidas — espelho de fiscal_document_transition_allowed()
 * no banco. Replay idempotente (mesmo status) é tratado à parte na RPC.
 * `authorized` só sai para cancel_requested; `cancelled` é terminal;
 * documento rejeitado/erro de comunicação pode ser reenviado (pending)
 * com a MESMA numeração, nunca vira autorizado sem passar pelo provedor.
 */
export const FISCAL_STATUS_TRANSITIONS: Record<FiscalDocumentStatus, FiscalDocumentStatus[]> = {
  draft: ["pending"],
  pending: ["processing", "authorized", "rejected", "comm_error"],
  processing: ["authorized", "rejected", "comm_error"],
  authorized: ["cancel_requested"],
  rejected: ["pending"],
  comm_error: ["pending", "processing", "authorized", "rejected"],
  cancel_requested: ["cancelled", "authorized"],
  cancelled: [],
};

export function isFiscalDocumentStatus(value: unknown): value is FiscalDocumentStatus {
  return (
    typeof value === "string" && (FISCAL_DOCUMENT_STATUSES as readonly string[]).includes(value)
  );
}

export function fiscalTransitionAllowed(from: string, to: string): boolean {
  if (!isFiscalDocumentStatus(from) || !isFiscalDocumentStatus(to)) return false;
  return FISCAL_STATUS_TRANSITIONS[from].includes(to);
}

/**
 * Registro de adaptadores reais implementados e validados.
 * Vazio de propósito (38.19): sem adaptador, a emissão é bloqueada
 * explicitamente — nunca chama endpoint genérico inventado.
 * Ao implementar um provedor real, registrar aqui E marcar
 * fiscal_providers.adapter_registered no banco via migration.
 */
export const FISCAL_ADAPTER_REGISTRY: Readonly<Record<string, { displayName: string }>> = {};

export function fiscalAdapterRegistered(providerCode: string | null | undefined): boolean {
  return Boolean(providerCode) && providerCode! in FISCAL_ADAPTER_REGISTRY;
}

export interface FiscalReadinessInput {
  fiscalEnabled: boolean;
  providerCode: string | null | undefined;
  environment: string | null | undefined;
  emissionEnabled: boolean;
  homologationVerified: boolean;
  productionApproved: boolean;
  adapterRegistered: boolean;
  cnpj?: string | null;
  legalName?: string | null;
  uf?: string | null;
  taxRegime?: string | null;
  ie?: string | null;
  certStatus?: string | null;
  certExpiresAt?: string | null;
  cscConfigured: boolean;
  docModel?: "65" | "55";
  now?: Date;
}

/**
 * Bloqueios objetivos para emissão. Lista vazia = pronto para emitir
 * (só acontece com adaptador real + homologação verificada; produção
 * exige aprovação formal registrada).
 */
export function fiscalEmissionBlockers(input: FiscalReadinessInput): string[] {
  const blockers: string[] = [];
  const docModel = input.docModel ?? "65";
  const now = input.now ?? new Date();

  if (!input.providerCode || input.providerCode === "disabled") {
    blockers.push("Nenhum provedor fiscal selecionado. Emissão fiscal bloqueada.");
  } else if (!input.adapterRegistered || !fiscalAdapterRegistered(input.providerCode)) {
    blockers.push(
      `Adaptador do provedor "${input.providerCode}" não registrado/validado. ` +
        "Emissão fiscal bloqueada até homologação com provedor real.",
    );
  }
  if (!input.environment || input.environment === "disabled") {
    blockers.push("Ambiente fiscal desativado (homologação/produção não selecionado).");
  }
  if (!input.homologationVerified) {
    blockers.push("Homologação com o provedor ainda não verificada e registrada.");
  }
  if (input.environment === "production" && !input.productionApproved) {
    blockers.push("Produção aguarda aprovação formal registrada após homologação.");
  }
  if (!input.emissionEnabled) {
    blockers.push("Emissão não habilitada para o provedor/estabelecimento.");
  }
  if (!input.fiscalEnabled) {
    blockers.push("Módulo fiscal desativado neste estabelecimento.");
  }

  const cleanCnpj = String(input.cnpj || "").replace(/\D/g, "");
  if (cleanCnpj.length !== 14) blockers.push("CNPJ do estabelecimento deve conter 14 dígitos.");
  if (!input.legalName?.trim()) blockers.push("Razão Social do emitente é obrigatória.");
  if (!input.uf || input.uf.trim().length !== 2) {
    blockers.push("UF do estabelecimento deve ser informada (ex: SP, MG, RJ).");
  }
  if (input.taxRegime !== "mei" && !String(input.ie || "").trim()) {
    blockers.push("Inscrição Estadual (IE) obrigatória para este regime tributário.");
  }
  if (input.certStatus !== "valid" && input.certStatus !== "expiring_soon") {
    blockers.push("Certificado Digital A1 válido é obrigatório para assinatura XML.");
  } else if (input.certExpiresAt && new Date(input.certExpiresAt).getTime() <= now.getTime()) {
    blockers.push("Certificado Digital A1 vencido. Emissão bloqueada.");
  }
  if (docModel === "65" && !input.cscConfigured) {
    blockers.push("ID Token e Código CSC da SEFAZ são obrigatórios para emitir NFC-e.");
  }
  return blockers;
}

/** Chave de acesso real tem 44 dígitos; qualquer outra coisa não é documento autorizado. */
export function isValidAccessKey(value: string | null | undefined): boolean {
  return /^\d{44}$/.test(String(value || "").replace(/\s/g, ""));
}
