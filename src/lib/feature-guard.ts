import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";

/**
 * Guard de escrita dos serviços (correções residuais pré-piloto §4.2).
 *
 * Antes de operação nova, confirma no banco (company_feature_enabled —
 * mesma política do front e dos triggers) que usuário/empresa/plano/
 * módulo/canal/licença permitem. O banco continua sendo a autoridade
 * final (triggers de INSERT e RPCs); este guard evita chamar a operação
 * e devolve mensagem clara. Consulta/exportação/reconciliação de
 * registros anteriores NÃO passa por aqui.
 *
 * Superadmin Nexa legítimo passa em qualquer módulo: quem decide é o
 * banco (auth.uid() + is_nexa_admin), não este cliente. O cache é por
 * usuário+empresa+módulo para uma concessão nunca vazar para outra
 * conta no mesmo navegador.
 */

const CACHE_MS = 15_000;
const cache = new Map<string, { at: number; allowed: boolean }>();

export function clearFeatureGuardCache(): void {
  cache.clear();
}

export async function assertFeatureAccess(
  module: string,
  opts: { allowOfflineQueue?: boolean } = {},
): Promise<void> {
  // Sem bypass por flag local (demo em localStorage não fura plano):
  // a autorização vem sempre do banco.
  const companyId = await getCurrentCompanyId();
  if (!companyId) {
    throw new Error("Empresa não identificada: operação bloqueada.");
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();
  const key = `${session?.user?.id ?? "anon"}:${companyId}:${module}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) {
    if (!hit.allowed) throw blockedError(module);
    return;
  }

  // company_feature_enabled ainda não consta nos tipos gerados.
  const rpc = supabase.rpc as unknown as (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { message: string } | null }>;
  // .call(supabase): rpc usa this.rest internamente; chamar a função
  // solta quebrava todo checkout com "Cannot read properties of
  // undefined (reading 'rest')" e a venda nunca chegava ao servidor.
  const { data, error } = await rpc.call(supabase, "company_feature_enabled", {
    p_company_id: companyId,
    p_feature: module,
  });

  if (error) {
    // Sem rede no PDV offline autorizado: a venda entra na fila local e o
    // banco decide na sincronização (synced_from_offline preservado).
    // Falha de rede não é concessão para módulos online.
    if (opts.allowOfflineQueue && typeof navigator !== "undefined" && !navigator.onLine) {
      return;
    }
    throw new Error(
      `Não foi possível confirmar a autorização do módulo ${module}: ${error.message}`,
    );
  }

  const allowed = data === true;
  cache.set(key, { at: Date.now(), allowed });
  if (!allowed) throw blockedError(module);
}

function blockedError(module: string): Error {
  return new Error(
    `BLOQUEIO (pré-piloto 4.2): módulo "${module}" não autorizado para esta empresa ` +
      "(plano, autorização individual, canal ou licença). Novas operações estão " +
      "bloqueadas; consulta e exportação de registros anteriores seguem disponíveis.",
  );
}
