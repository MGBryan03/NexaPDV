import { PageLoadingSkeleton } from "@/components/PageFeedback";
import { PaymentModal, type AdvancedPaymentConfirmPayload } from "@/features/pdv/PaymentModal";
import { FeatureGate } from "@/components/FeatureGate";
import {
  WeightPromptModal,
  VariantSelectorModal,
  type WeightedProduct,
} from "@/features/pdv/CatalogSelectorsModal";
import { ReceiptPreviewModal } from "@/features/pdv/ReceiptPreviewModal";
import { ReceiptSettingsModal } from "@/features/pdv/ReceiptSettingsModal";
import {
  fetchAllProductBarcodes,
  fetchAllProductVariants,
  type ProductVariant,
} from "@/repositories/catalog.repository";
import {
  DEFAULT_RECEIPT_SETTINGS,
  fetchReceiptSettings,
  registerReceiptPrint,
  type ReceiptSettings,
} from "@/repositories/receipt.repository";
import { executeReceiptPrint, type PrintableReceiptPayload } from "@/services/receipt.service";
import { checkoutSaleV2 } from "@/services/payments.service";
import { availableStock } from "@/lib/stock-rules";
import {
  clearCheckoutOperation,
  ensureCheckoutOperation,
  markCheckoutAttempted,
  restoreCheckoutOperation,
  saleFingerprint,
} from "@/lib/checkout-operation";
import {
  cacheOwnCashSession,
  enqueueOfflineSale,
  getCachedOfflineCatalog,
  getCachedOwnCashSession,
  getOfflineEngineInfo,
  listOfflineQueue,
  updateOfflineCatalogCache,
  validateOfflineAllowance,
  type CachedCashSession,
  type OfflineCachedCatalog,
  type OfflineQueueItem,
} from "@/services/offline-sync.service";
import {
  committedOfflineQuantities,
  offlineLocalStockLimit,
  sanitizeReservedStockBuffer,
} from "@/lib/offline-rules";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Minus,
  Plus,
  Trash2,
  ScanBarcode,
  Shield,
  Star,
  Flame,
  PauseCircle,
  PlayCircle,
  Maximize2,
  Minimize2,
  Keyboard,
  Scale,
  Printer,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { FileCheck2 } from "lucide-react";
import { getCurrentCompanyId } from "@/integrations/supabase/client";
import {
  getFiscalSettings,
  issueFiscalFromSale,
  printFiscalDanfe,
} from "@/services/fiscal.service";
import { productsQuery, ownOpenSessionQuery, otherOpenSessionsQuery } from "@/lib/data";
import { usePermissions } from "@/hooks/usePermissions";
import { usePdvWorkspace } from "@/hooks/usePdvWorkspace";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { SuspendedSalesModal, ShortcutsModal } from "@/features/pdv/PdvWorkspaceModals";
import {
  addProductToCart,
  calculateCartTotals,
  cartItemKey,
  updateCartItemQty,
} from "@/services/pdv.service";
import { brl, errMsg, percentBR } from "@/utils/format";
import type { PaymentMethod } from "@/types/database";

export const Route = createFileRoute("/_authenticated/pdv")({
  head: () => ({
    meta: [
      { title: "Ponto de Venda — NexaPDV" },
      { name: "description", content: "Frente de caixa." },
    ],
  }),
  component: () => (
    <FeatureGate module="pdv">
      <PDVPage />
    </FeatureGate>
  ),
});

type ExtendedProduct = WeightedProduct & { is_favorite?: boolean };

// Chaves legadas que podem existir no mapa de atalhos salvo em versões anteriores.
type LegacyPdvShortcuts = ReturnType<typeof usePdvWorkspace>["shortcuts"] & {
  finish_sale?: string;
  open_payment?: string;
  view_suspended?: string;
  open_suspended?: string;
  clear_sale?: string;
};

