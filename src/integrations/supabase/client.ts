import { createClient } from '@supabase/supabase-js';
import type { Database } from './types';

// Carrega as variáveis que você configurou no seu .env local
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  const message = "Variáveis de ambiente do Supabase não encontradas no arquivo .env.";
  console.error(`[Supabase] ${message}`);
  throw new Error(message);
}

// Cria o cliente de conexão padrão e definitivo usando suas credenciais
export const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
});
