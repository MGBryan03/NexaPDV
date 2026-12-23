import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  BUSINESS_SEGMENT_LIST,
  getSegmentDefinition,
  type BusinessSegmentId,
} from "@/config/business-segments";
import { createFileRoute } from "@tanstack/react-router";
import {
  getSaasBillingSettings,
  saveSaasBillingSettings,
  type SaasBillingSettings,
} from "@/services/subscription.service";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  MessageSquare,
  ShieldCheck,
  Search,
  CheckCircle2,
  Eye,
  Building2,
  Layers,
  Megaphone,
  Activity,
  History,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  fetchSuperAdminOverview,
  updateSaasSubscription,
  inspectCompanyWithAudit,
  createSaasAnnouncement,
  toggleAnnouncementActive,
  saveSaasPlan,
  resolveSystemLog,
  type SaasCompanyRow,
  type SubscriptionStatus,
  listPendingSaasInvoices,
  reviewSaasInvoice,
  type InvoiceReviewDecision,
  fetchActiveSaasPlans,
  verifySuperAdminAccess,
  requestSupportAccessSession,
  revokeSupportAccessSession,
  getAdminMfaStatus,
  listRegistrationQueue,
  reviewRegistration,
  ensureDemoCompany,
  resetDemoData,
  viewCompanySnapshot,
  startAdminTotpEnrollment,
  verifyAdminTotpCode,
} from "@/services/superadmin.service";
import { APP_VERSION } from "@/lib/app-version";
import { getProofSignedUrl } from "@/services/registration-payment.service";
import { planCatalogEntry } from "@/lib/commercial-catalog";
import { parseMoneyInput } from "@/lib/money";
import { brl, dateTime, decimalBR, enumLabel } from "@/utils/format";
import { usePermissions } from "@/hooks/usePermissions";
import { PageLoadingSkeleton } from "@/components/PageFeedback";
import { isMeaningfulJustification, JUSTIFICATION_HINT } from "@/lib/justification";
import {
  normalizeSubscriptionStatus,
  resolveLicenseState,
  summarizeLicenseStates,
} from "@/lib/subscription-state";

export const Route = createFileRoute("/_authenticated/superadmin")({
  head: () => ({ meta: [{ title: "Superadmin — NexaPDV" }] }),
  component: SuperAdminPage,
});

type AdminTab =
  | "registrations"
  | "companies"
  | "plans"
  | "billing"
  | "tickets"
  | "announcements"
  | "monitoring"
  | "audit";

// Badge/filtro/contadores/formulário derivam TODOS de
// resolveLicenseState (src/lib/subscription-state), a máquina
// canônica que espelha get_company_license_state no banco. Sem
// fallback local: status fora do enum aparece como desconhecido,
// nunca como "Pendente" na lista e "Ativo" no formulário (print
// 16/12/2026).
const EDITABLE_STATUS_OPTIONS: Array<{ value: SubscriptionStatus; label: string }> = [
  { value: "active", label: "Ativo" },
  { value: "pending_activation", label: "Aguardando ativação" },
  { value: "past_due", label: "Inadimplente" },
  { value: "suspended", label: "Suspenso" },
];

const AUDIT_ACTION_LABELS: Record<string, string> = {
  invoice_approved: "Fatura aprovada",
  invoice_rejected: "Fatura recusada",
  invoice_cancelled: "Fatura cancelada",
  company_updated: "Empresa atualizada",
  plan_updated: "Plano atualizado",
  billing_settings_updated: "Dados de recebimento atualizados",
};
function maskEmail(email: string): string {
  return email.includes("@") ? email.replace(/^(.).*(@.*)$/, "$1•••$2") : email;
}