function PDVPage() {
  const qc = useQueryClient();
  const {
    permissions,
    canSell: onlineCanSell,
    discountMode: onlineDiscountMode,
    maxDiscountPercent: onlineMaxDiscountPercent,
    featureAccess,
    fiscalIncluded,
    canConfigureCompany,
    licenseCanWrite,
    isLoading: loadingPerms,
  } = usePermissions();
  const { data: onlineProducts = [], isError: productsError } = useQuery(productsQuery);
  const { data: onlineSession, isLoading, isError: sessionError } = useQuery(ownOpenSessionQuery);
  const { data: otherSessions = [] } = useQuery(otherOpenSessionsQuery);
  const { data: onlineBarcodes = [] } = useQuery({
    queryKey: ["product-barcodes"],
    queryFn: fetchAllProductBarcodes,
  });
  const { data: onlineVariants = [] } = useQuery({
    queryKey: ["product-variants"],
    queryFn: fetchAllProductVariants,
  });

  // 38.18 — referência offline: catálogo/sessão em cache, fila local e
  // autorização assinada. Sem cache válido nada é inventado: o PDV
  // bloqueia com mensagem clara em vez de emprestar sessão de outro
  // operador ou vender contra saldo desconhecido.
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const [cachedCatalog, setCachedCatalog] = useState<OfflineCachedCatalog | null>(null);
  const [cachedSession, setCachedSession] = useState<CachedCashSession | null>(null);
  const [offlineCacheLoaded, setOfflineCacheLoaded] = useState(false);
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueueItem[]>([]);
  const [offlineBuffer, setOfflineBuffer] = useState(() => sanitizeReservedStockBuffer(undefined));
  const [offlineCanSell, setOfflineCanSell] = useState(false);
  const [offlineDiscount, setOfflineDiscount] = useState<{ allowed: boolean; max: number }>({
    allowed: false,
    max: 0,
  });
  const catalogCacheSignatureRef = useRef("");

  async function refreshOfflineState() {
    const [catalog, session, queue, allowance] = await Promise.all([
      getCachedOfflineCatalog().catch(() => null),
      getCachedOwnCashSession().catch(() => null),
      listOfflineQueue().catch(() => [] as OfflineQueueItem[]),
      validateOfflineAllowance().catch(() => null),
    ]);
    setCachedCatalog(catalog);
    setCachedSession(session);
    setOfflineQueue(queue);
    if (allowance?.policy) {
      setOfflineBuffer(
        sanitizeReservedStockBuffer(
          allowance.policy.signed_token.payload.limits.reserved_stock_buffer,
        ),
      );
      setOfflineDiscount({
        allowed: allowance.policy.signed_token.payload.permissions.can_apply_discount,
        max: allowance.policy.signed_token.payload.permissions.max_discount_percent,
      });
    }
    setOfflineCanSell(Boolean(allowance?.allowed || allowance?.policy));
    setOfflineCacheLoaded(true);
  }

  useEffect(() => {
    refreshOfflineState();
    const handleOnline = () => {
      setIsOnline(true);
      refreshOfflineState();
    };
    const handleOffline = () => {
      setIsOnline(false);
      refreshOfflineState();
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  // Sessão confirmada online alimenta o cache offline; caixa fechado
  // confirmado online apaga o cache (nunca ressuscita sessão fechada).
  useEffect(() => {
    if (!isOnline || sessionError || onlineSession === undefined) return;
    cacheOwnCashSession(onlineSession ?? null).catch(() => {});
  }, [isOnline, sessionError, onlineSession]);

  // Catálogo online já carregado mantém a referência offline fresca.
  useEffect(() => {
    if (!isOnline || !onlineProducts.length) return;
    const signature = [
      onlineProducts
        .map((prod) => `${prod.id}:${prod.stock}:${prod.price}:${prod.updated_at}`)
        .join("|"),
      onlineVariants.map((variant) => `${variant.id}:${variant.stock}`).join("|"),
      onlineBarcodes.map((barcode) => barcode.id).join("|"),
    ].join("#");
    if (signature === catalogCacheSignatureRef.current) return;
    catalogCacheSignatureRef.current = signature;
    updateOfflineCatalogCache({
      products: onlineProducts as Parameters<typeof updateOfflineCatalogCache>[0]["products"],
      variants: onlineVariants.length
        ? (onlineVariants as unknown as Parameters<typeof updateOfflineCatalogCache>[0]["variants"])
        : undefined,
      barcodes: onlineBarcodes.length
        ? (onlineBarcodes as unknown as Parameters<typeof updateOfflineCatalogCache>[0]["barcodes"])
        : undefined,
    }).catch(() => {});
  }, [isOnline, onlineProducts, onlineVariants, onlineBarcodes]);

  const usingCachedCatalog =
    onlineProducts.length === 0 &&
    Boolean(cachedCatalog?.products.length) &&
    (!isOnline || productsError);
  const products = useMemo(
    () => (usingCachedCatalog ? (cachedCatalog?.products ?? []) : onlineProducts),
    [usingCachedCatalog, cachedCatalog, onlineProducts],
  );
  const session =
    onlineSession ?? (!isOnline || sessionError ? (cachedSession ?? undefined) : undefined);
  const usingCachedSession = !onlineSession && Boolean(session);
  const canSell = onlineCanSell || (!isOnline && offlineCanSell);
  const discountMode = onlineCanSell
    ? onlineDiscountMode
    : !isOnline && offlineDiscount.allowed
      ? "limited"
      : "none";
  const maxDiscountPercent = onlineCanSell ? onlineMaxDiscountPercent : offlineDiscount.max;

  // Estoque exibido/vendável offline já desconta a fila não sincronizada
  // e o buffer: duas vendas sequenciais não consomem o mesmo saldo. O
  // enfileiramento revalida a mesma política antes de gravar.
  const committed = useMemo(() => committedOfflineQuantities(offlineQueue), [offlineQueue]);
  const extraBarcodes = useMemo(
    () => (onlineBarcodes.length > 0 ? onlineBarcodes : (cachedCatalog?.barcodes ?? [])),
    [onlineBarcodes, cachedCatalog],
  );
  const allVariants = useMemo(
    () =>
      (onlineVariants.length > 0 ? onlineVariants : (cachedCatalog?.variants ?? [])).map(
        (variant) => {
          if (isOnline && !usingCachedCatalog) return variant;
          const parent = products.find((prod) => prod.id === variant.product_id);
          if (!parent) return variant;
          const { limit } = offlineLocalStockLimit({
            product: parent,
            variant,
            committed: committed.byVariant.get(variant.id) || 0,
            reservedStockBuffer: offlineBuffer,
          });
          return { ...variant, stock: limit };
        },
      ),
    [
      onlineVariants,
      cachedCatalog,
      isOnline,
      usingCachedCatalog,
      products,
      committed,
      offlineBuffer,
    ],
  );
  const { data: receiptSettingsData } = useQuery({
    queryKey: ["receipt-settings"],
    queryFn: fetchReceiptSettings,
  });

  const receiptSettings: ReceiptSettings = receiptSettingsData || {
    company_id: "",
    ...DEFAULT_RECEIPT_SETTINGS,
  };

  const { data: topSelling = [] } = useQuery({
    queryKey: ["top-selling-products"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_top_selling_products", { _limit: 12 });
      if (error) return [];
      return (data || []) as { product_id: string; total_qty: number }[];
    },
  });

  const {
    cart,
    setCart,
    suspendedSales,
    suspendCurrentSale,
    resumeSuspendedSale,
    deleteSuspendedSale,
    shortcuts,
    updateShortcut,
    resetShortcuts,
  } = usePdvWorkspace();
  const legacyShortcuts = shortcuts as LegacyPdvShortcuts;

  const [code, setCode] = useState("");
  const [selectedFilter, setSelectedFilter] = useState<string>("all");
  const [editingQtyId, setEditingQtyId] = useState<string | null>(null);
  const [editingQtyValue, setEditingQtyValue] = useState("");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [emitNfceOnSale, setEmitNfceOnSale] = useState<boolean>(() => {
    try {
      return localStorage.getItem("nexapdv:emit-nfce-on-sale") === "true";
    } catch {
      return false;
    }
  });

  const [payOpen, setPayOpen] = useState(false);
  const [suspendedOpen, setSuspendedOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [receiptSettingsOpen, setReceiptSettingsOpen] = useState(false);
  const [weightProduct, setWeightProduct] = useState<WeightedProduct | null>(null);
  const [variantProduct, setVariantProduct] = useState<WeightedProduct | null>(null);

  // Estado separado de impressão (independente da confirmação da venda)
  const [activeReceipt, setActiveReceipt] = useState<PrintableReceiptPayload | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewSettingsOverride, setPreviewSettingsOverride] = useState<ReceiptSettings | null>(
    null,
  );
  const [lastPrintError, setLastPrintError] = useState<string | null>(null);

  const [method, setMethod] = useState<PaymentMethod>("dinheiro");
  const [paid, setPaid] = useState("");
  const [discount, setDiscount] = useState("");
  const [busy, setBusy] = useState(false);

  // Fase 39.17: avisa o processo principal do Electron enquanto há
  // venda em andamento (carrinho, pagamento aberto ou envio), para a
  // instalação de atualização nunca reiniciar no meio da operação.
  // Fora do desktop, window.nexaDesktop é undefined e nada acontece.
  useEffect(() => {
    const critical = cart.length > 0 || payOpen || busy;
    void window.nexaDesktop?.setCriticalOperation(critical).catch(() => {});
    return () => {
      void window.nexaDesktop?.setCriticalOperation(false).catch(() => {});
    };
  }, [cart.length, payOpen, busy]);

  const [customerName, setCustomerName] = useState("");
  const [customerAddress, setCustomerAddress] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");

  const scanRef = useRef<HTMLInputElement>(null);
  const discountRef = useRef<HTMLInputElement>(null);
  const [focusCustomerOnOpen, setFocusCustomerOnOpen] = useState(false);
  const submittingRef = useRef(false);
  const typedProducts = (isOnline && !usingCachedCatalog
    ? products
    : products.map((prod) => {
        const { limit } = offlineLocalStockLimit({
          product: prod,
          committed: committed.byProduct.get(prod.id) || 0,
          reservedStockBuffer: offlineBuffer,
        });
        // `availableStock` = físico − reservado − avariado; ajustar o
        // físico faz o disponível exibido ser o limite local offline.
        return {
          ...prod,
          stock: limit + Number(prod.reserved_stock || 0) + Number(prod.damaged_stock || 0),
        };
      })) as unknown as ExtendedProduct[];
  const active = useMemo(() => typedProducts.filter((p) => p.active), [typedProducts]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    active.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [active]);

  const topIds = useMemo(() => new Set(topSelling.map((t) => t.product_id)), [topSelling]);

  const displayedProducts = useMemo(() => {
    const term = code.trim().toLowerCase();
    return active.filter((p) => {
      const hasExtraEan = extraBarcodes.some(
        (b) => b.product_id === p.id && b.barcode.toLowerCase().includes(term),
      );
      const matchesSearch =
        !term ||
        p.name.toLowerCase().includes(term) ||
        p.sku?.toLowerCase().includes(term) ||
        p.barcode?.toLowerCase().includes(term) ||
        p.category?.toLowerCase().includes(term) ||
        hasExtraEan;
      if (!matchesSearch) return false;
      if (selectedFilter === "favorites") return Boolean(p.is_favorite);
      if (selectedFilter === "top") return topIds.has(p.id);
      if (selectedFilter !== "all") return p.category === selectedFilter;
      return true;
    });
  }, [active, code, selectedFilter, topIds, extraBarcodes]);

  const matches =
    code.trim() && !/^\d+$/.test(code.trim())
      ? active
          .filter(
            (p) =>
              p.name.toLowerCase().includes(code.toLowerCase()) ||
              p.sku?.toLowerCase().includes(code.toLowerCase()),
          )
          .slice(0, 6)
      : [];

  const {
    subtotal,
    discount: disc,
    total,
  } = useMemo(
    () => calculateCartTotals(cart, discountMode === "none" ? "0" : discount, method, paid),
    [cart, discount, discountMode, method, paid],
  );

  const maxAllowedDiscountReais = useMemo(() => {
    if (discountMode === "all") return subtotal;
    if (discountMode === "none") return 0;
    return Number(((subtotal * maxDiscountPercent) / 100).toFixed(2));
  }, [subtotal, discountMode, maxDiscountPercent]);

  const exceedsDiscountLimit = disc > maxAllowedDiscountReais + 0.009;

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      toast.error("Seu navegador bloqueou o modo tela cheia.");
    }
  }

  async function handleToggleFavorite(e: React.MouseEvent, productId: string) {
    e.stopPropagation();
    try {
      await supabase.rpc("toggle_product_favorite", { _product_id: productId });
      qc.invalidateQueries({ queryKey: ["products"] });
    } catch (err) {
      toast.error(errMsg(err));
    }
  }

  function handleAddProduct(p: ExtendedProduct) {
    const prodVariants = allVariants.filter((v) => v.product_id === p.id);
    if (prodVariants.length > 0) {
      setVariantProduct(p);
      setCode("");
      return;
    }
    if (p.is_weighted) {
      setWeightProduct(p);
      setCode("");
      return;
    }
    try {
      setCart((c) => addProductToCart(c, p));
      setCode("");
      scanRef.current?.focus();
    } catch (e) {
      toast.error(errMsg(e));
    }
  }

  function handleConfirmWeighted(p: WeightedProduct, qty: number) {
    setCart((prev) => {
      const existing = prev.find((i) => i.id === p.id);
      if (existing) {
        return prev.map((i) =>
          i.id === p.id ? { ...i, qty: Number((i.qty + qty).toFixed(3)) } : i,
        );
      }
      return [
        ...prev,
        {
          id: p.id,
          name: `${p.name} (${qty}${p.unit || "KG"})`,
          price: Number(p.price),
          qty,
          stock: availableStock({
            physical: Number(p.stock || 0),
            reserved: Number(p.reserved_stock || 0),
            damaged: Number(p.damaged_stock || 0),
          }),
        },
      ];
    });
    setWeightProduct(null);
    scanRef.current?.focus();
  }

  function handleSelectVariant(p: WeightedProduct, v: ProductVariant) {
    try {
      setCart((c) =>
        addProductToCart(c, p as ExtendedProduct, {
          id: v.id,
          name: v.name,
          price: v.price,
          stock: Number(v.stock),
        }),
      );
    } catch (e) {
      toast.error(errMsg(e));
    }
    setVariantProduct(null);
    scanRef.current?.focus();
  }

  function handleScan(e: React.FormEvent) {
    e.preventDefault();
    const v = code.trim();
    if (!v) return;

    const variantMatch = allVariants.find(
      (vr) => vr.barcode === v || vr.sku?.toLowerCase() === v.toLowerCase(),
    );
    if (variantMatch) {
      const parentProd = active.find((p) => p.id === variantMatch.product_id);
      if (parentProd) {
        handleSelectVariant(parentProd, variantMatch);
        setCode("");
        return;
      }
    }

    const extraEanMatch = extraBarcodes.find((eb) => eb.barcode === v);
    const found =
      active.find((x) => x.barcode === v || x.sku?.toLowerCase() === v.toLowerCase()) ??
      (extraEanMatch ? active.find((x) => x.id === extraEanMatch.product_id) : undefined) ??
      (matches.length === 1 ? matches[0] : undefined);

    if (found) handleAddProduct(found);
    else toast.error("Produto não encontrado");
  }

  function handleQtyChange(key: string, currentQty: number, delta: number) {
    try {
      setCart((c) => updateCartItemQty(c, key, currentQty + delta));
    } catch (e) {
      toast.error(errMsg(e));
    }
  }

  function commitManualQty(id: string, maxStock: number) {
    const parsed = Math.max(0, Number(editingQtyValue.replace(",", ".")) || 0);
    setEditingQtyId(null);
    if (parsed === 0) {
      setCart((c) => c.filter((x) => cartItemKey(x) !== id));
      return;
    }
    if (parsed > maxStock) {
      toast.error("Estoque insuficiente");
      return;
    }
    setCart((c) => c.map((x) => (cartItemKey(x) === id ? { ...x, qty: parsed } : x)));
  }

  function currentFingerprint() {
    return saleFingerprint({
      items: cart.map((c) => ({ id: c.id, variantId: c.variant_id, qty: c.qty })),
      discount: disc,
      customerName,
      customerPhone,
    });
  }

  function handleSuspendSale() {
    if (!cart.length) return toast.error("O carrinho está vazio.");
    const operation = ensureCheckoutOperation({ fingerprint: currentFingerprint() });
    suspendCurrentSale({
      discount,
      customerName,
      customerPhone,
      customerAddress,
      operationId: operation.operationId,
      attemptedFingerprint: operation.attemptedFingerprint,
    });
    clearCheckoutOperation({ operationId: operation.operationId });
    setCart([]);
    setDiscount("");
    setCustomerName("");
    setCustomerPhone("");
    setCustomerAddress("");
    toast.success("Venda pausada com sucesso!");
  }

  function handleResumeSale(id: string) {
    const restored = resumeSuspendedSale(id);
    if (!restored) return;
    setCart(restored.cart);
    setDiscount(restored.discount);
    setCustomerName(restored.customerName);
    setCustomerPhone(restored.customerPhone);
    setCustomerAddress(restored.customerAddress);
    if (restored.operationId) {
      restoreCheckoutOperation({
        operationId: restored.operationId,
        attemptedFingerprint: restored.attemptedFingerprint ?? null,
      });
    }
    setSuspendedOpen(false);
    toast.success("Venda retomada no caixa!");
  }

  function handleClearCart() {
    // Cancelamento explícito da venda: descarta o identificador da operação.
    clearCheckoutOperation();
    setCart([]);
  }

  function openPaymentModal(focusCustomer = false) {
    if (!licenseCanWrite) return toast.error("Licença em modo consulta: novas vendas bloqueadas.");
    if (!canSell) return toast.error("Seu cargo não tem permissão para finalizar vendas.");
    if (!session) return toast.error("Abra o caixa antes de vender");
    if (!cart.length) return toast.error("Carrinho vazio");
    if (exceedsDiscountLimit) {
      return toast.error(
        discountMode === "none"
          ? "Seu cargo não permite conceder descontos."
          : `Desconto excede o limite de ${percentBR(maxDiscountPercent)} (${brl(maxAllowedDiscountReais)}).`,
      );
    }

    ensureCheckoutOperation({ fingerprint: currentFingerprint() });
    setFocusCustomerOnOpen(focusCustomer);
    setMethod("dinheiro");
    setPaid("");
    setPayOpen(true);
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        payOpen ||
        suspendedOpen ||
        shortcutsOpen ||
        receiptSettingsOpen ||
        previewOpen ||
        weightProduct ||
        variantProduct
      )
        return;
      // Atalhos exibidos no modal/botões são os do mapa configurável:
      // finalizar (F9), recuperar suspensa (F8) e identificar cliente
      // (F10) funcionam de verdade, inclusive após remapear.
      if (e.key === shortcuts.focus_search) {
        e.preventDefault();
        scanRef.current?.focus();
      } else if (
        e.key === shortcuts.finalize_sale ||
        e.key === legacyShortcuts.finish_sale ||
        e.key === legacyShortcuts.open_payment
      ) {
        e.preventDefault();
        openPaymentModal();
      } else if (e.key === shortcuts.focus_discount) {
        e.preventDefault();
        if (discountMode !== "none") discountRef.current?.focus();
      } else if (e.key === shortcuts.suspend_sale) {
        e.preventDefault();
        if (featureAccess("pdv")) handleSuspendSale();
      } else if (
        e.key === shortcuts.resume_sale ||
        e.key === legacyShortcuts.view_suspended ||
        e.key === legacyShortcuts.open_suspended
      ) {
        e.preventDefault();
        if (featureAccess("pdv")) setSuspendedOpen(true);
      } else if (e.key === shortcuts.identify_customer) {
        // Cliente se identifica no fechamento, abaixo dos métodos de
        // pagamento — não na tela de passar produtos.
        e.preventDefault();
        openPaymentModal(true);
      } else if (
        (e.key === shortcuts.close_modal || e.key === legacyShortcuts.clear_sale) &&
        cart.length &&
        !e.ctrlKey
      ) {
        if ((e.target as HTMLElement)?.tagName === "INPUT") return;
        e.preventDefault();
        handleClearCart();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    cart,
    session,
    payOpen,
    suspendedOpen,
    shortcutsOpen,
    receiptSettingsOpen,
    previewOpen,
    weightProduct,
    variantProduct,
    shortcuts,
    exceedsDiscountLimit,
    discountMode,
    canSell,
  ]);

  async function handleConfirmAdvancedPayment(payload: AdvancedPaymentConfirmPayload) {
    if (busy || submittingRef.current) return;
    if (!canSell) return void toast.error("Seu cargo não tem permissão para realizar vendas.");
    if (!session || !cart.length) return;
    if (exceedsDiscountLimit)
      return void toast.error("Desconto acima do permitido para seu cargo.");

    submittingRef.current = true;
    setBusy(true);

    try {
      // 38.6: um único identificador permanente, persistido antes da
      // tentativa e reutilizado online, na fila offline e em retries.
      const trimmedCustomerName = customerName.trim();
      const trimmedCustomerPhone = customerPhone.trim();
      const trimmedCustomerAddress = customerAddress.trim();
      const fingerprint = currentFingerprint();
      const operation = ensureCheckoutOperation({ fingerprint });
      const operationKey = operation.operationId;
      markCheckoutAttempted({ operationId: operationKey, fingerprint });
      const primaryPaymentLabel =
        payload.payments.length > 1
          ? "multiplo"
          : (payload.payments[0]?.method as PaymentMethod) || "dinheiro";

      let saleId = "";
      let saleNumber = 0;
      let receiptNumber: number | null = null;
      let isOfflineSale = false;
      let terminalId: string | null = null;
      try {
        terminalId = (await getOfflineEngineInfo()).terminalId;
      } catch {
        terminalId = null;
      }

      // Helper para gravar a venda no motor local quando estiver sem internet
      const saveSaleLocally = async () => {
        // Mesma operação da tentativa online: se o servidor já registrou a
        // venda e a resposta se perdeu, a sincronização devolve a venda
        // existente em vez de criar uma segunda.
        const offlineRes = await enqueueOfflineSale({
          client_operation_id: operationKey,
          total: payload.grandTotal,
          discount: disc,
          surcharge: payload.surcharge,
          delivery_fee: payload.deliveryFee,
          service_fee: payload.serviceFee,
          split_people: payload.splitPeople,
          allow_partial: payload.allowPartial,
          cash_session_id: session.id,
          payment_method: primaryPaymentLabel,
          payments: payload.payments,
          customer_name: trimmedCustomerName || null,
          customer_address: trimmedCustomerAddress || null,
          customer_phone: trimmedCustomerPhone || null,
          notes: [
            trimmedCustomerName ? `Cliente: ${trimmedCustomerName}` : "",
            trimmedCustomerPhone ? `Tel: ${trimmedCustomerPhone}` : "",
            trimmedCustomerAddress ? `End: ${trimmedCustomerAddress}` : "",
          ]
            .filter(Boolean)
            .join(" | "),
          items: cart.map((c) => ({
            product_id: c.id,
            variant_id: c.variant_id || null,
            name: c.name,
            quantity: c.qty,
            unit_price: c.price,
            subtotal: Number((c.qty * c.price).toFixed(2)),
          })),
        });
        saleId = `offline-${offlineRes.clientOperationId}`;
        isOfflineSale = true;
        await refreshOfflineState().catch(() => {});
      };

      // ETAPA A: Confirmação da Venda (Online ou Offline Local)
      if (!navigator.onLine) {
        await saveSaleLocally();
      } else {
        try {
          const res = await checkoutSaleV2({
            items: cart.map((c) => ({
              id: c.id,
              variant_id: c.variant_id || null,
              qty: c.qty,
              price: c.price,
            })),
            payments: payload.payments,
            discount: disc,
            surcharge: payload.surcharge,
            delivery_fee: payload.deliveryFee,
            service_fee: payload.serviceFee,
            split_people: payload.splitPeople,
            allow_partial: payload.allowPartial,
            client_operation_id: operationKey,
            customer_name: trimmedCustomerName,
            customer_address: trimmedCustomerAddress,
            customer_phone: trimmedCustomerPhone,
            cash_session_id: session.id,
            terminal_id: terminalId,
          });
          saleId = res.sale_id;
          saleNumber = Number(res.number || 1);
          receiptNumber = res.receipt_number;
        } catch (netErr) {
          const netMessage =
            netErr && typeof netErr === "object" && "message" in netErr
              ? (netErr as { message?: unknown }).message
              : undefined;
          const msg = String(netMessage || "").toLowerCase();
          if (!navigator.onLine || msg.includes("failed to fetch") || msg.includes("network")) {
            await saveSaleLocally();
          } else {
            throw netErr;
          }
        }
      }

      // Comprovante alocado na transação do checkout; offline, o cupom é
      // provisório e identificado pela operação, sem número fictício.
      const permanentReceiptNum = receiptNumber ?? saleNumber;

      const receiptPayload: PrintableReceiptPayload = {
        saleId,
        receiptNumber: permanentReceiptNum,
        offlineOperationId: isOfflineSale ? operationKey : undefined,
        createdAt: new Date().toISOString(),
        items: cart.map((c) => ({ name: c.name, qty: c.qty, price: c.price })),
        subtotal,
        discount: disc,
        surcharge: payload.surcharge,
        deliveryFee: payload.deliveryFee,
        serviceFee: payload.serviceFee,
        total: payload.grandTotal,
        method: primaryPaymentLabel,
        amountPaid: payload.totalPaid,
        change: payload.change,
        customerName: trimmedCustomerName || undefined,
        customerAddress: trimmedCustomerAddress || undefined,
        customerPhone: trimmedCustomerPhone || undefined,
        operatorName: permissions?.full_name || permissions?.email || undefined,
        isSecondCopy: false,
        copyNumber: 1,
      };

      setPayOpen(false);
      setCart([]);
      setDiscount("");
      setPaid("");
      setCustomerName("");
      setCustomerAddress("");
      setCustomerPhone("");
      // Confirmada no servidor ou enfileirada offline: a operação termina e
      // a próxima venda nasce com um identificador novo.
      clearCheckoutOperation({ operationId: operationKey });

      if (!isOfflineSale) {
        qc.invalidateQueries({ queryKey: ["products"] });
        qc.invalidateQueries({ queryKey: ["sales"] });
        qc.invalidateQueries({ queryKey: ["session-summary"] });
        qc.invalidateQueries({ queryKey: ["top-selling-products"] });
        qc.invalidateQueries({ queryKey: ["receipt-settings"] });
      }
      let nfcePrinted = false;
      if (!isOfflineSale && emitNfceOnSale && fiscalIncluded && saleId) {
        try {
          const companyId = await getCurrentCompanyId();
          if (companyId) {
            const fSettings = await getFiscalSettings(companyId);
            if (fSettings.fiscal_enabled) {
              const fiscalDoc = await issueFiscalFromSale({
                companyId,
                saleId,
                docModel: "65",
              });
              qc.invalidateQueries({ queryKey: ["fiscal-documents"] });
              toast.success(`NFC-e #${fiscalDoc.doc_number} autorizada!`);
              await printFiscalDanfe(fiscalDoc, fSettings);
              nfcePrinted = true;
            } else {
              toast.warning("Venda salva, mas o Módulo Fiscal está desativado nas configurações.");
            }
          }
        } catch (fErr) {
          toast.warning(`Venda salva, mas falha ao emitir NFC-e: ${errMsg(fErr)}`);
        }
      }

      toast.success(
        isOfflineSale
          ? `Venda salva no modo OFFLINE (operação ${operationKey.slice(0, 8)})! Será sincronizada quando a internet voltar.`
          : payload.remaining > 0.009
            ? `Venda #${permanentReceiptNum} confirmada com saldo a receber de ${brl(payload.remaining)}!`
            : `Venda #${permanentReceiptNum} confirmada!`,
      );

      // ETAPA B: Confirmação / Tentativa de Impressão (se falhar, a venda já está salva!)
      setActiveReceipt(receiptPayload);
      setPreviewSettingsOverride(null);
      setLastPrintError(null);

      if (!nfcePrinted) {
        if (receiptSettings.auto_print_on_sale) {
          try {
            if (!isOfflineSale && saleId) await registerReceiptPrint(saleId);
            const printRes = await executeReceiptPrint(receiptPayload, receiptSettings);
            if (!printRes.ok) {
              setLastPrintError(printRes.error || "Erro na impressora.");
              setPreviewOpen(true);
              toast.warning(
                "Venda salva, mas houve falha na impressão. Use o painel para reimprimir.",
              );
            }
          } catch {
            setLastPrintError("Impressora indisponível no momento.");
            setPreviewOpen(true);
          }
        } else {
          setPreviewOpen(true);
        }
      }
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  }

  if ((isLoading || loadingPerms) && (isOnline || !offlineCacheLoaded))
    return <PageLoadingSkeleton rows={6} cards={4} />;

  if (!canSell) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-center p-6">
        <Shield className="h-12 w-12 text-destructive" />
        <h1 className="text-3xl font-bold uppercase">Acesso Restrito ao PDV</h1>
        <p className="text-muted-foreground max-w-md">
          Seu cargo atual (
          <span className="font-semibold text-foreground">
            {permissions?.role_name || "Restrito"}
          </span>
          ) não possui permissão para operar o Frente de Caixa.
        </p>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
        <h1 className="text-3xl font-bold uppercase">
          {otherSessions.length > 0 ? "Caixa aberto por outro operador" : "Seu caixa está fechado"}
        </h1>
        <p className="text-muted-foreground max-w-md">
          {!isOnline || sessionError
            ? "Sem conexão e sem sessão de caixa sua em cache neste terminal. A venda offline foi bloqueada: nenhuma sessão é inventada nem emprestada de outro operador. Conecte-se, abra o caixa e sincronize para provisionar o terminal."
            : otherSessions.length > 0
              ? `Há caixa aberto em ${otherSessions[0].terminal_name || "outro terminal"} desde ${new Date(otherSessions[0].opened_at).toLocaleString("pt-BR")}, mas ele pertence a outro operador e não pode ser usado para as suas vendas. Abra o seu próprio caixa em um terminal livre ou peça ao operador/gerente para encerrar o turno dele.`
              : "Você precisa abrir o seu caixa antes de registrar vendas."}
        </p>
        <Button asChild size="lg">
          <Link to="/caixa">Ir para Controle de Caixa</Link>
        </Button>
      </div>
    );
  }
  return (
    <div className="grid gap-4 lg:h-[calc(100dvh-11rem)] lg:min-h-[560px] lg:grid-cols-[1fr_430px]">
      <div className="flex flex-col gap-3 overflow-hidden">
        {(!isOnline || usingCachedCatalog || usingCachedSession) && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            <strong>Referência offline:</strong>{" "}
            {usingCachedCatalog
              ? "catálogo em cache deste terminal"
              : "dados locais deste terminal"}
            {cachedCatalog?.lastSyncAt
              ? ` · último sync do catálogo em ${new Date(cachedCatalog.lastSyncAt).toLocaleString("pt-BR")}`
              : " · sem registro de sync do catálogo"}
            {usingCachedSession && cachedSession
              ? ` · sessão de caixa em cache desde ${new Date(cachedSession.cached_at).toLocaleString("pt-BR")}`
              : ""}
            {` · estoque local já desconta a fila pendente e a margem de segurança (${offlineBuffer}). Pagamento é registro manual pendente de conferência; documento fiscal fica pendente para quando houver conexão.`}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card px-3 py-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            {featureAccess("pdv") && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleSuspendSale}
                  className="h-8 text-xs"
                >
                  <PauseCircle className="h-3.5 w-3.5 mr-1 text-amber-400" />
                  Pausar ({shortcuts.suspend_sale})
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setSuspendedOpen(true)}
                  className="h-8 text-xs"
                >
                  <PlayCircle className="h-3.5 w-3.5 mr-1 text-emerald-400" />
                  Em Espera ({suspendedSales.length})
                </Button>
              </>
            )}
            {activeReceipt && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setPreviewOpen(true)}
                className="h-8 text-xs"
              >
                <Printer className="h-3.5 w-3.5 mr-1 text-primary" />
                {activeReceipt.offlineOperationId
                  ? `Último Cupom (offline ${activeReceipt.offlineOperationId.slice(0, 8)})`
                  : `Último Cupom (#${String(activeReceipt.receiptNumber).padStart(6, "0")})`}
              </Button>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {canConfigureCompany && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setReceiptSettingsOpen(true)}
                className="h-8 text-xs"
              >
                <Printer className="h-3.5 w-3.5 mr-1" />
                Cupom / Impressora
              </Button>
            )}
            {fiscalIncluded && (
              <Button
                type="button"
                size="sm"
                variant={emitNfceOnSale ? "default" : "ghost"}
                onClick={() =>
                  setEmitNfceOnSale((prev) => {
                    const next = !prev;
                    try {
                      localStorage.setItem("nexapdv:emit-nfce-on-sale", String(next));
                    } catch {
                      // ignore
                    }
                    return next;
                  })
                }
                className="h-8 text-xs"
                title="Alternar emissão opcional de NFC-e ao finalizar a venda"
              >
                <FileCheck2 className="h-3.5 w-3.5 mr-1" />
                NFC-e: {emitNfceOnSale ? "ON" : "OFF"}
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setShortcutsOpen(true)}
              className="h-8 text-xs"
            >
              <Keyboard className="h-3.5 w-3.5 mr-1" />
              Atalhos
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={toggleFullscreen}
              className="h-8 text-xs"
            >
              {isFullscreen ? (
                <Minimize2 className="h-3.5 w-3.5 mr-1" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5 mr-1" />
              )}
              {isFullscreen ? "Sair Tela Cheia" : "Tela Cheia"}
            </Button>
          </div>
        </div>

        <form onSubmit={handleScan} className="relative">
          <ScanBarcode className="absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={scanRef}
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder={`Código de barras, SKU ou nome (${shortcuts.focus_search})`}
            className="h-14 pl-11 text-lg"
          />
          {matches.length > 0 && (
            <div className="absolute z-20 mt-1 w-full rounded-lg border bg-popover p-1 shadow-xl">
              {matches.map((m) => (
                <button
                  type="button"
                  key={m.id}
                  onClick={() => handleAddProduct(m)}
                  className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left hover:bg-accent"
                >
                  <span>
                    {m.name}{" "}
                    <span className="text-xs text-muted-foreground">
                      ({m.stock} {m.unit || "UN"})
                    </span>
                  </span>
                  <span className="font-semibold text-primary">{brl(m.price)}</span>
                </button>
              ))}
            </div>
          )}
        </form>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 shrink-0">
          <Button
            size="sm"
            variant={selectedFilter === "all" ? "default" : "outline"}
            onClick={() => setSelectedFilter("all")}
            className="h-8 text-xs shrink-0"
          >
            Todos ({active.length})
          </Button>
          <Button
            size="sm"
            variant={selectedFilter === "favorites" ? "default" : "outline"}
            onClick={() => setSelectedFilter("favorites")}
            className="h-8 text-xs shrink-0"
          >
            <Star className="h-3.5 w-3.5 mr-1 text-amber-400" />
            Favoritos
          </Button>
          <Button
            size="sm"
            variant={selectedFilter === "top" ? "default" : "outline"}
            onClick={() => setSelectedFilter("top")}
            className="h-8 text-xs shrink-0"
          >
            <Flame className="h-3.5 w-3.5 mr-1 text-orange-400" />
            Mais Vendidos
          </Button>
          {categories.map((cat) => (
            <Button
              key={cat}
              size="sm"
              variant={selectedFilter === cat ? "default" : "outline"}
              onClick={() => setSelectedFilter(cat)}
              className="h-8 text-xs shrink-0"
            >
              {cat}
            </Button>
          ))}
        </div>

        <div className="grid flex-1 grid-cols-2 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-3 xl:grid-cols-4 content-start">
          {displayedProducts.map((p) => {
            const varCount = allVariants.filter((v) => v.product_id === p.id).length;
            const available = availableStock({
              physical: Number(p.stock || 0),
              reserved: Number(p.reserved_stock || 0),
              damaged: Number(p.damaged_stock || 0),
            });
            return (
              <div
                key={p.id}
                role="button"
                tabIndex={0}
                onClick={() => available > 0 && handleAddProduct(p)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && available > 0) handleAddProduct(p);
                }}
                className={`relative flex flex-col justify-between rounded-xl border bg-card p-3.5 text-left transition cursor-pointer ${
                  available <= 0 ? "opacity-40 pointer-events-none" : "hover:border-primary"
                }`}
              >
                <div className="flex items-start justify-between gap-1">
                  <div className="flex flex-wrap gap-1">
                    <Badge variant="secondary" className="text-[10px]">
                      {p.category}
                    </Badge>
                    {p.is_weighted && (
                      <Badge variant="outline" className="text-[10px] px-1">
                        <Scale className="h-2.5 w-2.5 mr-0.5" />
                        {p.unit || "KG"}
                      </Badge>
                    )}
                    {varCount > 0 && (
                      <Badge variant="outline" className="text-[10px] px-1">
                        {varCount} var.
                      </Badge>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={(e) => handleToggleFavorite(e, p.id)}
                    title={p.is_favorite ? "Remover dos favoritos" : "Marcar como favorito"}
                    className="p-1 rounded hover:bg-muted transition-colors"
                  >
                    <Star
                      className={`h-4 w-4 ${p.is_favorite ? "fill-amber-400 text-amber-400" : "text-muted-foreground"}`}
                    />
                  </button>
                </div>
                <div className="my-2 line-clamp-2 font-semibold leading-tight">{p.name}</div>
                <div className="flex items-baseline justify-between">
                  <span className="font-display text-lg font-bold text-primary">
                    {brl(p.price)}
                    {p.is_weighted ? `/${p.unit || "KG"}` : ""}
                  </span>
                  <span className="text-xs text-muted-foreground">Disp: {available}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="flex flex-col rounded-xl border bg-card p-4 overflow-hidden">
        <div className="flex items-center justify-between border-b pb-3">
          <h2 className="text-xl font-bold uppercase">Cupom Atual</h2>
          {cart.length > 0 && (
            <Button variant="ghost" size="sm" onClick={handleClearCart}>
              Limpar ({shortcuts.close_modal === "Escape" ? "ESC" : shortcuts.close_modal})
            </Button>
          )}
        </div>

        <div className="flex-1 min-h-0 space-y-2 overflow-y-auto py-3">
          {!cart.length && (
            <p className="py-12 text-center text-sm text-muted-foreground">
              Bipe ou clique em um produto
            </p>
          )}
          {cart.map((c) => (
            <div
              key={cartItemKey(c)}
              className="flex items-center gap-2 rounded-lg bg-muted/40 p-2.5"
            >
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{c.name}</div>
                <div className="text-xs text-muted-foreground">{brl(c.price)} un.</div>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  size="icon"
                  variant="outline"
                  className="h-7 w-7"
                  aria-label={`Diminuir quantidade de ${c.name}`}
                  onClick={() => handleQtyChange(cartItemKey(c), c.qty, -1)}
                >
                  <Minus className="h-3 w-3" />
                </Button>
                {editingQtyId === cartItemKey(c) ? (
                  <Input
                    autoFocus
                    inputMode="decimal"
                    value={editingQtyValue}
                    onChange={(e) => setEditingQtyValue(e.target.value)}
                    onBlur={() => commitManualQty(cartItemKey(c), c.stock)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitManualQty(cartItemKey(c), c.stock);
                      if (e.key === "Escape") setEditingQtyId(null);
                    }}
                    className="h-7 w-14 text-center text-xs px-1 font-bold"
                  />
                ) : (
                  <button
                    type="button"
                    title="Clique para digitar a quantidade"
                    aria-label={`Quantidade de ${c.name}: ${c.qty}. Clique para digitar`}
                    onClick={() => {
                      setEditingQtyId(cartItemKey(c));
                      setEditingQtyValue(String(c.qty));
                    }}
                    className="w-10 text-center text-sm font-bold hover:text-primary hover:underline cursor-pointer"
                  >
                    {c.qty}
                  </button>
                )}
                <Button
                  size="icon"
                  variant="outline"
                  className="h-7 w-7"
                  aria-label={`Aumentar quantidade de ${c.name}`}
                  onClick={() => handleQtyChange(cartItemKey(c), c.qty, 1)}
                >
                  <Plus className="h-3 w-3" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7 text-destructive"
                  aria-label={`Remover ${c.name} do cupom`}
                  onClick={() => setCart((x) => x.filter((i) => cartItemKey(i) !== cartItemKey(c)))}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-2.5 border-t pt-3">
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Subtotal</span>
            <span>{brl(subtotal)}</span>
          </div>
          {discountMode !== "none" && (
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="text-muted-foreground">
                  Desconto R$ ({shortcuts.focus_discount})
                  {discountMode === "limited" && ` · Máx ${percentBR(maxDiscountPercent)}`}
                </span>
                <Input
                  ref={discountRef}
                  inputMode="decimal"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                  placeholder="0,00"
                  className={`h-8 w-28 text-right ${exceedsDiscountLimit ? "border-destructive text-destructive" : ""}`}
                />
              </div>
              {exceedsDiscountLimit && (
                <p className="text-[11px] text-destructive text-right">
                  Limite do seu cargo: {brl(maxAllowedDiscountReais)} (
                  {percentBR(maxDiscountPercent)})
                </p>
              )}
            </div>
          )}
          <div className="flex justify-between text-2xl font-bold">
            <span>Total</span>
            <span className="font-display text-primary">{brl(total)}</span>
          </div>
          <Button
            size="lg"
            className="h-14 w-full text-lg font-bold"
            disabled={!cart.length || exceedsDiscountLimit || !licenseCanWrite}
            onClick={() => openPaymentModal()}
          >
            Finalizar ({shortcuts.finalize_sale})
          </Button>
        </div>
      </div>

      <PaymentModal
        shortcuts={shortcuts}
        open={payOpen}
        onOpenChange={setPayOpen}
        subtotal={subtotal}
        discount={disc}
        busy={busy}
        customerName={customerName}
        onCustomerNameChange={setCustomerName}
        focusCustomerOnOpen={focusCustomerOnOpen}
        customerAddress={customerAddress}
        onCustomerAddressChange={setCustomerAddress}
        customerPhone={customerPhone}
        onCustomerPhoneChange={setCustomerPhone}
        onConfirm={handleConfirmAdvancedPayment}
      />

      <SuspendedSalesModal
        open={suspendedOpen}
        onOpenChange={setSuspendedOpen}
        sales={suspendedSales}
        onResume={handleResumeSale}
        onDelete={deleteSuspendedSale}
      />

      <ShortcutsModal
        open={shortcutsOpen}
        onOpenChange={setShortcutsOpen}
        shortcuts={shortcuts}
        onUpdate={updateShortcut}
        onReset={resetShortcuts}
      />

      <WeightPromptModal
        product={weightProduct}
        onClose={() => setWeightProduct(null)}
        onConfirm={handleConfirmWeighted}
      />

      <VariantSelectorModal
        product={variantProduct}
        variants={
          variantProduct ? allVariants.filter((v) => v.product_id === variantProduct.id) : []
        }
        onClose={() => setVariantProduct(null)}
        onSelect={handleSelectVariant}
      />

      <ReceiptSettingsModal
        open={receiptSettingsOpen}
        onOpenChange={setReceiptSettingsOpen}
        onOpenSamplePreview={(draftSettings) => {
          setPreviewSettingsOverride(draftSettings);
          setActiveReceipt({
            receiptNumber: draftSettings.next_receipt_number || 1,
            createdAt: new Date().toISOString(),
            items: [
              { name: "Produto A", qty: 2, price: 6.0 },
              { name: "Produto B", qty: 1, price: 8.0 },
            ],
            subtotal: 20.0,
            total: 20.0,
            method: "pix",
          });
          setPreviewOpen(true);
        }}
      />

      <ReceiptPreviewModal
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        data={activeReceipt}
        settings={previewSettingsOverride || receiptSettings}
        printError={lastPrintError}
        onPrinted={(newCopyCount) => {
          setLastPrintError(null);
          if (activeReceipt) {
            setActiveReceipt({
              ...activeReceipt,
              copyNumber: newCopyCount,
              isSecondCopy: newCopyCount > 1,
            });
          }
        }}
      />
    </div>
  );
}
