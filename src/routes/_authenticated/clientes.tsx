import { useMemo, useState } from "react";
import { FeatureGate } from "@/components/FeatureGate";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  UserPlus,
  Search,
  Trophy,
  Cake,
  Wallet,
  Gift,
  ShieldCheck,
  Edit3,
  FileSpreadsheet,
  UserX,
  MapPin,
} from "lucide-react";
import {
  anonymizeCustomerData,
  listCustomersWithStats,
  upsertCustomer,
  type CustomerRecord,
} from "@/services/crm.service";
import { CustomerLedgerModal } from "@/features/crm/CustomerLedgerModal";
import { CouponsSection } from "@/features/crm/CouponsSection";
import { usePermissions } from "@/hooks/usePermissions";
import { PageLoadingSkeleton, PageErrorState } from "@/components/PageFeedback";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  brl,
  errMsg,
  formatPhoneBR,
  maskCpfCnpjInput,
  maskPhoneInput,
  plural,
} from "@/utils/format";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/clientes")({
  head: () => ({ meta: [{ title: "Clientes & Fidelização — NexaPDV" }] }),
  component: () => (
    <FeatureGate module="crm">
      <CustomersCrmPage />
    </FeatureGate>
  ),
});

type CrmTab = "clientes" | "ranking" | "fiado" | "cupons" | "privacidade";

const EMPTY_FORM = {
  id: "",
  full_name: "",
  phone: "",
  email: "",
  document: "",
  birth_date: "",
  address: "",
  neighborhood: "",
  city: "",
  delivery_notes: "",
  preferences: "",
  credit_limit: "0",
  consent_marketing: false,
};

