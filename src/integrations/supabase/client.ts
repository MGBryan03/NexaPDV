import { createClient } from "@supabase/supabase-js";
import type { Database } from "./types";
import { env } from "@/lib/env";

export const supabase = createClient<Database>(env.supabaseUrl, env.supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
});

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
