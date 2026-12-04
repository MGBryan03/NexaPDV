import { r as __toESM } from "../_runtime.mjs";
import { n as getCurrentCompanyId, r as supabase } from "./client-DFD_BGiH.mjs";
import { i as errMsg, n as brl, r as dateTime } from "./format-DnxzoqY8.mjs";
import { u as require_react } from "../_libs/@floating-ui/react-dom+[...].mjs";
import { o as require_jsx_runtime } from "../_libs/@radix-ui/react-collection+[...].mjs";
import { t as Button } from "./button-DRsC1qZi.mjs";
import { t as Input } from "./input-DUWl3pXP.mjs";
import { t as Label } from "./label-CCzcfsNp.mjs";
import { n as toast } from "../_libs/sonner.mjs";
import { $ as PackageCheck, E as ShoppingBag, F as Scale, Ft as Download, J as Pencil, N as Search, W as Plus, Wt as ClipboardCheck, _ as Trash2, d as Upload, fn as Barcode, m as TriangleAlert, mt as Layers, sn as CalendarClock, vt as History, y as Tags } from "../_libs/lucide-react.mjs";
import { r as productsQuery } from "./data-DAfYwtMx.mjs";
import { i as useQueryClient, n as useQuery } from "../_libs/tanstack__react-query.mjs";
import { t as usePermissions } from "./usePermissions-f2j8XPXu.mjs";
import { t as Badge } from "./badge-D38b0D5K.mjs";
import { a as DialogHeader, i as DialogFooter, n as DialogContent, o as DialogTitle, t as Dialog } from "./dialog-BPffzP9G.mjs";
import { a as createProductBatch, c as fetchBrands, d as fetchProductBatches, f as removeProductBarcode, i as createCategory, l as fetchCategories, n as addProductVariant, o as fetchAllProductBarcodes, p as removeProductVariant, r as createBrand, s as fetchAllProductVariants, t as addProductBarcode, u as fetchPriceHistory } from "./catalog.repository-DiQ4ZDwj.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/produtos-CpP2VHFr.mjs
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
var PRODUCT_UNITS = [
	"UN",
	"KG",
	"G",
	"L",
	"ML",
	"CX",
	"PCT",
	"M",
	"PAR"
];
function exportCatalogToCsv(products) {
	const headers = [
		"SKU",
		"Codigo_Barras",
		"Nome",
		"Categoria",
		"Subcategoria",
		"Marca",
		"Unidade",
		"Por_Peso",
		"Localizacao",
		"Custo",
		"Preco_Venda",
		"Estoque_Atual",
		"Estoque_Minimo",
		"Estoque_Ideal",
		"Ativo"
	];
	const rows = products.map((p) => [
		p.sku || "",
		p.barcode || "",
		`"${(p.name || "").replace(/"/g, "\"\"")}"`,
		`"${(p.category || "").replace(/"/g, "\"\"")}"`,
		`"${(p.subcategory || "").replace(/"/g, "\"\"")}"`,
		`"${(p.brand_name || "").replace(/"/g, "\"\"")}"`,
		p.unit || "UN",
		p.is_weighted ? "SIM" : "NAO",
		`"${(p.location || "").replace(/"/g, "\"\"")}"`,
		String(p.cost ?? 0).replace(".", ","),
		String(p.price ?? 0).replace(".", ","),
		String(p.stock ?? 0).replace(".", ","),
		String(p.min_stock ?? 0).replace(".", ","),
		String(p.ideal_stock ?? 0).replace(".", ","),
		p.active ? "SIM" : "NAO"
	]);
	const csvContent = "﻿" + [headers.join(";"), ...rows.map((r) => r.join(";"))].join("\n");
	const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = `catalogo-nexapdv-${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}.csv`;
	a.click();
	URL.revokeObjectURL(url);
}
async function importCatalogFromCsvText(text) {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
	if (lines.length < 2) throw new Error("A planilha está vazia ou sem linhas de dados.");
	const sep = lines[0].includes(";") ? ";" : ",";
	const parseNum = (v) => Math.max(0, Number((v || "0").replace(/"/g, "").replace(",", ".")) || 0);
	const cleanStr = (v) => (v || "").replace(/^"|"$/g, "").trim();
	const records = lines.slice(1).map((line) => {
		const cols = line.split(sep);
		const unit = cleanStr(cols[6]).toUpperCase() || "UN";
		const weightedFlag = cleanStr(cols[7]).toUpperCase();
		return {
			company_id: companyId,
			sku: cleanStr(cols[0]) || null,
			barcode: cleanStr(cols[1]) || null,
			name: cleanStr(cols[2]) || "Produto Importado",
			category: cleanStr(cols[3]) || "Geral",
			subcategory: cleanStr(cols[4]) || null,
			brand_name: cleanStr(cols[5]) || null,
			unit,
			is_weighted: weightedFlag === "SIM" || weightedFlag === "TRUE" || unit === "KG" || unit === "G",
			location: cleanStr(cols[8]) || null,
			cost: parseNum(cols[9]),
			price: parseNum(cols[10]),
			stock: parseNum(cols[11]),
			min_stock: parseNum(cols[12]),
			ideal_stock: parseNum(cols[13]),
			active: cleanStr(cols[14]).toUpperCase() !== "NAO"
		};
	});
	const { error } = await supabase.from("products").insert(records);
	if (error) throw error;
	return records.length;
}
function computeReplenishmentSuggestions(products) {
	return products.filter((p) => p.active && Number(p.stock) <= Number(p.min_stock)).map((p) => {
		const target = Number(p.ideal_stock) > Number(p.min_stock) ? Number(p.ideal_stock) : Math.max(1, Number(p.min_stock) * 2);
		const suggestedQty = Math.max(1, Number((target - Number(p.stock)).toFixed(3)));
		const estimatedCost = Number((suggestedQty * Number(p.cost || 0)).toFixed(2));
		return {
			...p,
			targetStock: target,
			suggestedQty,
			estimatedCost
		};
	}).sort((a, b) => Number(a.stock) - Number(b.stock));
}
var num = (v) => Math.max(0, Number(v.replace(",", ".")) || 0);
function ProdutosPage20() {
	const qc = useQueryClient();
	const { canManageProducts, canMoveStock, canViewCosts, hasPlanPro, hasPlanBusiness } = usePermissions();
	const { data: rawProducts = [] } = useQuery(productsQuery);
	const products = rawProducts;
	const { data: categories = [] } = useQuery({
		queryKey: ["product-categories"],
		queryFn: fetchCategories
	});
	const { data: brands = [] } = useQuery({
		queryKey: ["product-brands"],
		queryFn: fetchBrands
	});
	const { data: allBarcodes = [] } = useQuery({
		queryKey: ["product-barcodes"],
		queryFn: fetchAllProductBarcodes
	});
	const { data: allVariants = [] } = useQuery({
		queryKey: ["product-variants"],
		queryFn: fetchAllProductVariants
	});
	const { data: batches = [] } = useQuery({
		queryKey: ["product-batches"],
		queryFn: fetchProductBatches
	});
	const { data: priceHistory = [] } = useQuery({
		queryKey: ["product-price-history"],
		queryFn: () => fetchPriceHistory(80)
	});
	const [tab, setTab] = (0, import_react.useState)("catalogo");
	const [search, setSearch] = (0, import_react.useState)("");
	const [catFilter, setCatFilter] = (0, import_react.useState)("all");
	const [onlyCritical, setOnlyCritical] = (0, import_react.useState)(false);
	const [modalOpen, setModalOpen] = (0, import_react.useState)(false);
	const [editing, setEditing] = (0, import_react.useState)(null);
	const [name, setName] = (0, import_react.useState)("");
	const [sku, setSku] = (0, import_react.useState)("");
	const [barcode, setBarcode] = (0, import_react.useState)("");
	const [category, setCategory] = (0, import_react.useState)("");
	const [subcategory, setSubcategory] = (0, import_react.useState)("");
	const [brandName, setBrandName] = (0, import_react.useState)("");
	const [unit, setUnit] = (0, import_react.useState)("UN");
	const [isWeighted, setIsWeighted] = (0, import_react.useState)(false);
	const [location, setLocation] = (0, import_react.useState)("");
	const [cost, setCost] = (0, import_react.useState)("");
	const [price, setPrice] = (0, import_react.useState)("");
	const [stock, setStock] = (0, import_react.useState)("");
	const [minStock, setMinStock] = (0, import_react.useState)("5");
	const [idealStock, setIdealStock] = (0, import_react.useState)("15");
	const [active, setActive] = (0, import_react.useState)(true);
	const [extraBarcode, setExtraBarcode] = (0, import_react.useState)("");
	const [extraBarcodeLabel, setExtraBarcodeLabel] = (0, import_react.useState)("");
	const [varName, setVarName] = (0, import_react.useState)("");
	const [varSku, setVarSku] = (0, import_react.useState)("");
	const [varBarcode, setVarBarcode] = (0, import_react.useState)("");
	const [varPrice, setVarPrice] = (0, import_react.useState)("");
	const [varStock, setVarStock] = (0, import_react.useState)("");
	const [stockModalProduct, setStockModalProduct] = (0, import_react.useState)(null);
	const [mvKind, setMvKind] = (0, import_react.useState)("in");
	const [mvQty, setMvQty] = (0, import_react.useState)("");
	const [mvReason, setMvReason] = (0, import_react.useState)("");
	const [newCatName, setNewCatName] = (0, import_react.useState)("");
	const [newCatParent, setNewCatParent] = (0, import_react.useState)("");
	const [newBrandName, setNewBrandName] = (0, import_react.useState)("");
	const [batchProductId, setBatchProductId] = (0, import_react.useState)("");
	const [batchNumber, setBatchNumber] = (0, import_react.useState)("");
	const [batchExpDate, setBatchExpDate] = (0, import_react.useState)("");
	const [batchQty, setBatchQty] = (0, import_react.useState)("");
	const [inventoryCounts, setInventoryCounts] = (0, import_react.useState)({});
	const fileInputRef = (0, import_react.useRef)(null);
	const refreshAll = () => {
		qc.invalidateQueries({ queryKey: ["products"] });
		qc.invalidateQueries({ queryKey: ["product-categories"] });
		qc.invalidateQueries({ queryKey: ["product-brands"] });
		qc.invalidateQueries({ queryKey: ["product-barcodes"] });
		qc.invalidateQueries({ queryKey: ["product-variants"] });
		qc.invalidateQueries({ queryKey: ["product-batches"] });
		qc.invalidateQueries({ queryKey: ["product-price-history"] });
	};
	const categoryNames = (0, import_react.useMemo)(() => {
		const set = /* @__PURE__ */ new Set();
		categories.filter((c) => !c.parent_id).forEach((c) => set.add(c.name));
		products.forEach((p) => {
			if (p.category) set.add(p.category);
		});
		return Array.from(set).sort();
	}, [categories, products]);
	const criticalProducts = (0, import_react.useMemo)(() => products.filter((p) => p.active && Number(p.stock) <= Number(p.min_stock)), [products]);
	const replenishmentList = (0, import_react.useMemo)(() => computeReplenishmentSuggestions(products), [products]);
	const filteredProducts = (0, import_react.useMemo)(() => {
		const q = search.trim().toLowerCase();
		return products.filter((p) => {
			if (onlyCritical && Number(p.stock) > Number(p.min_stock)) return false;
			if (catFilter !== "all" && p.category !== catFilter) return false;
			if (!q) return true;
			const extraMatch = allBarcodes.some((b) => b.product_id === p.id && b.barcode.toLowerCase().includes(q));
			return p.name.toLowerCase().includes(q) || p.sku?.toLowerCase().includes(q) || p.barcode?.toLowerCase().includes(q) || p.brand_name?.toLowerCase().includes(q) || p.location?.toLowerCase().includes(q) || extraMatch;
		});
	}, [
		products,
		search,
		catFilter,
		onlyCritical,
		allBarcodes
	]);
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
		setStock("0");
		setMinStock("5");
		setIdealStock("15");
		setActive(true);
		setModalOpen(true);
	}
	function openEditProduct(p) {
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
	async function handleSaveProduct(e) {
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
				stock: num(stock),
				min_stock: num(minStock),
				ideal_stock: num(idealStock),
				active
			};
			if (editing) {
				const { error } = await supabase.from("products").update(payload).eq("id", editing.id);
				if (error) throw error;
				toast.success("Produto atualizado!");
			} else {
				const { error } = await supabase.from("products").insert(payload);
				if (error) throw error;
				toast.success("Produto cadastrado!");
			}
			setModalOpen(false);
			refreshAll();
		} catch (err) {
			toast.error(errMsg(err));
		}
	}
	async function handleStockAdjustment(e) {
		e.preventDefault();
		if (!stockModalProduct) return;
		const q = num(mvQty);
		if (q <= 0 && mvKind !== "adjust") return void toast.error("Informe uma quantidade válida.");
		try {
			const reasonText = mvKind === "loss" ? `[PERDA/AVARIA] ${mvReason.trim() || "Quebra/Vencimento"}` : mvReason.trim();
			const { error } = await supabase.rpc("adjust_stock", {
				_kind: mvKind,
				_product: stockModalProduct.id,
				_qty: q,
				_reason: reasonText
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
				stock: num(varStock)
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
	async function handleCsvUpload(e) {
		const file = e.target.files?.[0];
		if (!file) return;
		try {
			const count = await importCatalogFromCsvText(await file.text());
			toast.success(`${count} produtos importados com sucesso!`);
			refreshAll();
		} catch (err) {
			toast.error(errMsg(err));
		} finally {
			e.target.value = "";
		}
	}
	async function handleApplyInventory() {
		if (!canMoveStock) {
			toast.error("Seu cargo não tem permissão para movimentar estoque.");
			return;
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
					_reason: "Inventário físico em lote"
				});
				if (error) throw error;
			}
			setInventoryCounts({});
			refreshAll();
			toast.success(`Inventário aplicado em ${entries.length} produto(s)!`);
		} catch (err) {
			toast.error(errMsg(err));
		}
	}
	const editingBarcodes = (0, import_react.useMemo)(() => editing ? allBarcodes.filter((b) => b.product_id === editing.id) : [], [editing, allBarcodes]);
	const editingVariants = (0, import_react.useMemo)(() => editing ? allVariants.filter((v) => v.product_id === editing.id) : [], [editing, allVariants]);
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "space-y-5",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-wrap items-center justify-between gap-3",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
					className: "text-4xl font-bold uppercase",
					children: "Produtos & Estoque 2.0"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "text-muted-foreground",
					children: "Catálogo multi-segmento com SKU, variações, múltiplos códigos, lotes/validade, inventário e reposição."
				})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex flex-wrap items-center gap-2",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
							ref: fileInputRef,
							type: "file",
							accept: ".csv,.txt",
							className: "hidden",
							onChange: handleCsvUpload
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
							type: "button",
							size: "sm",
							variant: "outline",
							onClick: () => exportCatalogToCsv(products),
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Download, { className: "h-4 w-4 mr-1.5" }), " Exportar CSV/Excel"]
						}),
						canManageProducts && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
							type: "button",
							size: "sm",
							variant: "outline",
							onClick: () => fileInputRef.current?.click(),
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Upload, { className: "h-4 w-4 mr-1.5" }), " Importar CSV/Excel"]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
							size: "sm",
							onClick: openNewProduct,
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plus, { className: "h-4 w-4 mr-1.5" }), " Novo Produto"]
						})] })
					]
				})]
			}),
			criticalProducts.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center gap-2 text-amber-300 font-medium",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(TriangleAlert, { className: "h-5 w-5 shrink-0" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [
						"Alerta de estoque crítico: ",
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: criticalProducts.length }),
						" produto(s) abaixo ou no limite mínimo!"
					] })]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
					size: "sm",
					variant: "secondary",
					onClick: () => {
						setTab("catalogo");
						setOnlyCritical((v) => !v);
					},
					children: onlyCritical ? "Mostrar Todos" : "Filtrar Críticos"
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "flex flex-wrap gap-1.5",
				children: [
					{
						id: "catalogo",
						label: `Catálogo (${products.length})`,
						icon: Layers,
						visible: true
					},
					{
						id: "categorias",
						label: "Categorias & Marcas",
						icon: Tags,
						visible: true
					},
					{
						id: "lotes",
						label: `Lotes & Validade (${batches.length})`,
						icon: CalendarClock,
						visible: hasPlanBusiness
					},
					{
						id: "inventario",
						label: "Inventário Físico",
						icon: ClipboardCheck,
						visible: hasPlanPro && canMoveStock
					},
					{
						id: "reposicao",
						label: `Sugestão Reposição (${replenishmentList.length})`,
						icon: ShoppingBag,
						visible: hasPlanPro
					},
					{
						id: "precos",
						label: "Histórico de Preços",
						icon: History,
						visible: hasPlanPro
					}
				].filter((item) => item.visible).map((item) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
					size: "sm",
					variant: tab === item.id ? "default" : "outline",
					onClick: () => setTab(item.id),
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(item.icon, { className: "h-4 w-4 mr-1.5" }), item.label]
				}, item.id))
			}),
			tab === "catalogo" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "space-y-3",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex flex-wrap gap-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "relative flex-1 min-w-[240px]",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Search, { className: "absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
							value: search,
							onChange: (e) => setSearch(e.target.value),
							placeholder: "Buscar por nome, SKU, código de barras, marca ou localização...",
							className: "pl-9"
						})]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
						value: catFilter,
						onChange: (e) => setCatFilter(e.target.value),
						className: "flex h-10 rounded-md border border-input bg-background px-3 text-sm",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
							value: "all",
							children: "Todas as Categorias"
						}), categoryNames.map((c) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
							value: c,
							children: c
						}, c))]
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "overflow-x-auto rounded-xl border bg-card",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
						className: "w-full text-sm",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", {
							className: "border-b text-left text-muted-foreground",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "p-3",
									children: "Produto / SKU"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", { children: "Categoria / Marca" }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", { children: "Localização" }),
								canViewCosts && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "text-right",
									children: "Custo"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "text-right",
									children: "Preço"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "text-right",
									children: "Estoque"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "text-right",
									children: "Ações"
								})
							] })
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", { children: filteredProducts.map((p) => {
							const isLow = Number(p.stock) <= Number(p.min_stock);
							const extraCount = allBarcodes.filter((b) => b.product_id === p.id).length;
							const varCount = allVariants.filter((v) => v.product_id === p.id).length;
							return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
								className: "border-b last:border-0",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
										className: "p-3",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "font-semibold flex items-center gap-1.5",
											children: [
												p.name,
												p.is_weighted && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Badge, {
													variant: "outline",
													className: "text-[10px] gap-1",
													children: [
														/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Scale, { className: "h-3 w-3" }),
														" Peso (",
														p.unit,
														")"
													]
												}),
												varCount > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Badge, {
													variant: "secondary",
													className: "text-[10px]",
													children: [varCount, " var."]
												})
											]
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "text-xs text-muted-foreground font-mono",
											children: [
												p.sku ? `SKU: ${p.sku} · ` : "",
												p.barcode || "Sem EAN",
												extraCount > 0 ? ` (+${extraCount} cód.)` : ""
											]
										})]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
										className: "text-xs",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [p.category, p.subcategory ? ` › ${p.subcategory}` : ""] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
											className: "text-muted-foreground",
											children: p.brand_name || "—"
										})]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "text-xs text-muted-foreground",
										children: p.location || "—"
									}),
									canViewCosts && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "text-right font-mono text-xs",
										children: brl(p.cost)
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
										className: "text-right font-mono font-bold text-primary",
										children: [
											brl(p.price),
											"/",
											p.unit
										]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "text-right font-mono",
										children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
											className: isLow ? "text-destructive font-bold" : "font-semibold",
											children: [
												Number(p.stock),
												" ",
												p.unit
											]
										})
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
										className: "p-2 text-right whitespace-nowrap space-x-1",
										children: [canMoveStock && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
											size: "sm",
											variant: "outline",
											onClick: () => {
												setStockModalProduct(p);
												setMvKind("in");
												setMvQty("");
												setMvReason("");
											},
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(PackageCheck, { className: "h-4 w-4 mr-1" }), " Estoque / Avaria"]
										}), canManageProducts && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
											size: "icon",
											variant: "ghost",
											onClick: () => openEditProduct(p),
											children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Pencil, { className: "h-4 w-4" })
										})]
									})
								]
							}, p.id);
						}) })]
					})
				})]
			}),
			tab === "categorias" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid gap-4 lg:grid-cols-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "space-y-3 rounded-xl border bg-card p-5",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "text-xl font-bold uppercase",
							children: "Categorias & Subcategorias"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
							onSubmit: async (e) => {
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
							},
							className: "space-y-2",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									placeholder: "Nome da categoria ou subcategoria (ex: Laticínios, Eletrônicos, Roupas)",
									value: newCatName,
									onChange: (e) => setNewCatName(e.target.value)
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
									value: newCatParent,
									onChange: (e) => setNewCatParent(e.target.value),
									className: "flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
										value: "",
										children: "Categoria Principal (Raiz)"
									}), categories.filter((c) => !c.parent_id).map((c) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("option", {
										value: c.id,
										children: ["Subcategoria de: ", c.name]
									}, c.id))]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
									type: "submit",
									className: "w-full",
									children: "Adicionar Categoria"
								})
							]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "space-y-1.5 pt-2",
							children: categories.map((c) => {
								const parent = categories.find((p) => p.id === c.parent_id);
								return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center justify-between rounded bg-muted/40 px-3 py-2 text-sm",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [parent ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
										className: "text-muted-foreground",
										children: [parent.name, " › "]
									}) : null, /* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: c.name })] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
										variant: "outline",
										children: parent ? "Subcategoria" : "Principal"
									})]
								}, c.id);
							})
						})
					]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "space-y-3 rounded-xl border bg-card p-5",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "text-xl font-bold uppercase",
							children: "Marcas / Fabricantes"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
							onSubmit: async (e) => {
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
							},
							className: "flex gap-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
								placeholder: "Nome da marca (ex: Nestlé, Nike, Samsung, Ambev)",
								value: newBrandName,
								onChange: (e) => setNewBrandName(e.target.value)
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
								type: "submit",
								children: "Salvar"
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "flex flex-wrap gap-2 pt-2",
							children: brands.map((b) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
								variant: "secondary",
								className: "px-3 py-1 text-xs",
								children: b.name
							}, b.id))
						})
					]
				})]
			}),
			tab === "lotes" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "space-y-4",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
					onSubmit: async (e) => {
						e.preventDefault();
						if (!batchProductId || !batchNumber.trim()) {
							toast.error("Selecione o produto e informe o número do lote.");
							return;
						}
						try {
							await createProductBatch({
								product_id: batchProductId,
								batch_number: batchNumber,
								expiration_date: batchExpDate || null,
								quantity: num(batchQty)
							});
							setBatchNumber("");
							setBatchExpDate("");
							setBatchQty("");
							refreshAll();
							toast.success("Lote registrado!");
						} catch (err) {
							toast.error(errMsg(err));
						}
					},
					className: "grid gap-2 sm:grid-cols-5 rounded-xl border bg-card p-4",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
							value: batchProductId,
							onChange: (e) => setBatchProductId(e.target.value),
							className: "flex h-10 rounded-md border border-input bg-background px-3 text-sm sm:col-span-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
								value: "",
								children: "Selecione o produto..."
							}), products.map((p) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
								value: p.id,
								children: p.name
							}, p.id))]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
							placeholder: "Nº do Lote (ex: L2026-A)",
							value: batchNumber,
							onChange: (e) => setBatchNumber(e.target.value)
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
							type: "date",
							value: batchExpDate,
							onChange: (e) => setBatchExpDate(e.target.value)
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex gap-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
								inputMode: "decimal",
								placeholder: "Qtd",
								value: batchQty,
								onChange: (e) => setBatchQty(e.target.value)
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
								type: "submit",
								children: "Salvar"
							})]
						})
					]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "overflow-x-auto rounded-xl border bg-card",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
						className: "w-full text-sm",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", {
							className: "border-b text-left text-muted-foreground",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "p-3",
									children: "Produto"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", { children: "Lote" }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", { children: "Validade" }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "text-right",
									children: "Quantidade"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "text-right",
									children: "Status"
								})
							] })
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", { children: batches.map((b) => {
							const daysLeft = b.expiration_date ? Math.ceil((new Date(b.expiration_date).getTime() - Date.now()) / 864e5) : null;
							return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
								className: "border-b last:border-0",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "p-3 font-medium",
										children: b.products?.name || "Produto"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "font-mono",
										children: b.batch_number
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", { children: b.expiration_date ? (/* @__PURE__ */ new Date(b.expiration_date + "T12:00:00")).toLocaleDateString("pt-BR") : "Sem validade" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
										className: "text-right font-mono",
										children: [
											b.quantity,
											" ",
											b.products?.unit || "UN"
										]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "p-2 text-right",
										children: daysLeft === null ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
											variant: "outline",
											children: "Normal"
										}) : daysLeft < 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Badge, {
											variant: "destructive",
											children: [
												"Vencido (",
												Math.abs(daysLeft),
												"d)"
											]
										}) : daysLeft <= 15 ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Badge, {
											className: "bg-amber-500 text-black",
											children: [
												"Vence em ",
												daysLeft,
												"d"
											]
										}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Badge, {
											variant: "secondary",
											children: [
												"Válido (",
												daysLeft,
												"d)"
											]
										})
									})
								]
							}, b.id);
						}) })]
					})
				})]
			}),
			tab === "inventario" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "space-y-3",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center justify-between rounded-xl border bg-card p-4",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
						className: "font-bold uppercase",
						children: "Inventário Físico em Lote"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-xs text-muted-foreground",
						children: "Digite a quantidade contada na prateleira para os itens desejados e clique em Aplicar Inventário."
					})] }), canMoveStock && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
						onClick: handleApplyInventory,
						children: "Aplicar Inventário"
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "overflow-x-auto rounded-xl border bg-card",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
						className: "w-full text-sm",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", {
							className: "border-b text-left text-muted-foreground",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "p-3",
									children: "Produto"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", { children: "Localização" }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "text-right",
									children: "Sistema"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "text-right w-40",
									children: "Contagem Física"
								})
							] })
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", { children: products.map((p) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
							className: "border-b last:border-0",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "p-3 font-medium",
									children: p.name
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "text-xs text-muted-foreground",
									children: p.location || "—"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
									className: "text-right font-mono",
									children: [
										Number(p.stock),
										" ",
										p.unit
									]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "p-2 text-right",
									children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
										inputMode: "decimal",
										placeholder: String(p.stock),
										value: inventoryCounts[p.id] ?? "",
										onChange: (e) => setInventoryCounts((prev) => ({
											...prev,
											[p.id]: e.target.value
										})),
										className: "h-8 text-right font-mono"
									})
								})
							]
						}, p.id)) })]
					})
				})]
			}),
			tab === "reposicao" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "overflow-x-auto rounded-xl border bg-card",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
					className: "w-full text-sm",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", {
						className: "border-b text-left text-muted-foreground",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
								className: "p-3",
								children: "Produto / SKU"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
								className: "text-right",
								children: "Atual"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
								className: "text-right",
								children: "Mínimo"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
								className: "text-right",
								children: "Alvo Ideal"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
								className: "text-right",
								children: "Sugestão Compra"
							}),
							canViewCosts && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
								className: "text-right",
								children: "Custo Estimado"
							})
						] })
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tbody", { children: [replenishmentList.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tr", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
						colSpan: 6,
						className: "p-6 text-center text-muted-foreground",
						children: "Nenhum item abaixo do estoque mínimo no momento."
					}) }), replenishmentList.map((item) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
						className: "border-b last:border-0",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
								className: "p-3",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "font-semibold",
									children: item.name
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "text-xs text-muted-foreground",
									children: item.brand_name || item.category
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
								className: "text-right font-mono text-destructive font-bold",
								children: [
									item.stock,
									" ",
									item.unit
								]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
								className: "text-right font-mono",
								children: [
									item.min_stock,
									" ",
									item.unit
								]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
								className: "text-right font-mono",
								children: [
									item.targetStock,
									" ",
									item.unit
								]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
								className: "text-right font-mono font-bold text-emerald-400",
								children: [
									"+",
									item.suggestedQty,
									" ",
									item.unit
								]
							}),
							canViewCosts && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
								className: "text-right font-mono",
								children: brl(item.estimatedCost)
							})
						]
					}, item.id))] })]
				})
			}),
			tab === "precos" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "overflow-x-auto rounded-xl border bg-card",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
					className: "w-full text-sm",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", {
						className: "border-b text-left text-muted-foreground",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
								className: "p-3",
								children: "Data / Hora"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", { children: "Produto" }),
							canViewCosts && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
								className: "text-right",
								children: "Custo Anterior → Novo"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
								className: "text-right",
								children: "Preço Anterior → Novo"
							})
						] })
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tbody", { children: [priceHistory.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tr", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
						colSpan: 4,
						className: "p-6 text-center text-muted-foreground",
						children: "Nenhuma alteração de preço registrada ainda."
					}) }), priceHistory.map((h) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
						className: "border-b last:border-0",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
								className: "p-3 text-xs",
								children: dateTime(h.created_at)
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
								className: "font-medium",
								children: h.products?.name || "Produto"
							}),
							canViewCosts && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
								className: "text-right font-mono text-xs",
								children: [
									brl(h.old_cost),
									" → ",
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "font-semibold",
										children: brl(h.new_cost)
									})
								]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
								className: "text-right font-mono",
								children: [
									brl(h.old_price),
									" →",
									" ",
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "font-bold text-primary",
										children: brl(h.new_price)
									})
								]
							})
						]
					}, h.id))] })]
				})
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Dialog, {
				open: Boolean(stockModalProduct),
				onOpenChange: (o) => {
					if (!o) setStockModalProduct(null);
				},
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogContent, {
					className: "max-w-md",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogHeader, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogTitle, {
						className: "uppercase",
						children: ["Movimentação / Avaria — ", stockModalProduct?.name]
					}) }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
						onSubmit: handleStockAdjustment,
						className: "space-y-3",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "grid grid-cols-4 gap-1.5",
								children: [
									{
										id: "in",
										label: "Entrada"
									},
									{
										id: "out",
										label: "Saída"
									},
									{
										id: "loss",
										label: "Perda/Avaria"
									},
									{
										id: "adjust",
										label: "Ajuste Final"
									}
								].map((k) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
									type: "button",
									size: "sm",
									variant: mvKind === k.id ? "default" : "outline",
									onClick: () => setMvKind(k.id),
									children: k.label
								}, k.id))
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
								inputMode: "decimal",
								placeholder: `Quantidade (${stockModalProduct?.unit || "UN"})`,
								value: mvQty,
								onChange: (e) => setMvQty(e.target.value)
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
								placeholder: mvKind === "loss" ? "Motivo da perda (ex: Quebra, Vencimento)" : "Observação (opcional)",
								value: mvReason,
								onChange: (e) => setMvReason(e.target.value)
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogFooter, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
								type: "button",
								variant: "outline",
								onClick: () => setStockModalProduct(null),
								children: "Cancelar"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
								type: "submit",
								children: "Confirmar"
							})] })
						]
					})]
				})
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Dialog, {
				open: modalOpen,
				onOpenChange: setModalOpen,
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogContent, {
					className: "max-w-2xl max-h-[90vh] overflow-y-auto",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogHeader, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogTitle, {
						className: "uppercase",
						children: editing ? `Editar Produto — ${editing.name}` : "Novo Produto"
					}) }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
						onSubmit: handleSaveProduct,
						className: "space-y-4",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "grid gap-3 sm:grid-cols-2",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "sm:col-span-2 space-y-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-xs",
											children: "Nome do Produto *"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											value: name,
											onChange: (e) => setName(e.target.value),
											required: true
										})]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-xs",
											children: "SKU Interno"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											value: sku,
											onChange: (e) => setSku(e.target.value),
											placeholder: "Ex: BEB-001"
										})]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-xs",
											children: "Código de Barras Principal (EAN)"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											value: barcode,
											onChange: (e) => setBarcode(e.target.value),
											placeholder: "789..."
										})]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1",
										children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
												className: "text-xs",
												children: "Categoria"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
												list: "nexa-categories-list",
												value: category,
												onChange: (e) => setCategory(e.target.value),
												placeholder: "Digite ou escolha..."
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("datalist", {
												id: "nexa-categories-list",
												children: categoryNames.map((c) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", { value: c }, c))
											})
										]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-xs",
											children: "Subcategoria"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											value: subcategory,
											onChange: (e) => setSubcategory(e.target.value),
											placeholder: "Opcional"
										})]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1",
										children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
												className: "text-xs",
												children: "Marca"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
												list: "nexa-brands-list",
												value: brandName,
												onChange: (e) => setBrandName(e.target.value),
												placeholder: "Digite ou escolha..."
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("datalist", {
												id: "nexa-brands-list",
												children: brands.map((b) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", { value: b.name }, b.id))
											})
										]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-xs",
											children: "Unidade de Medida"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("select", {
											value: unit,
											onChange: (e) => {
												const u = e.target.value;
												setUnit(u);
												if (u === "KG" || u === "G" || u === "L") setIsWeighted(true);
											},
											className: "flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm",
											children: PRODUCT_UNITS.map((u) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
												value: u,
												children: u
											}, u))
										})]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-xs",
											children: "Localização (Corredor / Prateleira)"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											value: location,
											onChange: (e) => setLocation(e.target.value),
											placeholder: "Ex: Corredor B - Prat. 3"
										})]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "flex items-center justify-between rounded-lg border p-2.5",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-xs cursor-pointer",
											children: "Vendido por peso / fração"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
											type: "checkbox",
											checked: isWeighted,
											onChange: (e) => setIsWeighted(e.target.checked),
											className: "h-4 w-4 accent-primary"
										})]
									}),
									canViewCosts && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-xs",
											children: "Custo Unitário (R$)"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											inputMode: "decimal",
											value: cost,
											onChange: (e) => setCost(e.target.value)
										})]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-xs",
											children: "Preço de Venda (R$) *"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											inputMode: "decimal",
											value: price,
											onChange: (e) => setPrice(e.target.value),
											required: true
										})]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-xs",
											children: "Estoque Atual"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											inputMode: "decimal",
											value: stock,
											onChange: (e) => setStock(e.target.value)
										})]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-xs",
											children: "Estoque Mínimo (Alerta)"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											inputMode: "decimal",
											value: minStock,
											onChange: (e) => setMinStock(e.target.value)
										})]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-xs",
											children: "Estoque Ideal (Reposição)"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											inputMode: "decimal",
											value: idealStock,
											onChange: (e) => setIdealStock(e.target.value)
										})]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "flex items-center justify-between rounded-lg border p-2.5",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-xs cursor-pointer",
											children: "Produto Ativo no PDV"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
											type: "checkbox",
											checked: active,
											onChange: (e) => setActive(e.target.checked),
											className: "h-4 w-4 accent-primary"
										})]
									})
								]
							}),
							editing && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "space-y-4 border-t pt-4",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "space-y-2",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Label, {
											className: "text-xs uppercase text-muted-foreground flex items-center gap-1.5",
											children: [
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Barcode, { className: "h-4 w-4" }),
												" Múltiplos Códigos de Barras (",
												editingBarcodes.length,
												")"
											]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "flex gap-2",
											children: [
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
													placeholder: "Código adicional (EAN / Caixa)",
													value: extraBarcode,
													onChange: (e) => setExtraBarcode(e.target.value)
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
													placeholder: "Rótulo (ex: Caixa c/ 12)",
													value: extraBarcodeLabel,
													onChange: (e) => setExtraBarcodeLabel(e.target.value)
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
													type: "button",
													variant: "secondary",
													onClick: handleAddExtraBarcode,
													children: "Adicionar"
												})
											]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
											className: "flex flex-wrap gap-1.5",
											children: editingBarcodes.map((b) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Badge, {
												variant: "outline",
												className: "gap-1.5 py-1",
												children: [
													/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
														className: "font-mono",
														children: b.barcode
													}),
													b.label && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
														className: "text-muted-foreground",
														children: [
															"(",
															b.label,
															")"
														]
													}),
													/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
														type: "button",
														onClick: async () => {
															await removeProductBarcode(b.id);
															refreshAll();
														},
														className: "text-destructive hover:opacity-80",
														children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash2, { className: "h-3 w-3" })
													})
												]
											}, b.id))
										})
									]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "space-y-2",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Label, {
											className: "text-xs uppercase text-muted-foreground",
											children: [
												"Variações do Produto (",
												editingVariants.length,
												")"
											]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "grid grid-cols-2 sm:grid-cols-5 gap-1.5",
											children: [
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
													placeholder: "Ex: Tam G / Azul",
													value: varName,
													onChange: (e) => setVarName(e.target.value)
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
													placeholder: "SKU Var.",
													value: varSku,
													onChange: (e) => setVarSku(e.target.value)
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
													placeholder: "EAN Var.",
													value: varBarcode,
													onChange: (e) => setVarBarcode(e.target.value)
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
													inputMode: "decimal",
													placeholder: "Preço (opc)",
													value: varPrice,
													onChange: (e) => setVarPrice(e.target.value)
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
													className: "flex gap-1",
													children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
														inputMode: "decimal",
														placeholder: "Estoque",
														value: varStock,
														onChange: (e) => setVarStock(e.target.value)
													}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
														type: "button",
														variant: "secondary",
														onClick: handleAddVariant,
														children: "+"
													})]
												})
											]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
											className: "space-y-1",
											children: editingVariants.map((v) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
												className: "flex items-center justify-between rounded bg-muted/40 px-2.5 py-1.5 text-xs",
												children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [
													/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: v.name }),
													" ",
													v.sku ? `· SKU ${v.sku}` : "",
													" ",
													v.barcode ? `· EAN ${v.barcode}` : ""
												] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
													className: "flex items-center gap-3",
													children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [
														v.price != null ? brl(v.price) : "Preço padrão",
														" · Estoque: ",
														v.stock
													] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
														type: "button",
														onClick: async () => {
															await removeProductVariant(v.id);
															refreshAll();
														},
														className: "text-destructive",
														children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash2, { className: "h-3.5 w-3.5" })
													})]
												})]
											}, v.id))
										})
									]
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogFooter, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
								type: "button",
								variant: "outline",
								onClick: () => setModalOpen(false),
								children: "Cancelar"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
								type: "submit",
								children: "Salvar Produto"
							})] })
						]
					})]
				})
			})
		]
	});
}
//#endregion
export { ProdutosPage20 as component };
