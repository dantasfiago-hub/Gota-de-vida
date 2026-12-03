/**
 * Configuração do backend. Com as duas variáveis abaixo (arquivo .env), o app usa o Supabase.
 * Sem elas, continua no modo demonstração (dados fictícios em SQLite local).
 */
export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
export const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';
export const USE_SUPABASE = SUPABASE_URL.length > 0 && SUPABASE_ANON_KEY.length > 0;