function SuperAdminPage() {
  const qc = useQueryClient();
  // Self-guard: sem superadmin confirmado no banco, nenhuma query
  // administrativa é montada (nem por URL direta).
  const { isSuperadmin, isLoading: loadingPerms } = usePermissions();
  const [tab, setTab] = useState<AdminTab>("registrations");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const {
    data: overview,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["superadmin-overview"],
    enabled: isSuperadmin,
    queryFn: fetchSuperAdminOverview,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const { data: livePlans } = useQuery({
    queryKey: ["public-saas-plans"],
    enabled: isSuperadmin,
    queryFn: fetchActiveSaasPlans,
    staleTime: 30_000,
  });

  const { data: billingData } = useQuery({
    queryKey: ["saas-billing-settings"],
    enabled: isSuperadmin,
    queryFn: getSaasBillingSettings,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

  const [billingDraft, setBillingDraft] = useState<SaasBillingSettings | null>(null);
  const currentBilling = billingDraft ?? billingData;

  async function handleSaveBilling() {
    if (!currentBilling) return;
    setActionBusy(true);
    try {
      await saveSaasBillingSettings(currentBilling);
      qc.setQueryData(["saas-billing-settings"], currentBilling);
      toast.success("Dados bancários e chave PIX do SaaS salvos com sucesso!");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setActionBusy(false);
    }
  }
  const {
    data: pendingInvoices = [],
    error: pendingInvoicesError,
    refetch: refetchPendingInvoices,
  } = useQuery({
    queryKey: ["superadmin-pending-invoices"],
    enabled: isSuperadmin,
    queryFn: listPendingSaasInvoices,
    staleTime: 30_000,
  });

  const { data: allTickets = [], refetch: refetchAllTickets } = useQuery({
    queryKey: ["superadmin-all-tickets"],
    enabled: isSuperadmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("saas_support_tickets")
        .select("*, companies(name)")
        .order("created_at", { ascending: false });
      if (error) throw new Error(error.message);
      return data || [];
    },
    staleTime: 30_000,
  });

  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  async function handleReplyTicket(ticketId: string, newStatus: "em_andamento" | "resolvido") {
    const replyText = (replyDrafts[ticketId] || "").trim();
    if (!replyText && newStatus === "resolvido") {
      return toast.error("Escreva uma resposta para o cliente antes de finalizar o chamado.");
    }
    setActionBusy(true);
    try {
      const { error } = await supabase
        .from("saas_support_tickets")
        .update({
          admin_reply: replyText || null,
          status: newStatus,
          updated_at: new Date().toISOString(),
        })
        .eq("id", ticketId);

      if (error) throw new Error(error.message);
      toast.success("Resposta enviada ao cliente com sucesso!");
      refetchAllTickets();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setActionBusy(false);
    }
  }

  const [invoiceJustifications, setInvoiceJustifications] = useState<Record<string, string>>({});

  async function handleReviewInvoice(invoiceId: string, decision: InvoiceReviewDecision) {
    const justification = (invoiceJustifications[invoiceId] || "").trim();
    if (!isMeaningfulJustification(justification)) {
      return toast.error(JUSTIFICATION_HINT);
    }
    setActionBusy(true);
    try {
      const result = await reviewSaasInvoice({ invoiceId, decision, justification });
      toast.success(
        decision === "approve"
          ? result.already_paid
            ? "Fatura já estava paga; nada foi estendido de novo."
            : "Pagamento aprovado, fatura baixada e plano atualizado."
          : decision === "reject"
            ? "Pagamento recusado; plano atual mantido."
            : "Fatura cancelada; plano atual mantido.",
      );
      refetchPendingInvoices();
      qc.invalidateQueries({ queryKey: ["superadmin-overview"] });
      qc.invalidateQueries({ queryKey: ["my-subscription-dashboard"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setActionBusy(false);
    }
  }

  const companies = overview?.companies || [];
  const plans = livePlans && livePlans.length > 0 ? livePlans : overview?.plans || [];
  const announcements = overview?.announcements || [];
  const logs = overview?.logs || [];
  const auditsRaw = overview?.audits || [];
  // QA 17/12: pares duplicados no mesmo segundo (trigger + RPC) — exibe um.
  const audits = auditsRaw.filter((au, i) => {
    const key = `${au.action}|${au.admin_email}|${au.justification}|${String(au.created_at).slice(0, 19)}`;
    return (
      auditsRaw.findIndex(
        (x) =>
          `${x.action}|${x.admin_email}|${x.justification}|${String(x.created_at).slice(0, 19)}` ===
          key,
      ) === i
    );
  });

  const stats = useMemo(
    () => summarizeLicenseStates(companies.filter((c) => !c.is_demo)),
    [companies],
  );
  const { data: registrationQueue = [], refetch: refetchQueue } = useQuery({
    queryKey: ["superadmin-registration-queue"],
    enabled: isSuperadmin,
    queryFn: listRegistrationQueue,
    staleTime: 30_000,
  });
  const [reviewJustifications, setReviewJustifications] = useState<Record<string, string>>({});
  const [paymentChecked, setPaymentChecked] = useState<Record<string, boolean>>({});
  const [snapshot, setSnapshot] = useState<Record<string, unknown> | null>(null);

  async function handleReviewRegistration(companyId: string, decision: "approve" | "reject") {
    const justification = (reviewJustifications[companyId] || "").trim();
    if (!isMeaningfulJustification(justification)) return toast.error(JUSTIFICATION_HINT);
    setActionBusy(true);
    try {
      await reviewRegistration({
        companyId,
        decision,
        justification,
        paymentChecked: !!paymentChecked[companyId],
      });
      toast.success(
        decision === "approve"
          ? "Comércio aprovado e liberado!"
          : "Cadastro recusado e registrado.",
      );
      await refetchQueue();
      await qc.invalidateQueries({ queryKey: ["superadmin-overview"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setActionBusy(false);
    }
  }
  async function handleEnterDemo() {
    setActionBusy(true);
    try {
      await ensureDemoCompany();
      localStorage.removeItem("nexapdv_cached_company_id");
      toast.success("Empresa demonstração Enterprise pronta. Abrindo o PDV…");
      window.location.href = "/pdv";
    } catch (e) {
      toast.error((e as Error).message);
      setActionBusy(false);
    }
  }
  async function handleResetDemo() {
    setActionBusy(true);
    try {
      await resetDemoData();
      toast.success("Dados demo restaurados.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setActionBusy(false);
    }
  }
  async function handleViewAs(companyId: string) {
    const justification =
      window.prompt("Justificativa para ver como cliente (somente leitura):") || "";
    if (!isMeaningfulJustification(justification)) return toast.error(JUSTIFICATION_HINT);
    try {
      setSnapshot(await viewCompanySnapshot(companyId, justification));
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  const filteredCompanies = useMemo(() => {
    const term = search.trim().toLowerCase();
    return companies.filter((c) => {
      if (statusFilter !== "all" && resolveLicenseState(c).effective !== statusFilter) return false;
      if (!term) return true;
      return (
        c.name.toLowerCase().includes(term) ||
        c.plan_name.toLowerCase().includes(term) ||
        c.id.toLowerCase().includes(term)
      );
    });
  }, [companies, search, statusFilter]);

  const [selectedCompany, setSelectedCompany] = useState<SaasCompanyRow | null>(null);
  // Rascunho do status bruto: pode ser o valor atual fora das opções
  // editáveis (trialing/desconhecido) para o <select> exibir o estado
  // real em vez da primeira opção ("Ativo").
  const [editStatus, setEditStatus] = useState<string>("active");
  const [editPlan, setEditPlan] = useState("essencial");
  const [editSegment, setEditSegment] = useState<BusinessSegmentId>("general_retail");
  const [editExpiresAt, setEditExpiresAt] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editOwnerName, setEditOwnerName] = useState("");
  const [editOwnerDocument, setEditOwnerDocument] = useState("");
  const [editOwnerPhone, setEditOwnerPhone] = useState("");
  const [editOwnerEmail, setEditOwnerEmail] = useState("");
  const [editContractAddress, setEditContractAddress] = useState("");
  const [justification, setJustification] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [securityCtx, setSecurityCtx] = useState<{
    platform_role: "nexa_admin" | "nexa_support";
    aal: string;
    mfa_verified: boolean;
    mfa_enforced: boolean;
    has_tenant_binding: boolean;
  } | null>(null);
  const [mfaFactorId, setMfaFactorId] = useState<string | null>(null);
  const [mfaEnrollData, setMfaEnrollData] = useState<{
    factorId: string;
    qrCode: string;
    secret: string;
  } | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [showMfaBox, setShowMfaBox] = useState(false);

  const [supportReason, setSupportReason] = useState("");
  const [supportDuration, setSupportDuration] = useState(30);
  const [supportPerms, setSupportPerms] = useState<string[]>([
    "diagnostics",
    "view_pii",
    "view_members",
  ]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const ctx = await verifySuperAdminAccess(true);
        const mfa = await getAdminMfaStatus();
        if (!mounted) return;
        setSecurityCtx(ctx);
        setMfaFactorId(mfa.verifiedTotpFactorId);
      } catch (err) {
        if (mounted) toast.error((err as Error).message);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  async function handleEnableOrVerifyMfa() {
    setActionBusy(true);
    try {
      if (mfaFactorId && !mfaEnrollData) {
        if (!mfaCode.trim())
          return toast.error("Digite o código de 6 dígitos do seu autenticador.");
        await verifyAdminTotpCode(mfaFactorId, mfaCode);
      } else if (mfaEnrollData) {
        if (!mfaCode.trim())
          return toast.error("Digite o código de 6 dígitos gerado pelo aplicativo autenticador.");
        await verifyAdminTotpCode(mfaEnrollData.factorId, mfaCode);
      } else {
        const enrolled = await startAdminTotpEnrollment();
        setMfaEnrollData(enrolled);
        setActionBusy(false);
        return;
      }
      const ctx = await verifySuperAdminAccess(false);
      const mfa = await getAdminMfaStatus();
      setSecurityCtx(ctx);
      setMfaFactorId(mfa.verifiedTotpFactorId);
      setMfaEnrollData(null);
      setMfaCode("");
      setShowMfaBox(false);
      toast.success("Autenticação em dois fatores (AAL2) verificada com sucesso!");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleStartSupportSession() {
    if (!selectedCompany) return;
    setActionBusy(true);
    try {
      await requestSupportAccessSession({
        companyId: selectedCompany.id,
        reason: supportReason,
        permissions: supportPerms,
        durationMinutes: supportDuration,
      });
      toast.success(`Sessão de suporte aberta por ${supportDuration} min e auditada!`);
      setSupportReason("");
      await qc.invalidateQueries({ queryKey: ["superadmin-overview"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleRevokeSupportSession(sessionId: string) {
    setActionBusy(true);
    try {
      await revokeSupportAccessSession(sessionId);
      toast.success("Sessão de suporte encerrada.");
      setInspectedData(null);
      await qc.invalidateQueries({ queryKey: ["superadmin-overview"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setActionBusy(false);
    }
  }

  function toggleSupportPerm(perm: string) {
    setSupportPerms((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm],
    );
  }

  const isPlatformAdmin =
    (securityCtx?.platform_role || overview?.platform_role || "nexa_admin") === "nexa_admin";

  const [inspectedData, setInspectedData] = useState<{
    company: { id?: string; created_at?: string };
    members: Array<{ user_id?: string; role?: string }>;
  } | null>(null);

  function openManageCompany(c: SaasCompanyRow) {
    setSelectedCompany(c);
    setEditStatus(
      normalizeSubscriptionStatus(c.status) ??
        String(c.status ?? "")
          .trim()
          .toLowerCase(),
    );
    setEditPlan(c.plan_code || "essencial");
    setEditSegment(
      (c as SaasCompanyRow & { business_segment?: BusinessSegmentId }).business_segment ||
        "general_retail",
    );
    setEditExpiresAt(c.expires_at ? c.expires_at.slice(0, 10) : "");
    setEditNotes(c.notes || "");
    setEditOwnerName(c.owner_name || "");
    setEditOwnerDocument(c.owner_document || "");
    setEditOwnerPhone(c.owner_phone || "");
    setEditOwnerEmail(c.owner_email || "");
    setEditContractAddress(c.contract_address || "");
    setJustification("");
    setInspectedData(null);

    supabase
      .from("companies")
      .select("business_segment")
      .eq("id", c.id)
      .single()
      .then(({ data: compRow }) => {
        if (compRow?.business_segment) {
          setEditSegment(compRow.business_segment as BusinessSegmentId);
        }
      });
  }

  async function handleSaveCompanyLicense() {
    if (!selectedCompany) return;
    if (
      !normalizeSubscriptionStatus(editStatus) ||
      editStatus !== normalizeSubscriptionStatus(editStatus)
    ) {
      return toast.error(
        `Status atual "${editStatus || "(vazio)"}" está fora do conjunto canônico. ` +
          "Escolha Ativo, Aguardando ativação, Inadimplente ou Suspenso antes de salvar.",
      );
    }
    setActionBusy(true);
    try {
      await updateSaasSubscription({
        companyId: selectedCompany.id,
        status: editStatus as SubscriptionStatus,
        planCode: editPlan,
        expiresAt: editExpiresAt ? `${editExpiresAt}T23:59:59Z` : null,
        notes: editNotes,
        justification,
        ownerName: editOwnerName,
        ownerDocument: editOwnerDocument,
        ownerPhone: editOwnerPhone,
        ownerEmail: editOwnerEmail,
        contractAddress: editContractAddress,
      });
      const segDef = getSegmentDefinition(editSegment);
      // enabled_modules é provisionado pelo plano no banco (downgrade
      // remove, upgrade adiciona); segmento só concede/remove
      // segment_ops, sem apagar módulos do plano.
      const { data: compNow } = await supabase
        .from("companies")
        .select("enabled_modules")
        .eq("id", selectedCompany.id)
        .maybeSingle();
      const currentModules = Array.isArray(compNow?.enabled_modules)
        ? (compNow.enabled_modules as string[])
        : [];
      const nextModules = segDef.defaultModules.includes("segment_ops")
        ? Array.from(new Set([...currentModules, "segment_ops"]))
        : currentModules.filter((m) => m !== "segment_ops" && m !== "operacoes");
      const { error: segError } = await supabase
        .from("companies")
        .update({
          business_segment: segDef.id,
          enabled_modules: nextModules,
        })
        .eq("id", selectedCompany.id);

      if (segError) throw new Error(segError.message);
      toast.success(`Licença de ${selectedCompany.name} atualizada e auditada!`);
      qc.invalidateQueries({ queryKey: ["superadmin-overview"] });
      qc.invalidateQueries({ queryKey: ["my-company-plan-context"] });
      qc.invalidateQueries({ queryKey: ["current-company"] });
      qc.invalidateQueries({ queryKey: ["my-subscription-dashboard"] });
      setSelectedCompany(null);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleInspectCompany() {
    if (!selectedCompany) return;
    setActionBusy(true);
    try {
      const res = await inspectCompanyWithAudit({
        companyId: selectedCompany.id,
        justification,
      });
      setInspectedData(res);
      toast.success("Acesso auditado registrado com sucesso.");
      qc.invalidateQueries({ queryKey: ["superadmin-overview"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setActionBusy(false);
    }
  }

  // Estados de Planos e Comunicados
  // QA 17/12: o formulário nascia com preço antigo (149,90) e features
  // vazias; a fonte é o catálogo comercial (Pro = 159,90).
  const catalogPro = planCatalogEntry("pro");
  const [planCode, setPlanCode] = useState("pro");
  const [planName, setPlanName] = useState(catalogPro?.name ?? "NexaPDV Pro");
  const [planPrice, setPlanPrice] = useState(decimalBR(catalogPro?.monthlyPrice ?? 159.9));
  const [planRegisters, setPlanRegisters] = useState("3");
  const [planUsers, setPlanUsers] = useState("10");
  const [planFiscal, setPlanFiscal] = useState(false);
  const [planSetupFee, setPlanSetupFee] = useState(decimalBR(catalogPro?.setupFee ?? 700));
  const [planSetupLabel, setPlanSetupLabel] = useState("Implantação: R$ 700,00");
  const [planPriceSuffix, setPlanPriceSuffix] = useState("/mês");
  const [planBadge, setPlanBadge] = useState("Principal oferta");
  const [planIdealFor, setPlanIdealFor] = useState("");
  const [planFeaturesText, setPlanFeaturesText] = useState(
    (catalogPro?.highlights ?? []).join("\n"),
  );

  const [annTitle, setAnnTitle] = useState("");
  const [annMessage, setAnnMessage] = useState("");
  const [annSeverity, setAnnSeverity] = useState<"info" | "warning" | "critical">("info");
  const [annTargetCompanyId, setAnnTargetCompanyId] = useState("");

  async function handleSavePlanForm() {
    if (!planCode.trim() || !planName.trim()) return toast.error("Informe código e nome do plano.");
    setActionBusy(true);
    try {
      const featuresArray = planFeaturesText
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);

      await saveSaasPlan({
        code: planCode.trim().toLowerCase(),
        name: planName.trim(),
        monthly_price: parseMoneyInput(planPrice),
        setup_fee: parseMoneyInput(planSetupFee),
        setup_fee_label:
          planSetupLabel.trim() || `Implantação: R$ ${decimalBR(parseMoneyInput(planSetupFee))}`,
        price_suffix: planPriceSuffix.trim() || "/mês",
        badge_label: planBadge.trim() || null,
        ideal_for: planIdealFor.trim() || null,
        features: featuresArray,
        max_registers: Number(planRegisters) || 1,
        max_users: Number(planUsers) || 3,
        fiscal_included: planFiscal,
        active: true,
      });

      toast.success("Plano comercial atualizado em todo o sistema!");
      qc.invalidateQueries({ queryKey: ["superadmin-overview"] });
      qc.invalidateQueries({ queryKey: ["public-saas-plans"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setActionBusy(false);
    }
  }
  async function handlePublishAnnouncement() {
    if (!annTitle.trim() || !annMessage.trim()) {
      return toast.error("Preencha título e mensagem do comunicado.");
    }
    setActionBusy(true);
    try {
      await createSaasAnnouncement({
        title: annTitle.trim(),
        message: annMessage.trim(),
        severity: annSeverity,
        targetCompanyId: annTargetCompanyId || null,
        justification: `Envio de comunicado: ${annTitle.trim()}`,
      });
      toast.success("Comunicado publicado!");
      setAnnTitle("");
      setAnnMessage("");
      qc.invalidateQueries({ queryKey: ["superadmin-overview"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setActionBusy(false);
    }
  }

  const activeSupportSessionForSelected = useMemo(() => {
    if (!selectedCompany) return null;
    return (
      (overview?.support_sessions || []).find(
        (s) =>
          s.company_id === selectedCompany.id &&
          !s.revoked_at &&
          new Date(s.expires_at).getTime() > Date.now(),
      ) || null
    );
  }, [overview?.support_sessions, selectedCompany]);

  // Linha viva da empresa aberta: se a lista refizer a busca, o
  // estado salvo exibido no formulário acompanha a lista; o
  // rascunho (editStatus/editPlan) só muda ao salvar.
  const liveSelectedCompany = selectedCompany
    ? (companies.find((c) => c.id === selectedCompany.id) ?? selectedCompany)
    : null;
  const selectedLicense = liveSelectedCompany ? resolveLicenseState(liveSelectedCompany) : null;
  const licenseDraftDirty = Boolean(
    liveSelectedCompany &&
    (editStatus !== (selectedLicense?.normalizedStatus ?? selectedLicense?.rawStatus) ||
      editPlan !== (liveSelectedCompany.plan_code || "essencial")),
  );

  if (loadingPerms) return <PageLoadingSkeleton rows={5} cards={3} />;
  if (!isSuperadmin) {
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <div className="rounded-xl border bg-card p-6 text-center space-y-2">
          <h1 className="text-xl font-bold">Área restrita à equipe Nexa</h1>
          <p className="text-sm text-muted-foreground">
            Esta tela é exclusiva do superadmin da plataforma.
          </p>
        </div>
      </div>
    );
  }
  if (isLoading) {
    return (
      <div className="p-6 text-sm text-muted-foreground">Carregando Painel Super Admin...</div>
    );
  }

  if (error) {
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
          {(error as Error).message}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-4 md:p-6 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="h-6 w-6 text-emerald-500" />
          <div>
            <h1 className="text-2xl font-bold tracking-tight">NexaPDV — Console da Plataforma</h1>
            <p className="text-xs text-muted-foreground">
              Segregação estrita entre equipe Nexa e estabelecimentos • PII mascarado por padrão
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={isPlatformAdmin ? "default" : "secondary"}>
            {isPlatformAdmin ? "Administrador Nexa" : "Suporte Nexa (Restrito)"}
          </Badge>
          <Badge variant={securityCtx?.mfa_verified ? "default" : "destructive"}>
            {securityCtx?.mfa_verified ? "2FA Verificado (AAL2)" : "Sessão AAL1 (Sem 2FA)"}
          </Badge>
          {!securityCtx?.mfa_verified && (
            <Button size="sm" variant="outline" onClick={() => setShowMfaBox((v) => !v)}>
              {mfaFactorId ? "Verificar 2FA" : "Ativar 2FA"}
            </Button>
          )}
        </div>
      </div>

      {showMfaBox && !securityCtx?.mfa_verified && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 space-y-3 text-xs">
          <div className="font-semibold text-amber-300">
            Autenticação Reforçada do Administrador (TOTP / 2FA)
          </div>
          {mfaEnrollData && (
            <div className="flex flex-wrap items-center gap-4">
              <img
                src={mfaEnrollData.qrCode}
                alt="QR Code 2FA"
                className="h-32 w-32 rounded bg-white p-1"
              />
              <div className="space-y-1">
                <div>
                  Escaneie o QR Code no Google Authenticator / Authy ou use a chave secreta:
                </div>
                <code className="block rounded bg-background px-2 py-1 font-mono text-[11px]">
                  {mfaEnrollData.secret}
                </code>
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {(mfaFactorId || mfaEnrollData) && (
              <Input
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                placeholder="Código 6 dígitos"
                className="w-40 h-8 text-xs"
              />
            )}
            <Button size="sm" disabled={actionBusy} onClick={handleEnableOrVerifyMfa}>
              {mfaFactorId || mfaEnrollData ? "Confirmar Código 2FA" : "Gerar QR Code 2FA"}
            </Button>
          </div>
        </div>
      )}

      {/* 4 KPIs do Topo */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border bg-card p-4">
          <div className="text-xs text-muted-foreground">Empresas cadastradas</div>
          <div className="text-3xl font-bold mt-1">{stats.total}</div>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <div className="text-xs text-muted-foreground">Licenças ativas</div>
          <div className="text-3xl font-bold mt-1 text-emerald-500">{stats.active}</div>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <div className="text-xs text-muted-foreground">Aguardando ativação / pagamento</div>
          <div className="text-3xl font-bold mt-1 text-amber-400">
            {stats.pending + pendingInvoices.length}
          </div>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <div className="text-xs text-muted-foreground">Licenças suspensas / inadimplentes</div>
          <div className="text-3xl font-bold mt-1 text-rose-500">{stats.suspendedOrPastDue}</div>
        </div>
      </div>

      {/* Navegação por Abas */}
      <div className="flex flex-wrap gap-2 border-b pb-3">
        <Button
          size="sm"
          variant={tab === "registrations" ? "default" : "outline"}
          onClick={() => setTab("registrations")}
        >
          Cadastros ({registrationQueue.length})
        </Button>
        <Button
          size="sm"
          variant={tab === "companies" ? "default" : "outline"}
          onClick={() => setTab("companies")}
        >
          <Building2 className="h-4 w-4 mr-1.5" />
          Empresas & Licenças
        </Button>
        <Button
          size="sm"
          variant={tab === "plans" ? "default" : "outline"}
          onClick={() => setTab("plans")}
        >
          <Layers className="h-4 w-4 mr-1.5" />
          Planos ({plans.length})
        </Button>
        <Button
          size="sm"
          variant={tab === "billing" ? "default" : "outline"}
          onClick={() => setTab("billing")}
        >
          Dados Bancários & PIX ({pendingInvoices.length})
        </Button>
        <Button
          size="sm"
          variant={tab === "tickets" ? "default" : "outline"}
          onClick={() => setTab("tickets")}
        >
          <MessageSquare className="h-4 w-4 mr-1.5" />
          Chamados ({allTickets.filter((t) => t.status !== "resolvido").length})
        </Button>
        <Button
          size="sm"
          variant={tab === "announcements" ? "default" : "outline"}
          onClick={() => setTab("announcements")}
        >
          <Megaphone className="h-4 w-4 mr-1.5" />
          Comunicados ({announcements.length})
        </Button>
        <Button
          size="sm"
          variant={tab === "monitoring" ? "default" : "outline"}
          onClick={() => setTab("monitoring")}
        >
          <Activity className="h-4 w-4 mr-1.5" />
          Versões & Erros ({logs.filter((l) => !l.resolved).length})
        </Button>
        <Button
          size="sm"
          variant={tab === "audit" ? "default" : "outline"}
          onClick={() => setTab("audit")}
        >
          <History className="h-4 w-4 mr-1.5" />
          Auditoria ({audits.length})
        </Button>
      </div>

      {tab === "registrations" && (
        <div className="space-y-3 text-xs">
          <div className="rounded-xl border bg-card p-4 space-y-2">
            <div className="font-bold text-sm">NexaPDV Demonstração — Enterprise</div>
            <p className="text-muted-foreground">
              Empresa fictícia sua para mostrar venda, fiado, caixa, estoque acabando e upgrade de
              plano. Fora das métricas reais e sem cobrança.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={actionBusy} onClick={handleEnterDemo}>
                Entrar na demonstração
              </Button>
              <Button size="sm" variant="outline" disabled={actionBusy} onClick={handleResetDemo}>
                Resetar dados demo
              </Button>
            </div>
            <ol className="list-decimal ml-4 text-muted-foreground space-y-1">
              <li>Venda no PDV com comprovante</li>
              <li>Fiado do Cliente Fiado Demonstração (CRM)</li>
              <li>Abertura e fechamento de caixa</li>
              <li>Produto acabando no estoque</li>
              <li>Comparar planos e upgrade</li>
            </ol>
          </div>
          {registrationQueue.length === 0 && (
            <div className="rounded-xl border bg-card p-4 text-muted-foreground">
              Nenhum cadastro aguardando aprovação.
            </div>
          )}
          {registrationQueue.map((r) => (
            <div key={r.company_id} className="rounded-xl border bg-card p-4 space-y-2">
              <div className="flex flex-wrap justify-between gap-2">
                <span className="font-bold text-sm">{r.name}</span>
                <Badge variant="outline">{r.desired_plan_code || r.plan_code || "essencial"}</Badge>
              </div>
              <div className="text-muted-foreground">
                {r.owner_name || "Responsável não informado"} · {r.owner_phone || "sem telefone"} ·{" "}
                {r.owner_email || r.owner_login_email || "sem e-mail"} · origem:{" "}
                {r.signup_source || "site"} · {dateTime(r.created_at)}
              </div>
              <div>
                Implantação {brl(Number(r.setup_fee || 0))}: {r.setup_paid ? "paga" : "não paga"} ·
                Mensalidade {brl(Number(r.monthly_price || 0))}:{" "}
                {r.monthly_paid ? "paga" : "não paga"}
              </div>
              <div>
                Pagamento:{" "}
                {r.payment_state === "awaiting_review"
                  ? "comprovante enviado, aguardando conferência"
                  : r.payment_state === "paid"
                    ? "pago"
                    : r.payment_state === "awaiting_payment"
                      ? "aguardando Pix do cliente"
                      : "sem fatura ainda"}
              </div>
              {(r.invoices || []).map((i) => (
                <div key={i.id} className="text-muted-foreground">
                  Fatura {i.kind} · {brl(Number(i.final_amount))} · {i.status}
                  {i.paid_at ? ` · paga em ${dateTime(i.paid_at)}` : ""}
                  {i.customer_note ? ` · nota: ${i.customer_note}` : ""}
                  {i.proof_storage_path && (
                    <button
                      type="button"
                      className="ml-2 underline"
                      onClick={async () => {
                        try {
                          window.open(await getProofSignedUrl(i.proof_storage_path!), "_blank");
                        } catch (e) {
                          toast.error(e instanceof Error ? e.message : "Erro ao abrir comprovante");
                        }
                      }}
                    >
                      Ver comprovante{i.proof_file_name ? ` (${i.proof_file_name})` : ""}
                    </button>
                  )}
                </div>
              ))}
              {r.payment_state !== "awaiting_review" && r.payment_state !== "paid" && (
                <label className="flex items-center gap-2 text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={!!paymentChecked[r.company_id]}
                    onChange={(e) =>
                      setPaymentChecked((prev) => ({ ...prev, [r.company_id]: e.target.checked }))
                    }
                  />
                  Conferi o pagamento no extrato (aprovar sem comprovante no sistema)
                </label>
              )}
              <Input
                value={reviewJustifications[r.company_id] || ""}
                onChange={(e) =>
                  setReviewJustifications((prev) => ({ ...prev, [r.company_id]: e.target.value }))
                }
                placeholder="Justificativa da decisão (obrigatória)"
                className="h-8 text-xs"
              />
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  disabled={actionBusy}
                  onClick={() => handleReviewRegistration(r.company_id, "approve")}
                >
                  Aprovar e liberar
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={actionBusy}
                  onClick={() => handleReviewRegistration(r.company_id, "reject")}
                >
                  Recusar
                </Button>
                <Button size="sm" variant="ghost" onClick={() => handleViewAs(r.company_id)}>
                  Ver como cliente (somente leitura)
                </Button>
              </div>
            </div>
          ))}
          {snapshot && (
            <pre className="rounded-xl border bg-card p-4 overflow-auto whitespace-pre-wrap">
              {JSON.stringify(snapshot, null, 2)}
            </pre>
          )}
        </div>
      )}

      {/* ABA 1: EMPRESAS & LICENÇAS */}
      {tab === "companies" && (
        <div className="rounded-xl border bg-card divide-y text-xs">
          <div className="p-3 flex flex-wrap gap-2 items-center justify-between">
            <div className="relative w-full sm:w-72">
              <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar estabelecimento ou plano..."
                className="pl-8 h-8 text-xs"
              />
            </div>
            <select
              className="rounded-md border bg-background px-2.5 py-1.5 text-xs"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="all">Todos os status</option>
              <option value="active">Ativo</option>
              <option value="trialing">Em avaliação</option>
              <option value="pending_activation">Aguardando ativação</option>
              <option value="grace_period">Em tolerância</option>
              <option value="expired">Vencido</option>
              <option value="suspended">Suspenso</option>
              <option value="unknown">Status desconhecido</option>
            </select>
          </div>

          {selectedCompany && (
            <div className="p-4 bg-muted/40 space-y-3 border-b">
              <div className="flex items-center justify-between">
                <div className="font-bold text-sm flex flex-wrap items-center gap-2">
                  Administrar Estabelecimento: {selectedCompany.name}
                  {selectedLicense && (
                    <Badge variant={selectedLicense.variant}>{selectedLicense.label}</Badge>
                  )}
                  {licenseDraftDirty && <Badge variant="outline">Alterações não salvas</Badge>}
                </div>
                <Button size="sm" variant="ghost" onClick={() => setSelectedCompany(null)}>
                  Fechar
                </Button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="block mb-1 font-medium">Status da Licença</label>
                  <select
                    className="w-full rounded-md border bg-background px-2.5 py-2 text-xs"
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value)}
                  >
                    {!EDITABLE_STATUS_OPTIONS.some((o) => o.value === editStatus) && (
                      <option value={editStatus} disabled={editStatus !== "trialing"}>
                        {editStatus === "trialing"
                          ? "Em avaliação (atual)"
                          : `Status desconhecido: ${editStatus || "(vazio)"} — escolha um status canônico`}
                      </option>
                    )}
                    {EDITABLE_STATUS_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                  {selectedLicense?.divergence && (
                    <div className="mt-1 text-[11px] text-amber-400">
                      {selectedLicense.divergence}
                    </div>
                  )}
                  {licenseDraftDirty && (
                    <div className="mt-1 text-[11px] text-muted-foreground">
                      Rascunho não salvo: a lista abaixo mostra o estado salvo (
                      {selectedLicense?.label}) até clicar em Salvar.
                    </div>
                  )}
                </div>

                <div>
                  <label className="block mb-1 font-medium">Plano Comercial</label>
                  <select
                    className="w-full rounded-md border bg-background px-2.5 py-2 text-xs"
                    value={editPlan}
                    onChange={(e) => setEditPlan(e.target.value)}
                  >
                    {!plans.some((p) => p.code === editPlan) && (
                      <option value={editPlan}>
                        {editPlan} (plano atual, fora da lista ativa)
                      </option>
                    )}
                    {plans.map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.name} — R$ {decimalBR(p.monthly_price)}/mês
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block mb-1 font-medium">Vencimento da Licença</label>
                  <Input
                    type="date"
                    value={editExpiresAt}
                    onChange={(e) => setEditExpiresAt(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>

                <div>
                  <label className="block mb-1 font-medium">Segmento / Ramo</label>
                  <div>
                    <label className="block mb-1 font-medium">Segmento / Ramo</label>
                    <select
                      className="w-full rounded-md border bg-background px-2.5 py-2 text-xs"
                      value={editSegment}
                      onChange={(e) => setEditSegment(e.target.value as BusinessSegmentId)}
                    >
                      {!BUSINESS_SEGMENT_LIST.some((seg) => seg.id === editSegment) && (
                        <option value={editSegment}>{editSegment} (segmento atual)</option>
                      )}
                      {BUSINESS_SEGMENT_LIST.map((seg) => (
                        <option key={seg.id} value={seg.id}>
                          {seg.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div>
                <div className="rounded-lg border bg-background/60 p-3 space-y-2.5">
                  <div className="font-semibold text-xs">Ficha Contratual do Responsável</div>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className="block mb-1 font-medium">Nome Completo do Responsável</label>
                      <Input
                        value={editOwnerName}
                        onChange={(e) => setEditOwnerName(e.target.value)}
                        placeholder="Ex: João da Silva"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block mb-1 font-medium">CPF ou CNPJ</label>
                      <Input
                        value={editOwnerDocument}
                        onChange={(e) => setEditOwnerDocument(e.target.value)}
                        placeholder="000.000.000-00 ou 00.000.000/0001-00"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block mb-1 font-medium">WhatsApp / Telefone</label>
                      <Input
                        value={editOwnerPhone}
                        onChange={(e) => setEditOwnerPhone(e.target.value)}
                        placeholder="(11) 99999-9999"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block mb-1 font-medium">
                        E-mail de Contrato / Cobrança
                      </label>
                      <Input
                        value={editOwnerEmail}
                        onChange={(e) => setEditOwnerEmail(e.target.value)}
                        placeholder="cliente@empresa.com.br"
                        className="h-8 text-xs"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">Endereço Comercial Completo</label>
                    <Input
                      value={editContractAddress}
                      onChange={(e) => setEditContractAddress(e.target.value)}
                      placeholder="Rua, Número, Bairro, Cidade - UF, CEP"
                      className="h-8 text-xs"
                    />
                  </div>
                </div>
                <label className="block mb-1 font-medium">
                  Observações Internas (Suporte / Cobrança)
                </label>
                <Input
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Ex: Pagamento via PIX confirmado até dia 10..."
                  className="h-9 text-xs"
                />
              </div>

              <div>
                <label className="block mb-1 font-bold text-amber-400">
                  Justificativa Obrigatória para Auditoria (mín. 10/15 caracteres)
                </label>
                <Input
                  value={justification}
                  onChange={(e) => setJustification(e.target.value)}
                  placeholder="Ex: Ativação de licença após confirmação de pagamento do plano Pro..."
                  className="h-9 text-xs"
                />
              </div>

              <div className="rounded-lg border border-sky-500/30 bg-sky-500/5 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-xs text-sky-300">
                    Sessão de Suporte Temporária & Escopada (Minimização PII)
                  </div>
                  {activeSupportSessionForSelected ? (
                    <div className="flex items-center gap-2">
                      <Badge variant="default">
                        Ativa até{" "}
                        {new Date(activeSupportSessionForSelected.expires_at).toLocaleTimeString(
                          "pt-BR",
                        )}
                      </Badge>
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={actionBusy}
                        onClick={() =>
                          handleRevokeSupportSession(activeSupportSessionForSelected.id)
                        }
                      >
                        Encerrar Sessão
                      </Button>
                    </div>
                  ) : (
                    <Badge variant="outline">Dados Pessoais Protegidos (Mascarados)</Badge>
                  )}
                </div>

                {!activeSupportSessionForSelected && (
                  <div className="space-y-2">
                    <div className="grid gap-2 sm:grid-cols-3">
                      <Input
                        value={supportReason}
                        onChange={(e) => setSupportReason(e.target.value)}
                        placeholder="Motivo do suporte (mín. 15 chars, ex: Chamado #402)..."
                        className="sm:col-span-2 h-8 text-xs"
                      />
                      <select
                        className="rounded-md border bg-background px-2.5 py-1.5 text-xs"
                        value={supportDuration}
                        onChange={(e) => setSupportDuration(Number(e.target.value))}
                      >
                        <option value={15}>Prazo: 15 minutos</option>
                        <option value={30}>Prazo: 30 minutos</option>
                        <option value={60}>Prazo: 60 minutos</option>
                        <option value={120}>Prazo: 120 minutos</option>
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-[11px]">
                      {[
                        { id: "diagnostics", label: "Diagnóstico técnico" },
                        { id: "view_pii", label: "Visualizar PII/Contrato" },
                        { id: "view_members", label: "Listar equipe" },
                        { id: "billing_support", label: "Suporte financeiro" },
                      ].map((perm) => (
                        <label key={perm.id} className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={supportPerms.includes(perm.id)}
                            onChange={() => toggleSupportPerm(perm.id)}
                          />
                          <span>{perm.label}</span>
                        </label>
                      ))}
                    </div>

                    <Button
                      size="sm"
                      variant="outline"
                      disabled={actionBusy}
                      onClick={handleStartSupportSession}
                    >
                      Iniciar Acesso Temporário Auditado
                    </Button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isPlatformAdmin ? (
                  <Button size="sm" disabled={actionBusy} onClick={handleSaveCompanyLicense}>
                    <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
                    Salvar Licença & Registrar Auditoria
                  </Button>
                ) : (
                  <span className="text-[11px] text-amber-400">
                    Perfil Suporte Nexa: alterações de plano/suspensão restritas ao Administrador
                    Nexa
                  </span>
                )}
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={actionBusy || !activeSupportSessionForSelected}
                  onClick={handleInspectCompany}
                >
                  <Eye className="h-3.5 w-3.5 mr-1.5" />
                  Inspecionar Dados do Cliente (Requer Sessão Ativa)
                </Button>
              </div>

              {inspectedData && (
                <div className="rounded-lg border bg-background p-3 space-y-1 text-[11px]">
                  <div>
                    Empresa criada em:{" "}
                    {inspectedData.company?.created_at
                      ? dateTime(inspectedData.company.created_at)
                      : "—"}
                  </div>
                  <div>Membros vinculados: {inspectedData.members?.length || 0}</div>
                  {inspectedData.members?.map((m, i) => (
                    <div key={i} className="text-muted-foreground">
                      • Membro {i + 1} — Cargo: {enumLabel(m.role)}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {filteredCompanies.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">Nenhuma empresa encontrada.</div>
          ) : (
            filteredCompanies.map((c) => {
              const license = resolveLicenseState(c);
              return (
                <div key={c.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-bold text-sm flex items-center gap-2">
                      {c.name}
                      <Badge variant={license.variant}>{license.label}</Badge>
                    </div>
                    <div className="text-muted-foreground mt-0.5">
                      Plano: <strong>{c.plan_name}</strong> • Usuários: {c.members_count} • Vendas:{" "}
                      {c.sales_count} • Versão: {c.app_version}
                      {(c.owner_name || c.owner_phone || c.owner_document) && (
                        <div className="text-muted-foreground mt-0.5">
                          Responsável: <strong>{c.owner_name || "Não informado"}</strong>
                          {c.owner_document ? ` • Doc: ${c.owner_document}` : ""}
                          {c.owner_phone ? ` • Tel: ${c.owner_phone}` : ""}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="outline" onClick={() => openManageCompany(c)}>
                      <Eye className="h-3.5 w-3.5 mr-1.5" />
                      Gerenciar / Auditar
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
      {/* ABA 2: PLANOS COMERCIAIS */}
      {tab === "plans" && (
        <div className="space-y-4 text-xs">
          <div className="rounded-xl border bg-card p-4 space-y-3">
            <div className="font-bold text-sm">
              Criar / Editar Plano Comercial (Sincronizado com Site e Assinaturas)
            </div>
            <div className="grid gap-3 sm:grid-cols-5">
              <div>
                <label className="block mb-1 text-muted-foreground">Código</label>
                <Input
                  value={planCode}
                  onChange={(e) => setPlanCode(e.target.value)}
                  placeholder="ex: pro"
                  className="h-9 text-xs"
                />
              </div>
              <div>
                <label className="block mb-1 text-muted-foreground">Nome do Plano</label>
                <Input
                  value={planName}
                  onChange={(e) => setPlanName(e.target.value)}
                  placeholder="ex: NexaPDV Pro"
                  className="h-9 text-xs"
                />
              </div>
              <div>
                <label className="block mb-1 text-muted-foreground">Mensalidade (R$)</label>
                <Input
                  inputMode="decimal"
                  value={planPrice}
                  onChange={(e) => setPlanPrice(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div>
                <label className="block mb-1 text-muted-foreground">Implantação (R$)</label>
                <Input
                  inputMode="decimal"
                  value={planSetupFee}
                  onChange={(e) => setPlanSetupFee(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div>
                <label className="block mb-1 text-muted-foreground">
                  Selo (ex: Principal oferta)
                </label>
                <Input
                  value={planBadge}
                  onChange={(e) => setPlanBadge(e.target.value)}
                  placeholder="Opcional"
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              <div>
                <label className="block mb-1 text-muted-foreground">Texto Implantação</label>
                <Input
                  value={planSetupLabel}
                  onChange={(e) => setPlanSetupLabel(e.target.value)}
                  placeholder="Implantação: R$ 700,00"
                  className="h-9 text-xs"
                />
              </div>
              <div>
                <label className="block mb-1 text-muted-foreground">Sufixo Preço</label>
                <Input
                  value={planPriceSuffix}
                  onChange={(e) => setPlanPriceSuffix(e.target.value)}
                  placeholder="/mês"
                  className="h-9 text-xs"
                />
              </div>
              <div>
                <label className="block mb-1 text-muted-foreground">Máx. Caixas</label>
                <Input
                  type="number"
                  value={planRegisters}
                  onChange={(e) => setPlanRegisters(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div>
                <label className="block mb-1 text-muted-foreground">Máx. Usuários</label>
                <Input
                  type="number"
                  value={planUsers}
                  onChange={(e) => setPlanUsers(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block mb-1 text-muted-foreground">
                Frase Ideal Para (rodapé do card)
              </label>
              <Input
                value={planIdealFor}
                onChange={(e) => setPlanIdealFor(e.target.value)}
                placeholder="Ideal para estabelecimentos..."
                className="h-9 text-xs"
              />
            </div>

            <div>
              <label className="block mb-1 text-muted-foreground">
                Funcionalidades do Plano (1 item por linha)
              </label>
              <textarea
                rows={6}
                value={planFeaturesText}
                onChange={(e) => setPlanFeaturesText(e.target.value)}
                placeholder={
                  "1 terminal de caixa\nFrente de caixa completa\nCadastro de produtos..."
                }
                className="w-full rounded-md border bg-background p-2.5 text-xs font-mono"
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={false} disabled readOnly />
                Módulo Fiscal (NFC-e / NF-e): em homologação, fora de todos os planos
              </label>
              <Button size="sm" disabled={actionBusy} onClick={handleSavePlanForm}>
                Salvar Plano e Sincronizar
              </Button>
            </div>
          </div>

          <div className="rounded-xl border bg-card divide-y">
            {plans.map((p) => (
              <div key={p.id} className="p-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-sm flex items-center gap-2">
                    {p.name} ({p.code})
                    {p.badge_label && <Badge variant="secondary">{p.badge_label}</Badge>}
                  </div>
                  <div className="text-muted-foreground">
                    {brl(Number(p.monthly_price))}
                    {p.price_suffix || "/mês"} •{" "}
                    {p.setup_fee_label || `Implantação: ${brl(Number(p.setup_fee || 0))}`} •{" "}
                    {Array.isArray(p.features) ? `${p.features.length} funções` : ""} • Fiscal:{" "}
                    {p.fiscal_included ? "Sim" : "Não"}
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setPlanCode(p.code);
                    setPlanName(p.name);
                    setPlanPrice(decimalBR(p.monthly_price));
                    setPlanSetupFee(decimalBR(p.setup_fee ?? 0));
                    setPlanSetupLabel(
                      p.setup_fee_label || `Implantação: ${brl(Number(p.setup_fee || 0))}`,
                    );
                    setPlanPriceSuffix(p.price_suffix || "/mês");
                    setPlanBadge(p.badge_label || "");
                    setPlanIdealFor(p.ideal_for || "");
                    setPlanFeaturesText(Array.isArray(p.features) ? p.features.join("\n") : "");
                    setPlanRegisters(String(p.max_registers));
                    setPlanUsers(String(p.max_users));
                    setPlanFiscal(p.fiscal_included);
                  }}
                >
                  Editar
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}
      {/* ABA: DADOS BANCÁRIOS & CHAVE PIX DO SAAS */}
      {tab === "billing" && currentBilling && (
        <div className="space-y-4 text-xs">
          {/* Fila de Pagamentos Aguardando Aprovação */}
          <div className="rounded-xl border bg-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-bold text-sm">Pagamentos Aguardando Aprovação</div>
                <div className="text-muted-foreground">
                  Confira o recebimento no seu banco antes de liberar o plano da empresa.
                </div>
              </div>
              <Badge variant="outline">{pendingInvoices.length} aguardando</Badge>
            </div>

            {pendingInvoicesError ? (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-destructive">
                Erro ao carregar a fila de pagamentos: {(pendingInvoicesError as Error).message}. A
                fila não está vazia — tente novamente.
              </div>
            ) : pendingInvoices.length === 0 ? (
              <div className="text-muted-foreground py-2">
                Nenhum pagamento pendente no momento.
              </div>
            ) : (
              <div className="divide-y rounded-lg border">
                {pendingInvoices.map((inv) => (
                  <div key={inv.id} className="p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="font-bold text-sm">
                          {inv.company_name} —{" "}
                          <span className="uppercase">{inv.current_plan_code || "sem plano"}</span>
                          {" → "}
                          <span className="uppercase">{inv.plan_code}</span>
                          {inv.kind ? ` (${enumLabel(inv.kind)})` : ""}
                          {inv.status === "overdue" ? " • VENCIDA" : ""}
                        </div>
                        <div className="text-muted-foreground">
                          Valor:{" "}
                          <strong className="text-emerald-500">
                            {brl(Number(inv.final_amount))}
                          </strong>{" "}
                          • Ciclo:{" "}
                          {inv.billing_cycle === "yearly" ? "Anual (total do ano)" : "Mensal"} •
                          Método: {inv.payment_method.toUpperCase()}
                          {inv.coupon_code ? ` • Cupom: ${inv.coupon_code}` : ""} • Gerado em:{" "}
                          {new Date(inv.created_at).toLocaleString("pt-BR")} • Vencimento da fatura:{" "}
                          {new Date(inv.due_date).toLocaleDateString("pt-BR")}
                          {inv.subscription_expires_at
                            ? ` • Licença atual até: ${new Date(inv.subscription_expires_at).toLocaleDateString("pt-BR")}`
                            : ""}
                        </div>
                        {inv.customer_note && (
                          <div className="text-muted-foreground">
                            Comprovante/observação do cliente: {inv.customer_note}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Input
                        value={invoiceJustifications[inv.id] || ""}
                        onChange={(e) =>
                          setInvoiceJustifications((prev) => ({
                            ...prev,
                            [inv.id]: e.target.value,
                          }))
                        }
                        placeholder="Justificativa obrigatória (mín. 10 caracteres): ex. Pix conferido no extrato"
                        className="h-9 text-xs flex-1 min-w-64"
                      />
                      <Button
                        size="sm"
                        disabled={actionBusy}
                        onClick={() => handleReviewInvoice(inv.id, "approve")}
                      >
                        Confirmar Recebimento e Liberar
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={actionBusy}
                        onClick={() => handleReviewInvoice(inv.id, "reject")}
                      >
                        Recusar
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={actionBusy}
                        onClick={() => handleReviewInvoice(inv.id, "cancel")}
                      >
                        Cancelar fatura
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Formulário de Conta de Recebimento do NexaPDV */}
          <div className="rounded-xl border bg-card p-5 space-y-4">
            <div className="font-bold text-sm">Conta de Recebimento do NexaPDV (PIX & Gateway)</div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block mb-1 font-medium">
                  Nome do Titular / Empresa Recebedora
                </label>
                <Input
                  value={currentBilling.receiver_name}
                  onChange={(e) =>
                    setBillingDraft({ ...currentBilling, receiver_name: e.target.value })
                  }
                  placeholder="Ex: NEXAPDV TECNOLOGIA LTDA"
                  className="h-9 text-xs"
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">Cidade do Recebedor (sem acentos)</label>
                <Input
                  value={currentBilling.receiver_city}
                  onChange={(e) =>
                    setBillingDraft({
                      ...currentBilling,
                      receiver_city: e.target.value
                        .normalize("NFD")
                        .replace(/[\u0300-\u036f]/g, "")
                        .toUpperCase(),
                    })
                  }
                  placeholder="Ex: SAO PAULO"
                  className="h-9 text-xs"
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">Banco / Instituição</label>
                <Input
                  value={currentBilling.bank_name}
                  onChange={(e) =>
                    setBillingDraft({ ...currentBilling, bank_name: e.target.value })
                  }
                  placeholder="Ex: Nubank, Inter, Itaú, Mercado Pago..."
                  className="h-9 text-xs"
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">Tipo da Chave PIX</label>
                <select
                  className="w-full rounded-md border bg-background px-2.5 py-2 text-xs"
                  value={currentBilling.pix_key_type}
                  onChange={(e) =>
                    setBillingDraft({ ...currentBilling, pix_key_type: e.target.value })
                  }
                >
                  <option value="cnpj">CNPJ</option>
                  <option value="cpf">CPF</option>
                  <option value="email">E-mail</option>
                  <option value="phone">Celular (+55...)</option>
                  <option value="random">Chave Aleatória (EVP)</option>
                </select>
              </div>
              <div>
                <label className="block mb-1 font-medium">Chave PIX Oficial</label>
                <Input
                  value={currentBilling.pix_key}
                  onChange={(e) => setBillingDraft({ ...currentBilling, pix_key: e.target.value })}
                  placeholder="Cole sua chave PIX aqui..."
                  className="h-9 text-xs"
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">WhatsApp de Suporte / Comprovantes</label>
                <Input
                  value={currentBilling.support_whatsapp}
                  onChange={(e) =>
                    setBillingDraft({ ...currentBilling, support_whatsapp: e.target.value })
                  }
                  placeholder="Ex: 5511999999999"
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <Button size="sm" disabled={actionBusy} onClick={handleSaveBilling}>
              Salvar Dados Bancários & PIX
            </Button>
          </div>
        </div>
      )}
      {/* ABA: CHAMADOS DE SUPORTE DOS CLIENTES */}
      {tab === "tickets" && (
        <div className="space-y-4 text-xs">
          <div className="rounded-xl border bg-card p-4 flex items-center justify-between">
            <div>
              <div className="font-bold text-sm">
                Central de Atendimento ao Cliente (SuperAdmin)
              </div>
              <div className="text-muted-foreground">
                Visualize de qual estabelecimento veio cada chamado e envie sua resposta oficial.
              </div>
            </div>
            <Badge variant="outline">
              {allTickets.filter((t) => t.status !== "resolvido").length} em aberto
            </Badge>
          </div>

          {allTickets.length === 0 ? (
            <div className="rounded-xl border bg-card p-6 text-center text-muted-foreground">
              Nenhum chamado aberto pelos clientes até o momento.
            </div>
          ) : (
            <div className="space-y-3">
              {allTickets.map((t) => (
                <div key={t.id} className="rounded-xl border bg-card p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline" className="border-emerald-500/40 text-emerald-500">
                          {t.companies?.name || "Empresa"}
                        </Badge>
                        <Badge variant="secondary">{t.category}</Badge>
                        <Badge variant={t.status === "resolvido" ? "default" : "destructive"}>
                          {enumLabel(t.status)}
                        </Badge>
                      </div>
                      <div className="font-bold text-sm pt-1">{t.subject}</div>
                      <div className="text-[11px] text-muted-foreground">
                        Enviado por: <strong>{t.user_email}</strong> •{" "}
                        {new Date(t.created_at).toLocaleString("pt-BR")}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-lg bg-muted/40 border p-3 text-xs leading-relaxed">
                    {t.description}
                  </div>

                  <div className="space-y-2 pt-1">
                    <label className="block font-medium text-muted-foreground">
                      Resposta do Suporte NexaPDV (visível para o cliente)
                    </label>
                    <textarea
                      rows={2}
                      value={replyDrafts[t.id] ?? t.admin_reply ?? ""}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({ ...prev, [t.id]: e.target.value }))
                      }
                      placeholder="Escreva a solução ou orientação para o estabelecimento..."
                      className="w-full rounded-md border bg-background p-2.5 text-xs"
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        disabled={actionBusy}
                        onClick={() => handleReplyTicket(t.id, "resolvido")}
                      >
                        Enviar Resposta & Marcar Resolvido
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={actionBusy}
                        onClick={() => handleReplyTicket(t.id, "em_andamento")}
                      >
                        Salvar como Em Andamento
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {/* ABA 3: COMUNICADOS & SUPORTE */}
      {tab === "announcements" && (
        <div className="space-y-4 text-xs">
          <div className="rounded-xl border bg-card p-4 space-y-3">
            <div className="font-bold text-sm">Enviar Comunicado aos Clientes</div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Input
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder="Título do comunicado..."
                className="h-9 text-xs"
              />
              <select
                className="rounded-md border bg-background px-2.5 py-2 text-xs"
                value={annSeverity}
                onChange={(e) => setAnnSeverity(e.target.value as "info" | "warning" | "critical")}
              >
                <option value="info">Informativo (Atualização)</option>
                <option value="warning">Aviso Importante</option>
                <option value="critical">Urgente / Manutenção</option>
              </select>
              <select
                className="rounded-md border bg-background px-2.5 py-2 text-xs"
                value={annTargetCompanyId}
                onChange={(e) => setAnnTargetCompanyId(e.target.value)}
              >
                <option value="">Todas as empresas (Global)</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <Input
              value={annMessage}
              onChange={(e) => setAnnMessage(e.target.value)}
              placeholder="Mensagem detalhada para aparecer no painel do cliente..."
              className="h-9 text-xs"
            />
            <Button size="sm" disabled={actionBusy} onClick={handlePublishAnnouncement}>
              Publicar Comunicado
            </Button>
          </div>

          <div className="rounded-xl border bg-card divide-y">
            {announcements.length === 0 ? (
              <div className="p-4 text-muted-foreground">Nenhum comunicado publicado.</div>
            ) : (
              announcements.map((a) => (
                <div key={a.id} className="p-4 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-bold flex items-center gap-2">
                      {a.title}
                      <Badge variant={a.active ? "default" : "secondary"}>
                        {a.active ? "Ativo" : "Encerrado"}
                      </Badge>
                    </div>
                    <div className="text-muted-foreground mt-0.5">{a.message}</div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      await toggleAnnouncementActive(a.id, !a.active);
                      qc.invalidateQueries({ queryKey: ["superadmin-overview"] });
                    }}
                  >
                    {a.active ? "Desativar" : "Reativar"}
                  </Button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ABA 4: MONITORAMENTO DE VERSÕES & ERROS */}
      {tab === "monitoring" && (
        <div className="rounded-xl border bg-card divide-y text-xs">
          {logs.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              Nenhum erro registrado pelos terminais até o momento. Versão atual do sistema:{" "}
              <strong>v{APP_VERSION}</strong>.
            </div>
          ) : (
            logs.map((l) => (
              <div key={l.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-bold flex items-center gap-2">
                    {l.title}
                    <Badge variant={l.resolved ? "secondary" : "destructive"}>
                      {l.resolved ? "Resolvido" : l.log_type.toUpperCase()}
                    </Badge>
                    <span className="font-mono text-muted-foreground">{l.app_version}</span>
                  </div>
                  {l.details && <div className="text-muted-foreground mt-1">{l.details}</div>}
                  <div className="text-[11px] text-muted-foreground mt-0.5">
                    {new Date(l.created_at).toLocaleString("pt-BR")}
                  </div>
                </div>
                {!l.resolved && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      await resolveSystemLog(l.id);
                      toast.success("Ocorrência marcada como resolvida.");
                      qc.invalidateQueries({ queryKey: ["superadmin-overview"] });
                    }}
                  >
                    Marcar Resolvido
                  </Button>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* ABA 5: LOG DE AUDITORIA IMUTÁVEL */}
      {tab === "audit" && (
        <div className="rounded-xl border bg-card divide-y text-xs">
          {audits.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              Nenhuma ação administrativa registrada ainda.
            </div>
          ) : (
            audits.map((au) => (
              <div key={au.id} className="p-4 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold">
                    {AUDIT_ACTION_LABELS[au.action] || au.action} —{" "}
                    <span className="text-primary">{maskEmail(au.admin_email)}</span>
                  </div>
                  <span className="text-[11px] text-muted-foreground">
                    {new Date(au.created_at).toLocaleString("pt-BR")}
                  </span>
                </div>
                <div className="text-muted-foreground">
                  <strong>Justificativa:</strong> {au.justification}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
