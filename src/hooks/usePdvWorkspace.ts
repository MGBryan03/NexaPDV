import { useCallback, useEffect, useState } from "react";
import type { CartItem } from "@/services/pdv.service";

export type PdvShortcutAction =
  | "pay_dinheiro"
  | "pay_pix"
  | "pay_debito"
  | "pay_credito"
  | "focus_search"
  | "focus_discount"
  | "suspend_sale"
  | "resume_sale"
  | "finalize_sale"
  | "identify_customer"
  | "close_modal";

export type PdvShortcutsMap = Record<PdvShortcutAction, string>;

export const DEFAULT_PDV_SHORTCUTS: PdvShortcutsMap = {
  pay_dinheiro: "F1",
  pay_pix: "F2",
  pay_debito: "F3",
  pay_credito: "F4",
  focus_search: "F5",
  focus_discount: "F6",
  suspend_sale: "F7",
  resume_sale: "F8",
  finalize_sale: "F9",
  identify_customer: "F10",
  close_modal: "Escape",
};

export const SHORTCUT_LABELS: Record<PdvShortcutAction, string> = {
  pay_dinheiro: "Dinheiro",
  pay_pix: "Pix",
  pay_debito: "Débito",
  pay_credito: "Crédito",
  focus_search: "Buscar produto",
  focus_discount: "Aplicar desconto",
  suspend_sale: "Suspender venda",
  resume_sale: "Recuperar venda",
  finalize_sale: "Finalizar venda",
  identify_customer: "Identificar cliente",
  close_modal: "Fechar janela atual",
};

export interface SuspendedSale {
  id: string;
  /** Identificador permanente da operação (38.6), preservado ao retomar. */
  operationId?: string;
  attemptedFingerprint?: string | null;
  label: string;
  createdAt: string;
  cart: CartItem[];
  discount: string;
  customerName: string;
  customerAddress: string;
  customerPhone: string;
}

const CART_KEY = "nexapdv.pdv.active_cart.v1";
const SUSPENDED_KEY = "nexapdv.pdv.suspended_sales.v1";
const SHORTCUTS_KEY = "nexapdv.pdv.shortcuts.v1";

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function usePdvWorkspace() {
  const [cart, setCart] = useState<CartItem[]>(() => readJson<CartItem[]>(CART_KEY, []));
  const [suspendedSales, setSuspendedSales] = useState<SuspendedSale[]>(() =>
    readJson<SuspendedSale[]>(SUSPENDED_KEY, []),
  );
  const [shortcuts, setShortcuts] = useState<PdvShortcutsMap>(() => ({
    ...DEFAULT_PDV_SHORTCUTS,
    ...readJson<Partial<PdvShortcutsMap>>(SHORTCUTS_KEY, {}),
  }));

  useEffect(() => {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(cart));
    } catch {
      // ignora erro de quota
    }
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem(SUSPENDED_KEY, JSON.stringify(suspendedSales));
    } catch {
      // ignora erro de quota
    }
  }, [suspendedSales]);

  useEffect(() => {
    try {
      localStorage.setItem(SHORTCUTS_KEY, JSON.stringify(shortcuts));
    } catch {
      // ignora erro de quota
    }
  }, [shortcuts]);

  const suspendCurrentSale = useCallback(
    (params: {
      label?: string;
      operationId?: string;
      attemptedFingerprint?: string | null;
      discount: string;
      customerName: string;
      customerAddress: string;
      customerPhone: string;
    }) => {
      if (cart.length === 0) return false;
      const item: SuspendedSale = {
        id: crypto.randomUUID(),
        operationId: params.operationId,
        attemptedFingerprint: params.attemptedFingerprint ?? null,
        label:
          params.label?.trim() ||
          params.customerName.trim() ||
          `Comanda #${suspendedSales.length + 1}`,
        createdAt: new Date().toISOString(),
        cart: [...cart],
        discount: params.discount,
        customerName: params.customerName,
        customerAddress: params.customerAddress,
        customerPhone: params.customerPhone,
      };
      setSuspendedSales((prev) => [item, ...prev]);
      setCart([]);
      return true;
    },
    [cart, suspendedSales.length],
  );

  const resumeSuspendedSale = useCallback(
    (id: string): SuspendedSale | null => {
      const target = suspendedSales.find((s) => s.id === id) ?? null;
      if (!target) return null;
      setSuspendedSales((prev) => prev.filter((s) => s.id !== id));
      setCart(target.cart);
      return target;
    },
    [suspendedSales],
  );

  const deleteSuspendedSale = useCallback((id: string) => {
    setSuspendedSales((prev) => prev.filter((s) => s.id !== id));
  }, []);

  const updateShortcut = useCallback((action: PdvShortcutAction, key: string) => {
    setShortcuts((prev) => ({ ...prev, [action]: key }));
  }, []);

  const resetShortcuts = useCallback(() => {
    setShortcuts({ ...DEFAULT_PDV_SHORTCUTS });
  }, []);

  return {
    cart,
    setCart,
    suspendedSales,
    suspendCurrentSale,
    resumeSuspendedSale,
    deleteSuspendedSale,
    shortcuts,
    updateShortcut,
    resetShortcuts,
  };
}
