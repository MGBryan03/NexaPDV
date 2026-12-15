export interface DemoProduct {
  id: string;
  sku: string;
  barcode: string;
  name: string;
  category: string;
  price: number;
  cost: number;
  stock: number;
}

export interface DemoCustomer {
  id: string;
  name: string;
  document: string;
  phone: string;
  creditLimit: number;
  balanceDue: number;
}

export interface DemoSale {
  id: string;
  number: string;
  createdAt: string;
  customerName: string;
  paymentMethod: "dinheiro" | "pix_sandbox" | "credito" | "debito";
  total: number;
  itemsCount: number;
  isDemo: true;
}

export interface DemoWorkspaceState {
  active: boolean;
  company: {
    id: "demo-nexa-showcase-001";
    name: string;
    tradeName: string;
    segment: string;
    cnpjSandbox: string;
  };
  products: DemoProduct[];
  customers: DemoCustomer[];
  sales: DemoSale[];
  resetCount: number;
  lastResetAt: string;
}

const DEMO_STORAGE_KEY = "nexapdv:demo-environment:v1";

function createInitialDemoSeed(resetCount = 0): DemoWorkspaceState {
  const now = Date.now();
  return {
    active: true,
    company: {
      id: "demo-nexa-showcase-001",
      name: "Comercial Modelo Nexa Ltda (AMBIENTE DEMONSTRATIVO)",
      tradeName: "Nexa Market & Café — Demonstração",
      segment: "Varejo & Alimentação",
      cnpjSandbox: "00.000.000/0001-91",
    },
    products: [
      {
        id: "demo-p1",
        sku: "NEX-001",
        barcode: "7891000001011",
        name: "Café Especial Torrado 500g",
        category: "Mercearia",
        price: 24.9,
        cost: 14.5,
        stock: 48,
      },
      {
        id: "demo-p2",
        sku: "NEX-002",
        barcode: "7891000001028",
        name: "Água Mineral sem Gás 500ml",
        category: "Bebidas",
        price: 3.5,
        cost: 1.2,
        stock: 120,
      },
      {
        id: "demo-p3",
        sku: "NEX-003",
        barcode: "7891000001035",
        name: "Sanduíche Natural Integral",
        category: "Padaria & Lanches",
        price: 14.9,
        cost: 6.8,
        stock: 22,
      },
      {
        id: "demo-p4",
        sku: "NEX-004",
        barcode: "7891000001042",
        name: "Suco Natural Laranja 300ml",
        category: "Bebidas",
        price: 8.5,
        cost: 3.4,
        stock: 35,
      },
      {
        id: "demo-p5",
        sku: "NEX-005",
        barcode: "7891000001059",
        name: "Azeite Extra Virgem 500ml",
        category: "Mercearia",
        price: 42.0,
        cost: 27.0,
        stock: 18,
      },
      {
        id: "demo-p6",
        sku: "NEX-006",
        barcode: "7891000001066",
        name: "Chocolate Artesanal 70% Cacau",
        category: "Doces",
        price: 16.5,
        cost: 8.2,
        stock: 30,
      },
    ],
    customers: [
      {
        id: "demo-c1",
        name: "Cliente Demonstração — Mariana Alves",
        document: "111.222.333-44",
        phone: "(11) 90000-0001",
        creditLimit: 500,
        balanceDue: 45.8,
      },
      {
        id: "demo-c2",
        name: "Cliente Demonstração — Carlos Mendes",
        document: "222.333.444-55",
        phone: "(11) 90000-0002",
        creditLimit: 1000,
        balanceDue: 0,
      },
      {
        id: "demo-c3",
        name: "Empresa Parceira Demo Ltda",
        document: "11.222.333/0001-81",
        phone: "(11) 90000-0003",
        creditLimit: 2500,
        balanceDue: 189.0,
      },
    ],
    sales: [
      {
        id: "demo-s1",
        number: "DEMO-1001",
        createdAt: new Date(now - 3600_000 * 3).toISOString(),
        customerName: "Consumidor Final (Demo)",
        paymentMethod: "pix_sandbox",
        total: 43.3,
        itemsCount: 3,
        isDemo: true,
      },
      {
        id: "demo-s2",
        number: "DEMO-1002",
        createdAt: new Date(now - 3600_000 * 1.5).toISOString(),
        customerName: "Mariana Alves (Demo)",
        paymentMethod: "credito",
        total: 84.0,
        itemsCount: 2,
        isDemo: true,
      },
    ],
    resetCount,
    lastResetAt: new Date().toISOString(),
  };
}

export function isDemoModeActive(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (!raw) return false;
    return Boolean(JSON.parse(raw)?.active);
  } catch {
    return false;
  }
}