function CustomersCrmPage() {
  const qc = useQueryClient();
  const {
    canSell,
    canViewCosts,
    canConfigureCompany,
    closeCashMode,
    licenseCanWrite,
    isLoading: loadingPerms,
  } = usePermissions();
  // Sensível (limite de fiado, débito/cashback/pontos, cupons,
  // anonimização) = custos/configuração. Caixa mantém consulta,
  // cadastro básico e baixa de fiado (venda), sem mexer em limite.
  const canManageCrmSensitive = canViewCosts || canConfigureCompany;
  const canWriteCrm = licenseCanWrite && (canSell || canManageCrmSensitive);

  const [tab, setTab] = useState<CrmTab>("clientes");
  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [ledgerCustomerId, setLedgerCustomerId] = useState<string | null>(null);
  const [anonymizeTarget, setAnonymizeTarget] = useState<CustomerRecord | null>(null);

  const canAccess = canSell || canViewCosts || canConfigureCompany || closeCashMode !== "none";
  const effectiveTab: CrmTab =
    (tab === "cupons" || tab === "privacidade") && !canManageCrmSensitive ? "clientes" : tab;

  const {
    data: customers = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["crm-customers"],
    queryFn: listCustomersWithStats,
    enabled: canAccess,
  });

  const currentMonth = new Date().getMonth() + 1;

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.full_name.toLowerCase().includes(q) ||
        (c.phone || "").toLowerCase().includes(q) ||
        (c.address || "").toLowerCase().includes(q) ||
        (c.preferences || "").toLowerCase().includes(q),
    );
  }, [customers, search]);

  const rankedCustomers = useMemo(
    () =>
      [...customers]
        .filter((c) => !c.anonymized_at)
        .sort((a, b) => (b.total_spent || 0) - (a.total_spent || 0)),
    [customers],
  );

  const fiadoCustomers = useMemo(
    () =>
      customers
        .filter((c) => c.fiado_balance > 0 || c.credit_limit > 0)
        .sort((a, b) => b.fiado_balance - a.fiado_balance),
    [customers],
  );

  const totalReceivable = useMemo(
    () => customers.reduce((acc, c) => acc + Number(c.fiado_balance || 0), 0),
    [customers],
  );

  const totalCashbackLiability = useMemo(
    () => customers.reduce((acc, c) => acc + Number(c.cashback_balance || 0), 0),
    [customers],
  );

  const birthdayCount = useMemo(
    () =>
      customers.filter((c) => {
        if (!c.birth_date) return false;
        const m = Number(c.birth_date.split("-")[1]);
        return m === currentMonth;
      }).length,
    [customers, currentMonth],
  );

  const activeLedgerCustomer = useMemo(
    () => customers.find((c) => c.id === ledgerCustomerId) || null,
    [customers, ledgerCustomerId],
  );

  function openNewCustomer() {
    setForm(EMPTY_FORM);
    setFormOpen(true);
  }

  function openEditCustomer(c: CustomerRecord) {
    setForm({
      id: c.id,
      full_name: c.full_name,
      phone: c.phone || "",
      email: c.email || "",
      document: c.document || "",
      birth_date: c.birth_date || "",
      address: c.address || "",
      neighborhood: c.neighborhood || "",
      city: c.city || "",
      delivery_notes: c.delivery_notes || "",
      preferences: c.preferences || "",
      credit_limit: String(c.credit_limit || 0),
      consent_marketing: c.consent_marketing,
    });
    setFormOpen(true);
  }

  async function handleSaveCustomer(e: React.FormEvent) {
    e.preventDefault();
    if (!form.full_name.trim()) return void toast.error("Informe o nome completo do cliente.");
    setSaving(true);
    try {
      await upsertCustomer({
        id: form.id || undefined,
        full_name: form.full_name,
        phone: form.phone,
        email: form.email,
        document: form.document,
        birth_date: form.birth_date || null,
        address: form.address,
        neighborhood: form.neighborhood,
        city: form.city,
        delivery_notes: form.delivery_notes,
        preferences: form.preferences,
        // Sem permissão sensível o limite existente é preservado
        // (nunca zerado pelo salvamento do cadastro básico).
        credit_limit: canManageCrmSensitive
          ? Number(form.credit_limit.replace(",", ".") || 0)
          : Number(
              customers.find((c) => c.id === form.id)?.credit_limit ??
                form.credit_limit.replace(",", ".") ??
                0,
            ),
        consent_marketing: form.consent_marketing,
      });
      toast.success(form.id ? "Cadastro atualizado!" : "Cliente cadastrado com sucesso!");
      setFormOpen(false);
      qc.invalidateQueries({ queryKey: ["crm-customers"] });
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleAnonymize(c: CustomerRecord) {
    if (!canManageCrmSensitive || !licenseCanWrite) return;
    try {
      await anonymizeCustomerData(c.id);
      toast.success("Dados pessoais anonimizados conforme política de privacidade.");
      setAnonymizeTarget(null);
      qc.invalidateQueries({ queryKey: ["crm-customers"] });
    } catch (err) {
      toast.error(errMsg(err));
    }
  }

  if (loadingPerms || isLoading) return <PageLoadingSkeleton rows={5} cards={4} />;
  if (isError)
    return (
      <PageErrorState
        title="Erro ao carregar CRM"
        message={errMsg(error)}
        onRetry={() => refetch()}
      />
    );
  return (
    <div className="mx-auto max-w-7xl space-y-5 nexa-animate-in">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Clientes, Fidelização & Fiado
          </h1>
          <p className="text-xs text-muted-foreground sm:text-sm">
            CRM completo com pontos, cashback, cupons, limite de crédito, contas a receber e
            privacidade LGPD
          </p>
        </div>

        <Button onClick={openNewCustomer} disabled={!canWriteCrm} className="font-semibold">
          <UserPlus className="h-4 w-4 mr-1.5" />
          Novo Cliente
        </Button>
      </div>

      {/* 4 Cards Executivos */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border bg-card p-4">
          <div className="text-xs text-muted-foreground">Clientes Cadastrados</div>
          <div className="mt-1 text-2xl font-bold">{customers.length}</div>
        </div>
        <div className="rounded-2xl border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Contas a Receber (Fiado)</span>
            <Wallet className="h-4 w-4 text-rose-500" />
          </div>
          <div className="mt-1 text-2xl font-bold text-rose-500">{brl(totalReceivable)}</div>
        </div>
        <div className="rounded-2xl border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Saldo Cashback Clientes</span>
            <Gift className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-1 text-2xl font-bold text-emerald-500">
            {brl(totalCashbackLiability)}
          </div>
        </div>
        <div className="rounded-2xl border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Aniversariantes do Mês</span>
            <Cake className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-1 text-2xl font-bold text-amber-500">{birthdayCount}</div>
        </div>
      </div>

      {/* Abas de Navegação */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-xl border bg-card p-1 gap-1">
          {[
            { id: "clientes", label: "Cadastro & Fidelidade", visible: true },
            { id: "fiado", label: "Fiado & Contas a Receber", visible: true },
            { id: "ranking", label: "Ranking VIP", visible: true },
            { id: "cupons", label: "Cupons de Desconto", visible: canManageCrmSensitive },
            {
              id: "privacidade",
              label: "Privacidade & LGPD",
              visible: canManageCrmSensitive,
            },
          ]
            .filter((t) => t.visible)
            .map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as CrmTab)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  effectiveTab === t.id
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {t.label}
              </button>
            ))}
        </div>

        {(effectiveTab === "clientes" ||
          effectiveTab === "fiado" ||
          effectiveTab === "privacidade") && (
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar nome, telefone, endereço..."
              className="h-9 pl-9 text-xs"
            />
          </div>
        )}
      </div>

      {/* ABA 1: CADASTRO & FIDELIDADE */}
      {effectiveTab === "clientes" && (
        <div className="rounded-2xl border bg-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-left">Cliente & Preferências</th>
                  <th className="px-4 py-3 text-left">Contato & Entrega</th>
                  <th className="px-4 py-3 text-left">Aniversário</th>
                  <th className="px-4 py-3 text-left">Pontos / Cashback</th>
                  <th className="px-4 py-3 text-left">Fiado / Limite</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filteredCustomers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-10 text-center text-sm text-muted-foreground"
                    >
                      Nenhum cliente encontrado. Clique em <strong>Novo Cliente</strong> para
                      cadastrar.
                    </td>
                  </tr>
                ) : (
                  filteredCustomers.map((c) => {
                    const isBirthdayMonth =
                      c.birth_date && Number(c.birth_date.split("-")[1]) === currentMonth;
                    return (
                      <tr key={c.id} className="hover:bg-muted/25">
                        <td className="px-4 py-3">
                          <div className="font-semibold flex items-center gap-1.5">
                            {c.full_name}
                            {isBirthdayMonth && (
                              <Badge variant="secondary" className="text-[10px] text-amber-500">
                                Aniversariante
                              </Badge>
                            )}
                          </div>
                          {c.preferences && (
                            <div className="text-xs text-muted-foreground">
                              Pref.: {c.preferences}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div>{c.phone ? formatPhoneBR(c.phone) : "Sem telefone"}</div>
                          {c.address && (
                            <div className="text-muted-foreground flex items-center gap-1 mt-0.5">
                              <MapPin className="h-3 w-3 shrink-0" />
                              <span className="truncate max-w-[210px]">{c.address}</span>
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {c.birth_date ? c.birth_date.split("-").reverse().join("/") : "—"}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div className="font-semibold text-blue-500">{c.points_balance} pts</div>
                          <div className="text-emerald-500 font-semibold">
                            {brl(c.cashback_balance)}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div
                            className={`font-bold ${c.fiado_balance > 0 ? "text-rose-500" : "text-muted-foreground"}`}
                          >
                            {brl(c.fiado_balance)}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            Limite: {c.credit_limit > 0 ? brl(c.credit_limit) : "—"}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-8 text-xs"
                            onClick={() => setLedgerCustomerId(c.id)}
                          >
                            <FileSpreadsheet className="h-3.5 w-3.5 mr-1" />
                            Extrato
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-8 text-xs"
                            disabled={!canWriteCrm}
                            onClick={() => openEditCustomer(c)}
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </Button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {/* ABA 2: FIADO & CONTAS A RECEBER */}
      {effectiveTab === "fiado" && (
        <div className="rounded-2xl border bg-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-left">Cliente</th>
                  <th className="px-4 py-3 text-left">Telefone</th>
                  <th className="px-4 py-3 text-left">Limite de Crédito</th>
                  <th className="px-4 py-3 text-left">Saldo Devedor</th>
                  <th className="px-4 py-3 text-left">Crédito Disponível</th>
                  <th className="px-4 py-3 text-right">Recebimento / Extrato</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {fiadoCustomers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-10 text-center text-sm text-muted-foreground"
                    >
                      Nenhuma conta a receber ou limite de crédito configurado.
                    </td>
                  </tr>
                ) : (
                  fiadoCustomers.map((c) => {
                    const available = Math.max(0, c.credit_limit - c.fiado_balance);
                    return (
                      <tr key={c.id}>
                        <td className="px-4 py-3 font-semibold">{c.full_name}</td>
                        <td className="px-4 py-3 text-xs">
                          {c.phone ? formatPhoneBR(c.phone) : "—"}
                        </td>
                        <td className="px-4 py-3 text-xs">{brl(c.credit_limit)}</td>
                        <td className="px-4 py-3 font-bold text-rose-500">
                          {brl(c.fiado_balance)}
                        </td>
                        <td className="px-4 py-3 text-xs text-emerald-500 font-semibold">
                          {brl(available)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button
                            size="sm"
                            className="h-8 text-xs"
                            onClick={() => setLedgerCustomerId(c.id)}
                          >
                            Abrir Extrato / Baixar
                          </Button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ABA 3: RANKING DE CLIENTES */}
      {effectiveTab === "ranking" && (
        <div className="rounded-2xl border bg-card p-5 space-y-3">
          <div className="flex items-center gap-2 text-base font-bold">
            <Trophy className="h-5 w-5 text-amber-500" />
            Ranking de Clientes por Volume de Compras
          </div>
          <div className="divide-y">
            {rankedCustomers.slice(0, 25).map((c, idx) => (
              <div key={c.id} className="flex items-center justify-between py-3 text-sm">
                <div className="flex items-center gap-3">
                  <Badge variant={idx < 3 ? "default" : "secondary"} className="font-mono">
                    #{idx + 1}
                  </Badge>
                  <div>
                    <div className="font-semibold">{c.full_name}</div>
                    <div className="text-xs text-muted-foreground">
                      {plural(c.orders_count || 0, "compra", "compras")} · {c.points_balance} pts ·
                      Cashback {brl(c.cashback_balance)}
                    </div>
                  </div>
                </div>
                <div className="font-bold text-primary">{brl(c.total_spent || 0)}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ABA 4: CUPONS DE DESCONTO */}
      {tab === "cupons" && <CouponsSection />}

      {/* ABA 5: PRIVACIDADE & RETENÇÃO DE DADOS (LGPD) */}
      {effectiveTab === "privacidade" && (
        <div className="rounded-2xl border bg-card p-5 space-y-4">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="h-5 w-5 text-primary shrink-0 mt-0.5" />
            <div>
              <h3 className="text-base font-bold">Governança de Dados & Conformidade LGPD</h3>
              <p className="text-xs text-muted-foreground">
                Controle o consentimento promocional e execute o direito ao esquecimento
                (anonimização definitiva de dados pessoais preservando o histórico fiscal).
              </p>
            </div>
          </div>

          <div className="divide-y border rounded-xl">
            {filteredCustomers.map((c) => (
              <div
                key={c.id}
                className="flex flex-col gap-2 p-3.5 sm:flex-row sm:items-center sm:justify-between text-xs"
              >
                <div>
                  <div className="font-semibold text-sm">{c.full_name}</div>
                  <div className="text-muted-foreground">
                    Marketing/Ofertas:{" "}
                    <strong>{c.consent_marketing ? "Autorizado" : "Não autorizado"}</strong> ·{" "}
                    Status: {c.anonymized_at ? "Anonimizado" : "Cadastro Ativo"}
                  </div>
                </div>
                {!c.anonymized_at && (
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    className="h-8 text-xs"
                    disabled={!licenseCanWrite}
                    onClick={() => setAnonymizeTarget(c)}
                  >
                    <UserX className="h-3.5 w-3.5 mr-1" />
                    Anonimizar Dados (LGPD)
                  </Button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
      {/* Modal Cadastro / Edição de Cliente */}
      <Dialog open={formOpen} onOpenChange={(o) => !saving && setFormOpen(o)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{form.id ? "Editar Cliente" : "Novo Cadastro de Cliente"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveCustomer} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-medium">Nome Completo *</label>
                <Input
                  value={form.full_name}
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className="text-xs font-medium">Telefone / WhatsApp</label>
                <Input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: maskPhoneInput(e.target.value) })}
                  inputMode="tel"
                  placeholder="(11) 99999-9999"
                />
              </div>
              <div>
                <label className="text-xs font-medium">E-mail</label>
                <Input
                  type="email"
                  autoComplete="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>
              <div>
                <label className="text-xs font-medium">Data de Aniversário</label>
                <Input
                  type="date"
                  value={form.birth_date}
                  onChange={(e) => setForm({ ...form, birth_date: e.target.value })}
                />
              </div>
              <div>
                <label className="text-xs font-medium">CPF / CNPJ (opcional)</label>
                <Input
                  value={form.document}
                  onChange={(e) => setForm({ ...form, document: maskCpfCnpjInput(e.target.value) })}
                  inputMode="numeric"
                  placeholder="000.000.000-00"
                />
              </div>
              {canManageCrmSensitive && (
                <div>
                  <label className="text-xs font-medium">Limite de Crédito Fiado (R$)</label>
                  <Input
                    value={form.credit_limit}
                    onChange={(e) => setForm({ ...form, credit_limit: e.target.value })}
                    placeholder="0,00"
                    inputMode="decimal"
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="text-xs font-medium">Endereço de Entrega</label>
                <Input
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder="Rua, número, complemento"
                />
              </div>
              <div>
                <label className="text-xs font-medium">Bairro</label>
                <Input
                  value={form.neighborhood}
                  onChange={(e) => setForm({ ...form, neighborhood: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-medium">
                  Ponto de Referência / Instruções de Entrega
                </label>
                <Input
                  value={form.delivery_notes}
                  onChange={(e) => setForm({ ...form, delivery_notes: e.target.value })}
                />
              </div>
              <div>
                <label className="text-xs font-medium">Preferências de Consumo</label>
                <Input
                  value={form.preferences}
                  onChange={(e) => setForm({ ...form, preferences: e.target.value })}
                  placeholder="Ex: Cerveja gelada, sem cebola..."
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={form.consent_marketing}
                onChange={(e) => setForm({ ...form, consent_marketing: e.target.checked })}
              />
              Cliente autoriza comunicações promocionais, envio de cupons e avisos (LGPD).
            </label>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={saving || !canWriteCrm}>
                {saving ? "Salvando..." : "Salvar Cliente"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(anonymizeTarget)}
        onOpenChange={(open) => !open && setAnonymizeTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Anonimizar dados pessoais (LGPD)?</AlertDialogTitle>
            <AlertDialogDescription>
              Os dados pessoais de "{anonymizeTarget?.full_name}" serão anonimizados de forma
              definitiva, preservando o histórico. Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => anonymizeTarget && handleAnonymize(anonymizeTarget)}>
              Anonimizar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Modal de Extrato Individual & Histórico */}
      <CustomerLedgerModal
        customer={activeLedgerCustomer}
        onClose={() => setLedgerCustomerId(null)}
      />
    </div>
  );
}
