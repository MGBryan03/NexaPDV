//#region node_modules/.nitro/vite/services/ssr/assets/business-segments-BZthBkrh.mjs
var BUSINESS_SEGMENTS = {
	general_retail: {
		id: "general_retail",
		label: "Comércio em geral",
		description: "Vendas, estoque, financeiro e cadastro de clientes.",
		defaultModules: [
			"pdv",
			"products",
			"purchases",
			"sales",
			"customers",
			"cash",
			"finance",
			"reports"
		],
		highlights: [
			"PDV rápido",
			"Controle de estoque",
			"Gestão financeira",
			"Cadastro de clientes"
		]
	},
	bars_cellars: {
		id: "bars_cellars",
		label: "Bares e adegas",
		description: "Comandas, mesas, divisão de contas, consumo e entregas.",
		defaultModules: [
			"pdv",
			"segment_ops",
			"products",
			"purchases",
			"sales",
			"customers",
			"cash",
			"finance",
			"reports"
		],
		operationNavTitle: "Mesas & Comandas",
		operationOrderType: "comanda",
		operationPlaceholder: "Ex: Mesa 04 ou Comanda 18",
		highlights: [
			"Comandas e mesas",
			"Divisão de contas",
			"Consumo local",
			"Controle de entregas"
		]
	},
	markets_groceries: {
		id: "markets_groceries",
		label: "Mercados e mercearias",
		description: "Balanças, etiquetas, códigos de barras, validade e reposição.",
		defaultModules: [
			"pdv",
			"products",
			"purchases",
			"sales",
			"customers",
			"cash",
			"finance",
			"reports"
		],
		highlights: [
			"Venda por peso / balança",
			"Múltiplos códigos de barras",
			"Controle de validade",
			"Reposição de estoque"
		]
	},
	restaurants_diners: {
		id: "restaurants_diners",
		label: "Restaurantes e lanchonetes",
		description: "Pedidos, cozinha, adicionais, combos e fichas técnicas.",
		defaultModules: [
			"pdv",
			"segment_ops",
			"products",
			"purchases",
			"sales",
			"customers",
			"cash",
			"finance",
			"reports"
		],
		operationNavTitle: "Cozinha & Pedidos",
		operationOrderType: "cozinha",
		operationPlaceholder: "Ex: Pedido #42 - Balcão / Mesa 02",
		highlights: [
			"Fila de cozinha",
			"Adicionais e observações",
			"Combos",
			"Fichas técnicas"
		]
	},
	meal_prep: {
		id: "meal_prep",
		label: "Marmitas prontas / Marmitaria",
		description: "Tamanhos P/M/G, cardápio do dia, encomendas, produção e entregas.",
		defaultModules: [
			"pdv",
			"segment_ops",
			"products",
			"purchases",
			"sales",
			"customers",
			"cash",
			"finance",
			"reports"
		],
		operationNavTitle: "Marmitas & Entregas",
		operationOrderType: "marmita",
		operationPlaceholder: "Ex: Marmita G - João (Entrega Centro)",
		highlights: [
			"Tamanhos P / M / G / Fit",
			"Produção diária",
			"Encomendas e recorrência",
			"Controle de entregas"
		]
	},
	clothing_stores: {
		id: "clothing_stores",
		label: "Lojas de roupas",
		description: "Tamanhos, cores, variações, trocas e comissões.",
		defaultModules: [
			"pdv",
			"products",
			"purchases",
			"sales",
			"customers",
			"cash",
			"finance",
			"reports"
		],
		highlights: [
			"Grade de tamanhos e cores",
			"Variações de produto",
			"Trocas e vale-crédito",
			"Comissões por vendedor"
		]
	},
	bakeries: {
		id: "bakeries",
		label: "Padarias",
		description: "Produção, ingredientes, produtos por peso e controle de perdas.",
		defaultModules: [
			"pdv",
			"segment_ops",
			"products",
			"purchases",
			"sales",
			"customers",
			"cash",
			"finance",
			"reports"
		],
		operationNavTitle: "Produção & Perdas",
		operationOrderType: "producao",
		operationPlaceholder: "Ex: Fornada Pão Francês - 200 unid",
		highlights: [
			"Ordens de produção",
			"Ingredientes e receitas",
			"Produtos por peso",
			"Controle de perdas"
		]
	}
};
var BUSINESS_SEGMENT_LIST = Object.values(BUSINESS_SEGMENTS);
function getSegmentDefinition(segmentId) {
	if (segmentId && segmentId in BUSINESS_SEGMENTS) return BUSINESS_SEGMENTS[segmentId];
	return BUSINESS_SEGMENTS.general_retail;
}
//#endregion
export { getSegmentDefinition as n, BUSINESS_SEGMENT_LIST as t };
