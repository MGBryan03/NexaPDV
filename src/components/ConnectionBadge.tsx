import { useEffect, useState } from "react";
import { Wifi, WifiOff, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

type ConnectionState = "online" | "offline" | "slow";

export function ConnectionBadge({ compact = false }: { compact?: boolean }) {
  const [status, setStatus] = useState<ConnectionState>(() =>
    typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "online",
  );
  const [latencyMs, setLatencyMs] = useState<number | null>(null);

  useEffect(() => {
    const handleOnline = () => setStatus("online");
    const handleOffline = () => {
      setStatus("offline");
      setLatencyMs(null);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    let active = true;
    async function checkPing() {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        if (active) setStatus("offline");
        return;
      }
      const start = performance.now();
      try {
        await supabase.from("companies").select("id").limit(1);
        const ms = Math.round(performance.now() - start);
        if (!active) return;
        setLatencyMs(ms);
        setStatus(ms > 2500 ? "slow" : "online");
      } catch {
        if (active) setStatus("offline");
      }
    }

    checkPing();
    const timer = setInterval(checkPing, 30000);

    return () => {
      active = false;
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      clearInterval(timer);
    };
  }, []);

  if (status === "offline") {
    return (
      <div
        role="status"
        aria-live="polite"
        title="Sem conexão com a internet"
        className="inline-flex items-center gap-1.5 rounded-full border border-destructive/40 bg-destructive/15 px-2.5 py-1 text-[11px] font-semibold text-destructive"
      >
        <WifiOff className="h-3.5 w-3.5 shrink-0" />
        {!compact && <span>Offline</span>}
      </div>
    );
  }

  if (status === "slow") {
    return (
      <div
        role="status"
        aria-live="polite"
        title={`Conexão lenta (${latencyMs}ms)`}
        className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-400"
      >
        <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin" />
        {!compact && <span>Lento ({latencyMs}ms)</span>}
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      title={latencyMs ? `Conectado ao servidor (${latencyMs}ms)` : "Conectado"}
      className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-400"
    >
      <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
      <Wifi className="h-3.5 w-3.5 shrink-0" />
      {!compact && <span>Online</span>}
    </div>
  );
}
