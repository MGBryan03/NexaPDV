import { parseProductCsv, type ImportPreview } from "@/lib/import-validation";
import { FeatureGate } from "@/components/FeatureGate";
import { parseMoneyInput } from "@/lib/money";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Plus,
  Search,
  Pencil,
  PackageCheck,
  AlertTriangle,
  Tags,
  Layers,
  CalendarClock,
  ClipboardCheck,
  History,
  ShoppingBag,
  Download,
  Upload,
  Barcode,
  Trash2,
  Scale,
} from "lucide-react";
import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";
import { productsQuery } from "@/lib/data";
import { availableStock } from "@/lib/stock-rules";
import { usePermissions } from "@/hooks/usePermissions";
import {
  addProductBarcode,
  addProductVariant,
  createBrand,
  createCategory,
  createProductBatch,
  fetchAllProductBarcodes,
  fetchAllProductVariants,
  fetchBrands,
  fetchCategories,
  fetchPriceHistory,
  fetchProductBatches,
  removeProductBarcode,
  removeProductVariant,
} from "@/repositories/catalog.repository";
import {
  computeReplenishmentSuggestions,
  exportCatalogToCsv,
  importCatalogFromCsvText,
  PRODUCT_UNITS,
  type Product20,
} from "@/services/catalog.service";
import { brl, dateTime, errMsg, plural } from "@/utils/format";
import { PageLoadingSkeleton } from "@/components/PageFeedback";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";

export const Route = createFileRoute("/_authenticated/produtos")({
  head: () => ({ meta: [{ title: "Produtos & Estoque 2.0 — NexaPDV" }] }),
  component: () => (
    <FeatureGate module="estoque">
      <ProdutosPage20 />
    </FeatureGate>
  ),
});

const num = (v: string) => parseMoneyInput(v);

