import { AlertTriangle, RefreshCw, Inbox, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export function NexaSkeleton({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-lg bg-muted/70 ${className}`}
    />
  );
}

export function PageLoadingSkeleton({
  rows = 5,
  cards = 4,
}: {
  rows?: number;
  cards?: number;
}) {
  return (
    <div className="space-y-5 nexa-animate-in" role="status" aria-label="Carregando conteúdo">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2">
          <NexaSkeleton className="h-8 w-56" />
          <NexaSkeleton className="h-4 w-80 max-w-full" />
        </div>
        <NexaSkeleton className="h-10 w-36" />
      </div>

      {cards > 0 && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: cards }).map((_, idx) => (
            <div key={idx} className="rounded-xl border bg-card p-4 space-y-2.5">
              <NexaSkeleton className="h-3.5 w-24" />
              <NexaSkeleton className="h-7 w-32" />
            </div>
          ))}
        </div>
      )}

      <div className="rounded-xl border bg-card p-4 space-y-3">
        {Array.from({ length: rows }).map((_, idx) => (
          <div key={idx} className="flex items-center justify-between gap-4">
            <NexaSkeleton className="h-5 w-1/3" />
            <NexaSkeleton className="h-5 w-1/4" />
            <NexaSkeleton className="h-5 w-20" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function InlineSpinner({ label = "Processando..." }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-xs font-medium text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin text-primary" />
      <span>{label}</span>
    </span>
  );
}

export function PageErrorState({
  title = "Não foi possível carregar os dados",
  message = "Verifique sua conexão e tente novamente.",
  onRetry,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center rounded-xl border border-destructive/30 bg-destructive/10 p-8 text-center nexa-animate-in"
    >
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-destructive/20 text-destructive">
        <AlertTriangle className="h-6 w-6" />
      </div>
      <h2 className="text-lg font-bold">{title}</h2>
      <p className="mt-1 max-w-md text-sm text-muted-foreground">{message}</p>
      {onRetry && (
        <Button type="button" variant="outline" onClick={onRetry} className="mt-4">
          <RefreshCw className="h-4 w-4 mr-2" />
          Tentar Novamente
        </Button>
      )}
    </div>
  );
}

export function EmptyDataState({
  title = "Nenhum registro encontrado",
  description = "Não há itens para exibir com os filtros atuais.",
  action,
}: {
  title?: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed bg-card/50 p-10 text-center nexa-animate-in">
      <Inbox className="h-10 w-10 text-muted-foreground/70 mb-2.5" />
      <div className="font-bold text-base">{title}</div>
      <p className="mt-1 max-w-sm text-xs text-muted-foreground">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}