export function enterDemoEnvironment(): DemoWorkspaceState {
  const existing = getDemoWorkspaceState();
  const next: DemoWorkspaceState = {
    ...(existing || createInitialDemoSeed(0)),
    active: true,
  };
  localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function exitDemoEnvironment(): void {
  if (typeof window === "undefined") return;
  const existing = getDemoWorkspaceState();
  if (existing) {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify({ ...existing, active: false }));
  }
}

export function getDemoWorkspaceState(): DemoWorkspaceState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as DemoWorkspaceState) : null;
  } catch {
    return null;
  }
}

/**
 * Reinicia todos os dados fictícios do ambiente demonstrativo
 * sem tocar em nenhum dado real de produção.
 */
export function resetDemoEnvironment(): DemoWorkspaceState {
  const current = getDemoWorkspaceState();
  const nextCount = (current?.resetCount || 0) + 1;
  const fresh = createInitialDemoSeed(nextCount);
  if (typeof window !== "undefined") {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(fresh));
  }
  return fresh;
}

/**
 * Guardião de segurança: impede comunicação com SEFAZ, PIX real ou gateways
 * financeiros de produção quando o ambiente demonstrativo está ativo.
 */
export function assertNotDemoProductionBlocked(operationLabel: string): void {
  if (isDemoModeActive()) {
    throw new Error(
      `Bloqueado no Ambiente Demonstrativo: "${operationLabel}" não pode realizar cobranças reais, enviar comunicações a clientes reais ou emitir documentos fiscais de produção.`,
    );
  }
}

export interface DemoFinancialEntry {
  id: string;
  kind: "income" | "expense";
  description: string;
  category: string;
  amount: number;
  paid: boolean;
  dueDate: string;
  isDemo: true;
}

export interface DemoRolePreset {
  slug: "admin" | "gerente" | "operador";
  label: string;
  permissionsSummary: string;
}

export interface DemoOnlineOrder {
  id: string;
  orderNumber: string;
  channel: "whitelabel_store" | "delivery_simulado";
  customerName: string;
  itemsSummary: string;
  total: number;
  status: "novo" | "em_preparo" | "pronto";
  isDemo: true;
}

export const DEMO_ROLE_PRESETS: DemoRolePreset[] = [
  {
    slug: "admin",
    label: "Administrador (Acesso Total)",
    permissionsSummary: "Dashboard, Financeiro, Custos, Cargos e Configurações",
  },
  {
    slug: "gerente",
    label: "Gerente de Loja",
    permissionsSummary: "Cancelamentos, Descontos até 20%, Estoque e Compras",
  },
  {
    slug: "operador",
    label: "Operador de Caixa",
    permissionsSummary: "PDV, Abertura/Fechamento de Caixa e Consulta Rápida",
  },
];

export function getDemoSimulatedExtras() {
  const today = new Date().toISOString().slice(0, 10);
  return {
    activeRole: "admin" as DemoRolePreset["slug"],
    financialEntries: [
      {
        id: "demo-f1",
        kind: "income",
        description: "Faturamento PDV (Simulação)",
        category: "Vendas",
        amount: 1280.5,
        paid: true,
        dueDate: today,
        isDemo: true,
      },
      {
        id: "demo-f2",
        kind: "expense",
        description: "Fornecedor Café & Torrefação Demo",
        category: "Mercadorias",
        amount: 420.0,
        paid: true,
        dueDate: today,
        isDemo: true,
      },
      {
        id: "demo-f3",
        kind: "expense",
        description: "Energia & Internet Loja Modelo",
        category: "Despesas Fixas",
        amount: 290.0,
        paid: false,
        dueDate: today,
        isDemo: true,
      },
    ] satisfies DemoFinancialEntry[],
    onlineOrders: [
      {
        id: "demo-o1",
        orderNumber: "WEB-901",
        channel: "whitelabel_store",
        customerName: "Lucas Ferreira (Pedido Simulado)",
        itemsSummary: "2x Café Especial 500g",
        total: 49.8,
        status: "novo",
        isDemo: true,
      },
      {
        id: "demo-o2",
        orderNumber: "WEB-902",
        channel: "delivery_simulado",
        customerName: "Fernanda Costa (Pedido Simulado)",
        itemsSummary: "1x Sanduíche Natural + 1x Suco Laranja",
        total: 23.4,
        status: "em_preparo",
        isDemo: true,
      },
    ] satisfies DemoOnlineOrder[],
    whiteLabelPreview: {
      storeSlug: "nexa-market-demo",
      storeTitle: "Nexa Market & Café — Loja Virtual (SIMULAÇÃO)",
      primaryColor: "#10b981",
      checkoutMode: "simulated_only",
    },
  };
}
