import type { ReactNode } from "react";
import { ShieldAlert } from "lucide-react";
import { usePermissions } from "@/hooks/usePermissions";

/**
 * Gate de rota por feature flag (correções residuais pré-piloto §4.2).
 *
 * A verificação roda ANTES de montar a página: acesso direto por URL a
 * módulo não autorizado não carrega os serviços da tela. Cadeia completa
 * em evaluateFeatureAccess (usuário → empresa → plano → módulo →
 * canal → licença). Com licença suspensa/vencida, a página monta em
 * modo consulta (banner) para preservar consulta/exportação/
 * reconciliação de registros anteriores; escrita segue bloqueada nos
 * serviços (assertFeatureAccess) e no banco (triggers/RPCs).
 * Superadmin Nexa legítimo (confirmado no banco) nunca é bloqueado aqui.
 *
 * A flag do ambiente demonstrativo vive em localStorage e NÃO fura
 * plano/licença: quem está logado numa empresa real continua sujeito
 * à política única mesmo com a demo ativa no navegador.
 */
export function FeatureGate({
  module,
  children,
  allowReadOnly = true,
}: {
  module: string;
  children: ReactNode;
  allowReadOnly?: boolean;
}) {
  const { isLoading, featureAccessDetail } = usePermissions();

  if (isLoading) {
    return (
      <div className="max-w-lg mx-auto mt-12 rounded-2xl border border-slate-800 bg-[#0d1e3d] p-8 text-center">
        <p className="text-sm text-slate-400">Verificando autorização do módulo…</p>
      </div>
    );
  }

  const decision = featureAccessDetail(module);
  if (decision.allowed) return <>{children}</>;

  if (allowReadOnly && decision.readAllowed) {
    return (
      <div className="space-y-4">
        <div
          role="alert"
          className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200"
        >
          <strong>Modo consulta.</strong> {decision.reason} Botões de escrita ficam desabilitados
          até a licença voltar a permitir operações.
        </div>
        {children}
      </div>
    );
  }

  return (
    <div className="max-w-lg mx-auto mt-12 rounded-2xl border border-slate-800 bg-[#0d1e3d] p-8 text-center space-y-4">
      <ShieldAlert className="w-12 h-12 text-amber-400 mx-auto" />
      <h2 className="text-xl font-bold text-white">Módulo não autorizado para esta empresa</h2>
      <p className="text-sm text-slate-400">
        {decision.reason ||
          "Este módulo exige autorização individual da administração Nexa e plano compatível."}
      </p>
      <p className="text-xs text-slate-500">
        Ocultar o menu não é a proteção: o acesso direto por URL e as operações comerciais deste
        módulo estão bloqueados até a autorização ser registrada.
      </p>
    </div>
  );
}