function ProdutosPage20() {
  const qc = useQueryClient();
  const {
    canManageProducts,
    canMoveStock,
    canViewCosts,
    featureAccess,
    featureReadAccess,
    licenseCanWrite,
    isLoading: loadingPerms,
  } = usePermissions();
  // E-commerce (preço online/sincronização) é Enterprise; estoque
  // ideal/reposição, variações e múltiplos códigos são estoque
  // avançado (Pro+). Fora do plano os campos somem e o salvamento
  // preserva o que já existia (downgrade não apaga dado).
  const ecommerceAccess = featureAccess("nexacommerce");
  const advancedStockAccess = featureAccess("estoque_avancado");

  const { data: rawProducts = [], isLoading: loadingProducts } = useQuery(productsQuery);
  const products = rawProducts as unknown as Product20[];

  const { data: categories = [] } = useQuery({
    queryKey: ["product-categories"],
    queryFn: fetchCategories,
  });
  const { data: brands = [] } = useQuery({ queryKey: ["product-brands"], queryFn: fetchBrands });
  const { data: allBarcodes = [] } = useQuery({
    queryKey: ["product-barcodes"],
    queryFn: fetchAllProductBarcodes,
  });
  const { data: allVariants = [] } = useQuery({
    queryKey: ["product-variants"],
    queryFn: fetchAllProductVariants,
  });
  const { data: batches = [] } = useQuery({
    queryKey: ["product-batches"],
    queryFn: fetchProductBatches,
  });
  const { data: priceHistory = [] } = useQuery({
    queryKey: ["product-price-history"],
    queryFn: () => fetchPriceHistory(80),
  });

  const [tab, setTab] = useState<
    "catalogo" | "categorias" | "lotes" | "inventario" | "reposicao" | "precos"
  >("catalogo");
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("all");
  const [onlyCritical, setOnlyCritical] = useState(false);

  // Modal de Produto (Criar / Editar + Variações + Múltiplos Códigos)
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product20 | null>(null);
  const [name, setName] = useState("");
  const [sku, setSku] = useState("");
  const [barcode, setBarcode] = useState("");
  const [category, setCategory] = useState("");
  const [subcategory, setSubcategory] = useState("");
  const [brandName, setBrandName] = useState("");
  const [unit, setUnit] = useState("UN");
  const [isWeighted, setIsWeighted] = useState(false);
  const [location, setLocation] = useState("");
  const [cost, setCost] = useState("");
  const [price, setPrice] = useState("");
  const [onlinePrice, setOnlinePrice] = useState("");
  const [syncOnline, setSyncOnline] = useState(true);
  const [stock, setStock] = useState("");
  const [minStock, setMinStock] = useState("5");
  const [idealStock, setIdealStock] = useState("15");
  const [active, setActive] = useState(true);

  // Extras no modal de edição
  const [extraBarcode, setExtraBarcode] = useState("");
  const [extraBarcodeLabel, setExtraBarcodeLabel] = useState("");
  const [varName, setVarName] = useState("");
  const [varSku, setVarSku] = useState("");
  const [varBarcode, setVarBarcode] = useState("");
  const [varPrice, setVarPrice] = useState("");
  const [varStock, setVarStock] = useState("");

  // Modal de Movimentação / Perdas e Avarias
  const [stockModalProduct, setStockModalProduct] = useState<Product20 | null>(null);
  const [mvKind, setMvKind] = useState<"in" | "out" | "loss" | "damage" | "adjust">("in");
  const [mvQty, setMvQty] = useState("");
  const [mvReason, setMvReason] = useState("");

  // Estados de Categorias, Marcas, Lotes e Inventário Físico
  const [newCatName, setNewCatName] = useState("");
  const [newCatParent, setNewCatParent] = useState("");
  const [newBrandName, setNewBrandName] = useState("");

  const [batchProductId, setBatchProductId] = useState("");
  const [batchNumber, setBatchNumber] = useState("");
  const [batchExpDate, setBatchExpDate] = useState("");
  const [batchQty, setBatchQty] = useState("");

  const [inventoryCounts, setInventoryCounts] = useState<Record<string, string>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);

  const refreshAll = () => {
    qc.invalidateQueries({ queryKey: ["products"] });
    qc.invalidateQueries({ queryKey: ["product-categories"] });
    qc.invalidateQueries({ queryKey: ["product-brands"] });
    qc.invalidateQueries({ queryKey: ["product-barcodes"] });
    qc.invalidateQueries({ queryKey: ["product-variants"] });
    qc.invalidateQueries({ queryKey: ["product-batches"] });
    qc.invalidateQueries({ queryKey: ["product-price-history"] });
  };
  const categoryNames = useMemo(() => {
    const set = new Set<string>();
    categories.filter((c) => !c.parent_id).forEach((c) => set.add(c.name));
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set).sort();
  }, [categories, products]);

  // QA 17/12: categoria digitada no produto (texto livre) não aparecia
  // na aba Categorias. Lista também as em uso, marcadas como sem cadastro.
  const derivedCategories = useMemo(() => {
    const registered = new Set(categories.map((c) => c.name.trim().toLowerCase()));
    const counts = new Map<string, number>();
    products.forEach((p) => {
      const name = String(p.category || "").trim();
      if (name && !registered.has(name.toLowerCase())) {
        counts.set(name, (counts.get(name) || 0) + 1);
      }
    });
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [categories, products]);

  // Duplicidade EAN/SKU é dado, mas a tela precisa alertar (QA 17/12).
  const duplicateCodes = useMemo(() => {
    const seen = new Map<string, number>();
    products.forEach((p) => {
      [p.barcode, p.sku].forEach((code) => {
        const key = String(code || "")
          .trim()
          .toLowerCase();
        if (key) seen.set(key, (seen.get(key) || 0) + 1);
      });
    });
    return new Set(
      Array.from(seen.entries())
        .filter(([, n]) => n > 1)
        .map(([k]) => k),
    );
  }, [products]);

  const criticalProducts = useMemo(
    () =>
      products.filter(
        (p) =>
          p.active &&
          availableStock({
            physical: Number(p.stock || 0),
            reserved: Number(p.reserved_stock || 0),
            damaged: Number(p.damaged_stock || 0),
          }) <= Number(p.min_stock),
      ),
    [products],
  );

  const replenishmentList = useMemo(() => computeReplenishmentSuggestions(products), [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (
        onlyCritical &&
        availableStock({
          physical: Number(p.stock || 0),
          reserved: Number(p.reserved_stock || 0),
          damaged: Number(p.damaged_stock || 0),
        }) > Number(p.min_stock)
      )
        return false;
      if (catFilter !== "all" && p.category !== catFilter) return false;
      if (!q) return true;
      const extraMatch = allBarcodes.some(
        (b) => b.product_id === p.id && b.barcode.toLowerCase().includes(q),
      );
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku?.toLowerCase().includes(q) ||
        p.barcode?.toLowerCase().includes(q) ||
        p.brand_name?.toLowerCase().includes(q) ||
        p.location?.toLowerCase().includes(q) ||
        extraMatch
      );
    });
  }, [products, search, catFilter, onlyCritical, allBarcodes]);

  function openNewProduct() {
    setEditing(null);
    setName("");
    setSku("");
    setBarcode("");
    setCategory(categoryNames[0] || "Geral");
    setSubcategory("");
    setBrandName("");
    setUnit("UN");
    setIsWeighted(false);
    setLocation("");
    setCost("");
    setPrice("");
    setOnlinePrice("");
    setSyncOnline(true);
    setStock("0");
    setMinStock("5");
    setIdealStock("15");
    setActive(true);
    setModalOpen(true);
  }

  function openEditProduct(p: Product20) {
    setEditing(p);
    setName(p.name);
    setSku(p.sku || "");
    setBarcode(p.barcode || "");
    setCategory(p.category || "Geral");
    setSubcategory(p.subcategory || "");
    setBrandName(p.brand_name || "");
    setUnit(p.unit || "UN");
    setIsWeighted(Boolean(p.is_weighted));
    setLocation(p.location || "");
    setCost(String(p.cost ?? 0));
    setPrice(String(p.price ?? 0));
    setOnlinePrice(
      p.online_price === null || p.online_price === undefined ? "" : String(p.online_price),
    );
    setSyncOnline(p.sync_online !== false);
    setStock(String(p.stock ?? 0));
    setMinStock(String(p.min_stock ?? 0));
    setIdealStock(String(p.ideal_stock ?? 0));
    setActive(Boolean(p.active));
    setExtraBarcode("");
    setExtraBarcodeLabel("");
    setVarName("");
    setVarSku("");
    setVarBarcode("");
    setVarPrice("");
    setVarStock("");
    setModalOpen(true);
  }

  async function handleSaveProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return void toast.error("Informe o nome do produto.");

    try {
      const companyId = await getCurrentCompanyId();
      if (!companyId) throw new Error("Empresa não identificada.");

      const payload = {
        company_id: companyId,
        name: name.trim(),
        sku: sku.trim() || null,
        barcode: barcode.trim() || null,
        category: category.trim() || "Geral",
        subcategory: subcategory.trim() || null,
        brand_name: brandName.trim() || null,
        unit: unit || "UN",
        is_weighted: isWeighted,
        location: location.trim() || null,
        cost: num(cost),
        price: num(price),
        // Regra do canal online definida no ERP (38.9): vazio = preço
        // presencial; sync_online=false tira o produto da vitrine/API.
        online_price: ecommerceAccess
          ? onlinePrice.trim() === ""
            ? null
            : num(onlinePrice)
          : (editing?.online_price ?? null),
        sync_online: ecommerceAccess ? syncOnline : (editing?.sync_online ?? false),
        min_stock: num(minStock),
        ideal_stock: advancedStockAccess ? num(idealStock) : (editing?.ideal_stock ?? 0),
        active,
      };

      if (editing) {
        // 38.2: estoque não muda pelo cadastro — só pelo modal de
        // movimentação (núcleo/ledger). O campo é somente leitura na edição.
        const { error } = await supabase.from("products").update(payload).eq("id", editing.id);
        if (error) throw error;
        toast.success("Produto atualizado!");
      } else {
        // Saldo inicial entra como movimentação de abertura no ledger.
        const { error } = await supabase.rpc("create_products_with_opening_stock_tx", {
          p_products: [{ ...payload, opening_stock: num(stock) }],
        });
        if (error) throw error;
        toast.success("Produto cadastrado!");
      }

      setModalOpen(false);
      refreshAll();
    } catch (err) {
      toast.error(errMsg(err));
    }
  }

  async function handleStockAdjustment(e: React.FormEvent) {
    e.preventDefault();
    if (!stockModalProduct) return;
    const q = num(mvQty);
    if (q <= 0 && mvKind !== "adjust") return void toast.error("Informe uma quantidade válida.");

    try {
      const reasonText =
        mvReason.trim() ||
        (mvKind === "loss"
          ? "Perda registrada"
          : mvKind === "damage"
            ? "Avaria registrada"
            : "Movimentação manual");

      const { error } = await supabase.rpc("adjust_stock", {
        _kind: mvKind,
        _product: stockModalProduct.id,
        _qty: q,
        _reason: reasonText,
      });
      if (error) throw error;

      toast.success("Movimentação de estoque registrada!");
      setStockModalProduct(null);
      setMvQty("");
      setMvReason("");
      refreshAll();
    } catch (err) {
      toast.error(errMsg(err));
    }
  }

  async function handleAddExtraBarcode() {
    if (!editing || !extraBarcode.trim()) return;
    try {
      await addProductBarcode(editing.id, extraBarcode, extraBarcodeLabel);
      setExtraBarcode("");
      setExtraBarcodeLabel("");
      refreshAll();
      toast.success("Código de barras adicional vinculado!");
    } catch (err) {
      toast.error(errMsg(err));
    }
  }

  async function handleAddVariant() {
    if (!editing || !varName.trim()) return;
    try {
      await addProductVariant({
        product_id: editing.id,
        name: varName,
        sku: varSku,
        barcode: varBarcode,
        price: varPrice ? num(varPrice) : null,
        stock: num(varStock),
      });
      setVarName("");
      setVarSku("");
      setVarBarcode("");
      setVarPrice("");
      setVarStock("");
      refreshAll();
      toast.success("Variação adicionada!");
    } catch (err) {
      toast.error(errMsg(err));
    }
  }

  const [importCsvText, setImportCsvText] = useState("");
  const [importPreview, setImportPreview] = useState<ImportPreview | null>(null);
  const [importingCsv, setImportingCsv] = useState(false);
  async function handleCsvUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setImportCsvText(text);
      setImportPreview(
        parseProductCsv(text, {
          skus: products.map((x) => x.sku).filter((v): v is string => Boolean(v)),
          barcodes: products.map((x) => x.barcode).filter((v): v is string => Boolean(v)),
        }),
      );
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      e.target.value = "";
    }
  }
  async function handleConfirmCsvImport() {
    if (!importPreview || importPreview.hasErrors || !importCsvText) return;
    setImportingCsv(true);
    try {
      const count = await importCatalogFromCsvText(importCsvText, {
        advancedStock: advancedStockAccess,
      });
      toast.success(`${count} produtos importados!`);
      setImportPreview(null);
      setImportCsvText("");
      refreshAll();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setImportingCsv(false);
    }
  }

  async function handleApplyInventory() {
    if (!canMoveStock) {
      return void toast.error("Seu cargo não tem permissão para movimentar estoque.");
    }
    const entries = Object.entries(inventoryCounts).filter(([, v]) => v.trim() !== "");
    if (entries.length === 0) return void toast.error("Preencha ao menos uma contagem física.");

    try {
      for (const [productId, countedStr] of entries) {
        const countedVal = num(countedStr);
        const { error } = await supabase.rpc("adjust_stock", {
          _kind: "adjust",
          _product: productId,
          _qty: countedVal,
          _reason: "Inventário físico em lote",
        });
        if (error) throw error;
      }
      setInventoryCounts({});
      refreshAll();
      toast.success(`Inventário aplicado em ${plural(entries.length, "produto", "produtos")}!`);
    } catch (err) {
      toast.error(errMsg(err));
    }
  }

  const editingBarcodes = useMemo(
    () => (editing ? allBarcodes.filter((b) => b.product_id === editing.id) : []),
    [editing, allBarcodes],
  );

  const editingVariants = useMemo(
    () => (editing ? allVariants.filter((v) => v.product_id === editing.id) : []),
    [editing, allVariants],
  );
  // Downgrade: aba fora do plano/cargo não fica aberta por resíduo.
  const visibleProductTabs = [
    "catalogo",
    "categorias",
    ...(featureReadAccess("estoque_avancado")
      ? ["lotes", "reposicao", "precos", ...(canMoveStock ? ["inventario"] : [])]
      : []),
  ];
  const effectiveTab = visibleProductTabs.includes(tab) ? tab : "catalogo";

  if (loadingPerms || loadingProducts) return <PageLoadingSkeleton rows={6} cards={3} />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-4xl font-bold uppercase">
            {advancedStockAccess ? "Produtos & Estoque 2.0" : "Produtos & Estoque"}
          </h1>
          <p className="text-muted-foreground">
            {advancedStockAccess
              ? "Catálogo multi-segmento com SKU, variações, múltiplos códigos, lotes/validade, inventário e reposição."
              : "Cadastro de produtos e controle básico de estoque."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.txt"
            className="hidden"
            onChange={handleCsvUpload}
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              exportCatalogToCsv(products, {
                includeIdealStock: advancedStockAccess,
                includeCost: canViewCosts,
              })
            }
          >
            <Download className="h-4 w-4 mr-1.5" /> Exportar CSV/Excel
          </Button>
          {canManageProducts && (
            <>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!licenseCanWrite}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="h-4 w-4 mr-1.5" /> Importar CSV/Excel
              </Button>
              <Button size="sm" disabled={!licenseCanWrite} onClick={openNewProduct}>
                <Plus className="h-4 w-4 mr-1.5" /> Novo Produto
              </Button>
            </>
          )}
        </div>
      </div>

      {criticalProducts.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          <div className="flex items-center gap-2 text-amber-300 font-medium">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <span>
              Alerta de estoque crítico:{" "}
              <strong>{plural(criticalProducts.length, "produto", "produtos")}</strong>
              abaixo ou no limite mínimo!
            </span>
          </div>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setTab("catalogo");
              setOnlyCritical((v) => !v);
            }}
          >
            {onlyCritical ? "Mostrar Todos" : "Filtrar Críticos"}
          </Button>
        </div>
      )}

      <div className="flex flex-wrap gap-1.5">
        {[
          { id: "catalogo", label: `Catálogo (${products.length})`, icon: Layers, visible: true },
          { id: "categorias", label: "Categorias & Marcas", icon: Tags, visible: true },
          {
            id: "lotes",
            label: `Lotes & Validade (${batches.length})`,
            icon: CalendarClock,
            visible: featureReadAccess("estoque_avancado"),
          },
          {
            id: "inventario",
            label: "Inventário Físico",
            icon: ClipboardCheck,
            visible: featureReadAccess("estoque_avancado") && canMoveStock,
          },
          {
            id: "reposicao",
            label: `Sugestão Reposição (${replenishmentList.length})`,
            icon: ShoppingBag,
            visible: featureReadAccess("estoque_avancado"),
          },
          {
            id: "precos",
            label: "Histórico de Preços",
            icon: History,
            visible: featureReadAccess("estoque_avancado"),
          },
        ]
          .filter((item) => item.visible)
          .map((item) => (
            <Button
              key={item.id}
              size="sm"
              variant={effectiveTab === item.id ? "default" : "outline"}
              onClick={() => setTab(item.id as typeof tab)}
            >
              <item.icon className="h-4 w-4 mr-1.5" />
              {item.label}
            </Button>
          ))}
      </div>

      {effectiveTab === "catalogo" && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por nome, SKU, código de barras, marca ou localização..."
                className="pl-9"
              />
            </div>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="flex h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="all">Todas as Categorias</option>
              {categoryNames.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full text-sm">
              <thead className="border-b text-left text-muted-foreground">
                <tr>
                  <th className="p-3">Produto / SKU</th>
                  <th>Categoria / Marca</th>
                  <th>Localização</th>
                  {canViewCosts && <th className="text-right">Custo</th>}
                  <th className="text-right">Preço</th>
                  <th className="text-right">Estoque</th>
                  <th className="text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {filteredProducts.length === 0 && (
                  <tr>
                    <td
                      colSpan={canViewCosts ? 7 : 6}
                      className="p-8 text-center text-muted-foreground"
                    >
                      {products.length === 0
                        ? "Nenhum produto cadastrado ainda."
                        : "Nenhum produto encontrado para a busca/filtro."}
                    </td>
                  </tr>
                )}
                {filteredProducts.map((p) => {
                  const available = availableStock({
                    physical: Number(p.stock || 0),
                    reserved: Number(p.reserved_stock || 0),
                    damaged: Number(p.damaged_stock || 0),
                  });
                  const isLow = available <= Number(p.min_stock);
                  const extraCount = allBarcodes.filter((b) => b.product_id === p.id).length;
                  const varCount = allVariants.filter((v) => v.product_id === p.id).length;
                  return (
                    <tr key={p.id} className="border-b last:border-0">
                      <td className="p-3">
                        <div className="font-semibold flex items-center gap-1.5">
                          {p.name}
                          {p.is_weighted && (
                            <Badge variant="outline" className="text-[10px] gap-1">
                              <Scale className="h-3 w-3" /> Peso ({p.unit})
                            </Badge>
                          )}
                          {(duplicateCodes.has(
                            String(p.barcode || "")
                              .trim()
                              .toLowerCase(),
                          ) ||
                            duplicateCodes.has(
                              String(p.sku || "")
                                .trim()
                                .toLowerCase(),
                            )) && (
                            <Badge variant="destructive" className="text-[10px]">
                              EAN/SKU duplicado
                            </Badge>
                          )}
                          {advancedStockAccess && varCount > 0 && (
                            <Badge variant="secondary" className="text-[10px]">
                              {varCount} var.
                            </Badge>
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground font-mono">
                          {p.sku ? `SKU: ${p.sku} · ` : ""}
                          {p.barcode || "Sem EAN"}
                          {advancedStockAccess && extraCount > 0 ? ` (+${extraCount} cód.)` : ""}
                        </div>
                      </td>
                      <td className="text-xs">
                        <div>
                          {p.category}
                          {p.subcategory ? ` › ${p.subcategory}` : ""}
                        </div>
                        <div className="text-muted-foreground">{p.brand_name || "—"}</div>
                      </td>
                      <td className="text-xs text-muted-foreground">{p.location || "—"}</td>
                      {canViewCosts && (
                        <td className="text-right font-mono text-xs">{brl(p.cost)}</td>
                      )}
                      <td className="text-right font-mono font-bold text-primary">
                        {brl(p.price)}/{p.unit}
                      </td>
                      <td className="text-right font-mono">
                        <span className={isLow ? "text-destructive font-bold" : "font-semibold"}>
                          {available} {p.unit}
                        </span>
                        {(Number(p.reserved_stock || 0) > 0 ||
                          Number(p.damaged_stock || 0) > 0) && (
                          <div className="text-[10px] text-muted-foreground">
                            físico {Number(p.stock)} · reservado {Number(p.reserved_stock || 0)} ·
                            avariado {Number(p.damaged_stock || 0)}
                          </div>
                        )}
                      </td>
                      <td className="p-2 text-right whitespace-nowrap space-x-1">
                        {canMoveStock && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setStockModalProduct(p);
                              setMvKind("in");
                              setMvQty("");
                              setMvReason("");
                            }}
                          >
                            <PackageCheck className="h-4 w-4 mr-1" /> Estoque / Avaria
                          </Button>
                        )}
                        {canManageProducts && (
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`Editar ${p.name}`}
                            title={`Editar ${p.name}`}
                            onClick={() => openEditProduct(p)}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {effectiveTab === "categorias" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-3 rounded-xl border bg-card p-5">
            <h2 className="text-xl font-bold uppercase">Categorias & Subcategorias</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newCatName.trim()) return;
                try {
                  await createCategory(newCatName, newCatParent || null);
                  setNewCatName("");
                  setNewCatParent("");
                  refreshAll();
                  toast.success("Categoria salva!");
                } catch (err) {
                  toast.error(errMsg(err));
                }
              }}
              className="space-y-2"
            >
              <Input
                placeholder="Nome da categoria ou subcategoria (ex: Laticínios, Eletrônicos, Roupas)"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
              />
              <select
                value={newCatParent}
                onChange={(e) => setNewCatParent(e.target.value)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="">Categoria Principal (Raiz)</option>
                {categories
                  .filter((c) => !c.parent_id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      Subcategoria de: {c.name}
                    </option>
                  ))}
              </select>
              <Button type="submit" className="w-full">
                Adicionar Categoria
              </Button>
            </form>

            <div className="space-y-1.5 pt-2">
              {derivedCategories.map(([name, count]) => (
                <div
                  key={`derived-${name}`}
                  className="flex items-center justify-between rounded bg-muted/40 px-3 py-2 text-sm"
                >
                  <span>
                    <strong>{name}</strong>{" "}
                    <span className="text-xs text-muted-foreground">
                      em uso em {plural(count, "produto", "produtos")}, sem cadastro formal
                    </span>
                  </span>
                  <Badge variant="secondary">Em uso</Badge>
                </div>
              ))}
              {categories.map((c) => {
                const parent = categories.find((p) => p.id === c.parent_id);
                return (
                  <div
                    key={c.id}
                    className="flex items-center justify-between rounded bg-muted/40 px-3 py-2 text-sm"
                  >
                    <span>
                      {parent ? (
                        <span className="text-muted-foreground">{parent.name} › </span>
                      ) : null}
                      <strong>{c.name}</strong>
                    </span>
                    <Badge variant="outline">{parent ? "Subcategoria" : "Principal"}</Badge>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-3 rounded-xl border bg-card p-5">
            <h2 className="text-xl font-bold uppercase">Marcas / Fabricantes</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newBrandName.trim()) return;
                try {
                  await createBrand(newBrandName);
                  setNewBrandName("");
                  refreshAll();
                  toast.success("Marca cadastrada!");
                } catch (err) {
                  toast.error(errMsg(err));
                }
              }}
              className="flex gap-2"
            >
              <Input
                placeholder="Nome da marca (ex: Nestlé, Nike, Samsung, Ambev)"
                value={newBrandName}
                onChange={(e) => setNewBrandName(e.target.value)}
              />
              <Button type="submit">Salvar</Button>
            </form>

            <div className="flex flex-wrap gap-2 pt-2">
              {brands.map((b) => (
                <Badge key={b.id} variant="secondary" className="px-3 py-1 text-xs">
                  {b.name}
                </Badge>
              ))}
            </div>
          </div>
        </div>
      )}

      {effectiveTab === "lotes" && (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!batchProductId || !batchNumber.trim()) {
                return void toast.error("Selecione o produto e informe o número do lote.");
              }
              try {
                await createProductBatch({
                  product_id: batchProductId,
                  batch_number: batchNumber,
                  expiration_date: batchExpDate || null,
                  quantity: num(batchQty),
                });
                setBatchNumber("");
                setBatchExpDate("");
                setBatchQty("");
                refreshAll();
                toast.success("Lote registrado!");
              } catch (err) {
                toast.error(errMsg(err));
              }
            }}
            className="grid gap-2 sm:grid-cols-5 rounded-xl border bg-card p-4"
          >
            <select
              value={batchProductId}
              onChange={(e) => setBatchProductId(e.target.value)}
              className="flex h-10 rounded-md border border-input bg-background px-3 text-sm sm:col-span-2"
            >
              <option value="">Selecione o produto...</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <Input
              placeholder="Nº do Lote (ex: L2026-A)"
              value={batchNumber}
              onChange={(e) => setBatchNumber(e.target.value)}
            />
            <Input
              type="date"
              value={batchExpDate}
              onChange={(e) => setBatchExpDate(e.target.value)}
            />
            <div className="flex gap-2">
              <Input
                inputMode="decimal"
                placeholder="Qtd"
                value={batchQty}
                onChange={(e) => setBatchQty(e.target.value)}
              />
              <Button type="submit">Salvar</Button>
            </div>
          </form>

          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full text-sm">
              <thead className="border-b text-left text-muted-foreground">
                <tr>
                  <th className="p-3">Produto</th>
                  <th>Lote</th>
                  <th>Validade</th>
                  <th className="text-right">Quantidade</th>
                  <th className="text-right">Status</th>
                </tr>
              </thead>
              <tbody>
                {batches.map((b) => {
                  const daysLeft = b.expiration_date
                    ? Math.ceil((new Date(b.expiration_date).getTime() - Date.now()) / 86400000)
                    : null;
                  return (
                    <tr key={b.id} className="border-b last:border-0">
                      <td className="p-3 font-medium">{b.products?.name || "Produto"}</td>
                      <td className="font-mono">{b.batch_number}</td>
                      <td>
                        {b.expiration_date
                          ? new Date(b.expiration_date + "T12:00:00").toLocaleDateString("pt-BR")
                          : "Sem validade"}
                      </td>
                      <td className="text-right font-mono">
                        {b.quantity} {b.products?.unit || "UN"}
                      </td>
                      <td className="p-2 text-right">
                        {daysLeft === null ? (
                          <Badge variant="outline">Normal</Badge>
                        ) : daysLeft < 0 ? (
                          <Badge variant="destructive">Vencido ({Math.abs(daysLeft)}d)</Badge>
                        ) : daysLeft <= 15 ? (
                          <Badge className="bg-amber-500 text-black">Vence em {daysLeft}d</Badge>
                        ) : (
                          <Badge variant="secondary">Válido ({daysLeft}d)</Badge>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {effectiveTab === "inventario" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-xl border bg-card p-4">
            <div>
              <h2 className="font-bold uppercase">Inventário Físico em Lote</h2>
              <p className="text-xs text-muted-foreground">
                Digite a quantidade contada na prateleira para os itens desejados e clique em
                Aplicar Inventário.
              </p>
            </div>
            {canMoveStock && <Button onClick={handleApplyInventory}>Aplicar Inventário</Button>}
          </div>

          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full text-sm">
              <thead className="border-b text-left text-muted-foreground">
                <tr>
                  <th className="p-3">Produto</th>
                  <th>Localização</th>
                  <th className="text-right">Sistema</th>
                  <th className="text-right w-40">Contagem Física</th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.id} className="border-b last:border-0">
                    <td className="p-3 font-medium">{p.name}</td>
                    <td className="text-xs text-muted-foreground">{p.location || "—"}</td>
                    <td className="text-right font-mono">
                      {Number(p.stock)} {p.unit}
                    </td>
                    <td className="p-2 text-right">
                      <Input
                        inputMode="decimal"
                        placeholder={String(p.stock)}
                        value={inventoryCounts[p.id] ?? ""}
                        onChange={(e) =>
                          setInventoryCounts((prev) => ({ ...prev, [p.id]: e.target.value }))
                        }
                        className="h-8 text-right font-mono"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {effectiveTab === "reposicao" && (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="border-b text-left text-muted-foreground">
              <tr>
                <th className="p-3">Produto / SKU</th>
                <th className="text-right">Atual</th>
                <th className="text-right">Mínimo</th>
                <th className="text-right">Alvo Ideal</th>
                <th className="text-right">Sugestão Compra</th>
                {canViewCosts && <th className="text-right">Custo Estimado</th>}
              </tr>
            </thead>
            <tbody>
              {replenishmentList.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-muted-foreground">
                    Nenhum item abaixo do estoque mínimo no momento.
                  </td>
                </tr>
              )}
              {replenishmentList.map((item) => (
                <tr key={item.id} className="border-b last:border-0">
                  <td className="p-3">
                    <div className="font-semibold">{item.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {item.brand_name || item.category}
                    </div>
                  </td>
                  <td className="text-right font-mono text-destructive font-bold">
                    {item.stock} {item.unit}
                  </td>
                  <td className="text-right font-mono">
                    {item.min_stock} {item.unit}
                  </td>
                  <td className="text-right font-mono">
                    {item.targetStock} {item.unit}
                  </td>
                  <td className="text-right font-mono font-bold text-emerald-400">
                    +{item.suggestedQty} {item.unit}
                  </td>
                  {canViewCosts && (
                    <td className="text-right font-mono">{brl(item.estimatedCost)}</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {effectiveTab === "precos" && (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="border-b text-left text-muted-foreground">
              <tr>
                <th className="p-3">Data / Hora</th>
                <th>Produto</th>
                {canViewCosts && <th className="text-right">Custo Anterior → Novo</th>}
                <th className="text-right">Preço Anterior → Novo</th>
              </tr>
            </thead>
            <tbody>
              {priceHistory.length === 0 && (
                <tr>
                  <td colSpan={4} className="p-6 text-center text-muted-foreground">
                    Nenhuma alteração de preço registrada ainda.
                  </td>
                </tr>
              )}
              {priceHistory.map((h) => (
                <tr key={h.id} className="border-b last:border-0">
                  <td className="p-3 text-xs">{dateTime(h.created_at)}</td>
                  <td className="font-medium">{h.products?.name || "Produto"}</td>
                  {canViewCosts && (
                    <td className="text-right font-mono text-xs">
                      {brl(h.old_cost)} → <span className="font-semibold">{brl(h.new_cost)}</span>
                    </td>
                  )}
                  <td className="text-right font-mono">
                    {brl(h.old_price)} →{" "}
                    <span className="font-bold text-primary">{brl(h.new_price)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog
        open={Boolean(stockModalProduct)}
        onOpenChange={(o) => {
          if (!o) setStockModalProduct(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="uppercase">
              Movimentação / Avaria — {stockModalProduct?.name}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleStockAdjustment} className="space-y-3">
            <div className="grid grid-cols-5 gap-1.5">
              {[
                { id: "in", label: "Entrada" },
                { id: "out", label: "Saída" },
                { id: "loss", label: "Perda" },
                { id: "damage", label: "Avaria" },
                { id: "adjust", label: "Ajuste Final" },
              ].map((k) => (
                <Button
                  key={k.id}
                  type="button"
                  size="sm"
                  variant={mvKind === k.id ? "default" : "outline"}
                  onClick={() => setMvKind(k.id as typeof mvKind)}
                >
                  {k.label}
                </Button>
              ))}
            </div>
            <Input
              inputMode="decimal"
              placeholder={`Quantidade (${stockModalProduct?.unit || "UN"})`}
              value={mvQty}
              onChange={(e) => setMvQty(e.target.value)}
            />
            <Input
              placeholder={
                mvKind === "loss"
                  ? "Motivo da perda (ex: Quebra, Vencimento)"
                  : mvKind === "damage"
                    ? "Motivo da avaria (sai do disponível, fica no físico)"
                    : "Motivo da movimentação"
              }
              value={mvReason}
              onChange={(e) => setMvReason(e.target.value)}
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setStockModalProduct(null)}>
                Cancelar
              </Button>
              <Button type="submit">Confirmar</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="uppercase">
              {editing ? `Editar Produto — ${editing.name}` : "Novo Produto"}
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSaveProduct} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2 space-y-1">
                <Label className="text-xs">Nome do Produto *</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} required />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">SKU Interno</Label>
                <Input
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  placeholder="Ex: BEB-001"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Código de Barras Principal (EAN)</Label>
                <Input
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  placeholder="789..."
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Categoria</Label>
                <Input
                  list="nexa-categories-list"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="Digite ou escolha..."
                />
                <datalist id="nexa-categories-list">
                  {categoryNames.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Subcategoria</Label>
                <Input
                  value={subcategory}
                  onChange={(e) => setSubcategory(e.target.value)}
                  placeholder="Opcional"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Marca</Label>
                <Input
                  list="nexa-brands-list"
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                  placeholder="Digite ou escolha..."
                />
                <datalist id="nexa-brands-list">
                  {brands.map((b) => (
                    <option key={b.id} value={b.name} />
                  ))}
                </datalist>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Unidade de Medida</Label>
                <select
                  value={unit}
                  onChange={(e) => {
                    const u = e.target.value;
                    setUnit(u);
                    if (u === "KG" || u === "G" || u === "L") setIsWeighted(true);
                  }}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  {PRODUCT_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Localização (Corredor / Prateleira)</Label>
                <Input
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Ex: Corredor B - Prat. 3"
                />
              </div>

              <div className="flex items-center justify-between rounded-lg border p-2.5">
                <Label className="text-xs cursor-pointer">Vendido por peso / fração</Label>
                <input
                  type="checkbox"
                  checked={isWeighted}
                  onChange={(e) => setIsWeighted(e.target.checked)}
                  className="h-4 w-4 accent-primary"
                />
              </div>

              {canViewCosts && (
                <div className="space-y-1">
                  <Label className="text-xs">Custo Unitário (R$)</Label>
                  <Input
                    inputMode="decimal"
                    value={cost}
                    onChange={(e) => setCost(e.target.value)}
                  />
                </div>
              )}

              <div className="space-y-1">
                <Label className="text-xs">Preço de Venda (R$) *</Label>
                <Input
                  inputMode="decimal"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">
                  {editing ? "Estoque Físico (somente leitura)" : "Estoque Inicial (abertura)"}
                </Label>
                <Input
                  inputMode="decimal"
                  value={stock}
                  onChange={(e) => setStock(e.target.value)}
                  readOnly={Boolean(editing)}
                  title={
                    editing
                      ? "Estoque muda pelo botão Estoque / Avaria (movimentação auditável)"
                      : undefined
                  }
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Estoque Mínimo (Alerta)</Label>
                <Input
                  inputMode="decimal"
                  value={minStock}
                  onChange={(e) => setMinStock(e.target.value)}
                />
              </div>

              {advancedStockAccess && (
                <div className="space-y-1">
                  <Label className="text-xs">Estoque Ideal (Reposição)</Label>
                  <Input
                    inputMode="decimal"
                    value={idealStock}
                    onChange={(e) => setIdealStock(e.target.value)}
                  />
                </div>
              )}

              {ecommerceAccess && (
                <div className="space-y-1">
                  <Label className="text-xs">Preço Online / E-commerce (R$)</Label>
                  <Input
                    inputMode="decimal"
                    placeholder="Vazio = preço presencial"
                    value={onlinePrice}
                    onChange={(e) => setOnlinePrice(e.target.value)}
                  />
                </div>
              )}

              {ecommerceAccess && (
                <div className="flex items-center justify-between rounded-lg border p-2.5">
                  <Label className="text-xs cursor-pointer">Sincronizar com e-commerce</Label>
                  <input
                    type="checkbox"
                    checked={syncOnline}
                    onChange={(e) => setSyncOnline(e.target.checked)}
                    className="h-4 w-4 accent-primary"
                  />
                </div>
              )}

              <div className="flex items-center justify-between rounded-lg border p-2.5">
                <Label className="text-xs cursor-pointer">Produto Ativo no PDV</Label>
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="h-4 w-4 accent-primary"
                />
              </div>
            </div>
            {editing && advancedStockAccess && (
              <div className="space-y-4 border-t pt-4">
                <div className="space-y-2">
                  <Label className="text-xs uppercase text-muted-foreground flex items-center gap-1.5">
                    <Barcode className="h-4 w-4" /> Múltiplos Códigos de Barras (
                    {editingBarcodes.length})
                  </Label>
                  <div className="flex gap-2">
                    <Input
                      placeholder="Código adicional (EAN / Caixa)"
                      value={extraBarcode}
                      onChange={(e) => setExtraBarcode(e.target.value)}
                    />
                    <Input
                      placeholder="Rótulo (ex: Caixa c/ 12)"
                      value={extraBarcodeLabel}
                      onChange={(e) => setExtraBarcodeLabel(e.target.value)}
                    />
                    <Button type="button" variant="secondary" onClick={handleAddExtraBarcode}>
                      Adicionar
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {editingBarcodes.map((b) => (
                      <Badge key={b.id} variant="outline" className="gap-1.5 py-1">
                        <span className="font-mono">{b.barcode}</span>
                        {b.label && <span className="text-muted-foreground">({b.label})</span>}
                        <button
                          type="button"
                          onClick={async () => {
                            await removeProductBarcode(b.id);
                            refreshAll();
                          }}
                          className="text-destructive hover:opacity-80"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </Badge>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs uppercase text-muted-foreground">
                    Variações do Produto ({editingVariants.length})
                  </Label>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                    <Input
                      placeholder="Ex: Tam G / Azul"
                      value={varName}
                      onChange={(e) => setVarName(e.target.value)}
                    />
                    <Input
                      placeholder="SKU Var."
                      value={varSku}
                      onChange={(e) => setVarSku(e.target.value)}
                    />
                    <Input
                      placeholder="EAN Var."
                      value={varBarcode}
                      onChange={(e) => setVarBarcode(e.target.value)}
                    />
                    <Input
                      inputMode="decimal"
                      placeholder="Preço (opc)"
                      value={varPrice}
                      onChange={(e) => setVarPrice(e.target.value)}
                    />
                    <div className="flex gap-1">
                      <Input
                        inputMode="decimal"
                        placeholder="Estoque"
                        value={varStock}
                        onChange={(e) => setVarStock(e.target.value)}
                      />
                      <Button type="button" variant="secondary" onClick={handleAddVariant}>
                        +
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-1">
                    {editingVariants.map((v) => (
                      <div
                        key={v.id}
                        className="flex items-center justify-between rounded bg-muted/40 px-2.5 py-1.5 text-xs"
                      >
                        <span>
                          <strong>{v.name}</strong> {v.sku ? `· SKU ${v.sku}` : ""}{" "}
                          {v.barcode ? `· EAN ${v.barcode}` : ""}
                        </span>
                        <div className="flex items-center gap-3">
                          <span>
                            {v.price != null ? brl(v.price) : "Preço padrão"} · Estoque: {v.stock}
                          </span>
                          <button
                            type="button"
                            onClick={async () => {
                              await removeProductVariant(v.id);
                              refreshAll();
                            }}
                            className="text-destructive"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit">Salvar Produto</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(importPreview)} onOpenChange={(o) => !o && setImportPreview(null)}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Conferência de Importação (CSV)</DialogTitle>
          </DialogHeader>
          {importPreview && (
            <div className="space-y-3 text-xs">
              <div className="flex gap-2">
                <Badge variant="outline">
                  {plural(importPreview.rows.length, "linha", "linhas")}
                </Badge>
                <Badge variant={importPreview.hasErrors ? "destructive" : "default"}>
                  {plural(
                    importPreview.issues.filter((i) => i.severity === "erro").length,
                    "erro",
                    "erros",
                  )}
                </Badge>
                <Badge variant="secondary">
                  {plural(
                    importPreview.issues.filter((i) => i.severity === "aviso").length,
                    "aviso",
                    "avisos",
                  )}
                </Badge>
              </div>
              {importPreview.issues.length > 0 && (
                <div className="rounded border p-2 max-h-36 overflow-y-auto space-y-1">
                  {importPreview.issues.map((iss, i) => (
                    <div
                      key={i}
                      className={
                        iss.severity === "erro" ? "text-destructive font-medium" : "text-amber-500"
                      }
                    >
                      Linha {iss.line} [{iss.field}]: {iss.message}
                    </div>
                  ))}
                </div>
              )}
              <div className="rounded border overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b bg-muted/50">
                      <th className="p-2">Linha</th>
                      <th className="p-2">SKU</th>
                      <th className="p-2">Barras</th>
                      <th className="p-2">Nome</th>
                      <th className="p-2">Preço</th>
                      {canViewCosts && <th className="p-2">Custo</th>}
                      <th className="p-2">Estoque</th>
                    </tr>
                  </thead>
                  <tbody>
                    {importPreview.rows.slice(0, 30).map((r) => (
                      <tr key={r.line} className="border-b">
                        <td className="p-2">{r.line}</td>
                        <td className="p-2 font-mono">{r.sku || "-"}</td>
                        <td className="p-2 font-mono">{r.barcode || "-"}</td>
                        <td className="p-2">{r.name}</td>
                        <td className="p-2">{brl(r.price)}</td>
                        {canViewCosts && (
                          <td className="p-2">{r.cost !== null ? brl(r.cost) : "Ausente"}</td>
                        )}
                        <td className="p-2">
                          {r.stock} {r.unit}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setImportPreview(null)}>
                  Cancelar
                </Button>
                <Button
                  type="button"
                  disabled={importPreview.hasErrors || !importPreview.rows.length || importingCsv}
                  onClick={handleConfirmCsvImport}
                >
                  {importingCsv ? "Importando..." : "Confirmar Importação"}
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
