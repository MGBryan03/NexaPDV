import { useState } from "react";
import { Scale, Layers } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { brl } from "@/utils/format";
import type { ProductVariant } from "@/repositories/catalog.repository";
import type { Product } from "@/types/database";

export type WeightedProduct = Product & {
  is_weighted?: boolean;
  unit?: string;
  sku?: string | null;
};

export function WeightPromptModal({
  product,
  onClose,
  onConfirm,
}: {
  product: WeightedProduct | null;
  onClose: () => void;
  onConfirm: (product: WeightedProduct, qty: number) => void;
}) {
  const [weightStr, setWeightStr] = useState("1");

  if (!product) return null;
  const qty = Math.max(0, Number(weightStr.replace(",", ".")) || 0);
  const total = Number((qty * Number(product.price)).toFixed(2));

  return (
    <Dialog
      open={Boolean(product)}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 uppercase">
            <Scale className="h-5 w-5 text-primary" />
            Informar Peso / Fração ({product.unit || "KG"})
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="text-sm font-semibold">{product.name}</div>
          <div className="text-xs text-muted-foreground">
            Preço base: {brl(product.price)} / {product.unit || "KG"} · Disponível: {product.stock}{" "}
            {product.unit || "KG"}
          </div>
          <Input
            autoFocus
            inputMode="decimal"
            value={weightStr}
            onChange={(e) => setWeightStr(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && qty > 0) {
                e.preventDefault();
                onConfirm(product, qty);
              }
            }}
            placeholder="Ex: 0,450"
            className="h-12 text-xl font-mono text-right"
          />
          <div className="flex justify-between rounded-lg bg-muted/40 p-3 font-bold">
            <span>Valor Calculado</span>
            <span className="text-primary font-mono">{brl(total)}</span>
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            type="button"
            disabled={qty <= 0 || qty > Number(product.stock)}
            onClick={() => onConfirm(product, qty)}
          >
            Adicionar ao Carrinho
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function VariantSelectorModal({
  product,
  variants,
  onClose,
  onSelect,
}: {
  product: WeightedProduct | null;
  variants: ProductVariant[];
  onClose: () => void;
  onSelect: (product: WeightedProduct, variant: ProductVariant) => void;
}) {
  if (!product) return null;

  return (
    <Dialog
      open={Boolean(product)}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 uppercase">
            <Layers className="h-5 w-5 text-primary" />
            Escolher Variação — {product.name}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-2 max-h-72 overflow-y-auto">
          {variants.map((v) => {
            const finalPrice = v.price != null ? Number(v.price) : Number(product.price);
            return (
              <button
                key={v.id}
                type="button"
                disabled={Number(v.stock) <= 0}
                onClick={() => onSelect(product, v)}
                className="flex w-full items-center justify-between rounded-lg border p-3 text-left hover:border-primary disabled:opacity-40"
              >
                <div>
                  <div className="font-semibold">{v.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {v.sku ? `SKU: ${v.sku} · ` : ""}Estoque: {v.stock}
                  </div>
                </div>
                <span className="font-mono font-bold text-primary">{brl(finalPrice)}</span>
              </button>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
