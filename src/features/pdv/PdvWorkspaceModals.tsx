import { useState } from "react";
import { Keyboard, RotateCcw, Trash2, Play, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  SHORTCUT_LABELS,
  type PdvShortcutAction,
  type PdvShortcutsMap,
  type SuspendedSale,
} from "@/hooks/usePdvWorkspace";
import { brl, dateTime } from "@/utils/format";

interface SuspendedSalesModalProps {
  open: boolean;
  sales: SuspendedSale[];
  hasActiveCart?: boolean;
  onClose?: () => void;
  onOpenChange?: (open: boolean) => void;
  onResume: (id: string) => void;
  onDelete: (id: string) => void;
}

export function SuspendedSalesModal({
  open,
  sales,
  hasActiveCart,
  onClose,
  onOpenChange,
  onResume,
  onDelete,
}: SuspendedSalesModalProps) {
  function handleClose() {
    onClose?.();
    onOpenChange?.(false);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) handleClose();
      }}
    >
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-2xl uppercase flex items-center gap-2">
            <Clock className="h-5 w-5 text-primary" /> Vendas Suspensas ({sales.length})
          </DialogTitle>
        </DialogHeader>

        {hasActiveCart && (
          <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-300">
            Atenção: Ao recuperar uma venda suspensa, o carrinho atual será substituído (suspenda o
            carrinho atual antes se quiser guardá-lo).
          </p>
        )}

        <div className="space-y-2.5">
          {sales.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Nenhuma venda suspensa no momento.
            </p>
          ) : (
            sales.map((s) => {
              const total = s.cart.reduce((acc, item) => acc + item.price * item.qty, 0);
              return (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-3 rounded-lg border bg-muted/30 p-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-bold truncate">{s.label}</div>
                    <div className="text-xs text-muted-foreground">
                      {dateTime(s.createdAt)} · {s.cart.reduce((a, b) => a + b.qty, 0)} item(ns) ·{" "}
                      <span className="font-semibold text-primary">{brl(total)}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button size="sm" onClick={() => onResume(s.id)}>
                      <Play className="h-3.5 w-3.5 mr-1" /> Retomar
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      title="Excluir"
                      onClick={() => onDelete(s.id)}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={handleClose}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface ShortcutsModalProps {
  open: boolean;
  shortcuts: PdvShortcutsMap;
  onClose?: () => void;
  onOpenChange?: (open: boolean) => void;
  onUpdate: (action: PdvShortcutAction, key: string) => void;
  onReset: () => void;
}

export function ShortcutsModal({
  open,
  shortcuts,
  onClose,
  onOpenChange,
  onUpdate,
  onReset,
}: ShortcutsModalProps) {
  const [capturing, setCapturing] = useState<PdvShortcutAction | null>(null);
  const actions = Object.keys(SHORTCUT_LABELS) as PdvShortcutAction[];

  function handleClose() {
    setCapturing(null);
    onClose?.();
    onOpenChange?.(false);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) handleClose();
      }}
    >
      <DialogContent
        className="max-w-md max-h-[85vh] overflow-y-auto"
        onKeyDown={(e) => {
          if (!capturing) return;
          e.preventDefault();
          e.stopPropagation();
          onUpdate(capturing, e.key);
          setCapturing(null);
        }}
      >
        <DialogHeader>
          <DialogTitle className="text-2xl uppercase flex items-center gap-2">
            <Keyboard className="h-5 w-5 text-primary" /> Central de Atalhos
          </DialogTitle>
        </DialogHeader>

        <p className="text-xs text-muted-foreground">
          Clique no botão da tecla ao lado de qualquer função e pressione a nova tecla desejada no
          teclado.
        </p>

        <div className="divide-y rounded-lg border bg-muted/20">
          {actions.map((action) => (
            <div key={action} className="flex items-center justify-between px-3 py-2 text-sm">
              <span>{SHORTCUT_LABELS[action]}</span>
              <Button
                type="button"
                size="sm"
                variant={capturing === action ? "default" : "outline"}
                className="font-mono min-w-[92px]"
                onClick={() => setCapturing(capturing === action ? null : action)}
              >
                {capturing === action
                  ? "Pressione..."
                  : shortcuts[action] === "Escape"
                    ? "Esc"
                    : shortcuts[action]}
              </Button>
            </div>
          ))}
        </div>

        <DialogFooter className="flex-row justify-between sm:justify-between">
          <Button type="button" variant="ghost" size="sm" onClick={onReset}>
            <RotateCcw className="h-3.5 w-3.5 mr-1.5" /> Restaurar Padrões
          </Button>
          <Button type="button" onClick={handleClose}>
            Concluir
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
