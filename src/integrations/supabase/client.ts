import { createClient } from '@supabase/supabase-js';
import type { Database } from './types';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  const message = "Variáveis de ambiente do Supabase não encontradas no arquivo .env.";
  console.error(`[Supabase] ${message}`);
  throw new Error(message);
}

export const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
});

/**
 * Função utilitária para capturar a empresa do usuário logado na sessão atual.
 * Ela será usada por todas as telas para filtrar os produtos e vendas dinamicamente.
 */
export async function getCurrentCompanyId(): Promise<string | null> {
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.user) {
      return localStorage.getItem("nexapdv_cached_company_id");
    }

    const { data, error } = await supabase
      .from("user_profiles")
      .select("company_id")
      .eq("id", session.user.id)
      .maybeSingle();

    if (!error && data?.company_id) {
      localStorage.setItem("nexapdv_cached_company_id", data.company_id);
      return data.company_id;
    }
  } catch {
    // Sem rede: usa o ID salvo em cache local
  }
  return localStorage.getItem("nexapdv_cached_company_id");
}