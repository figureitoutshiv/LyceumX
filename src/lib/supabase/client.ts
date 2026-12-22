import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { isPublicSupabaseKey } from "./publicKey";

const url = import.meta.env.VITE_SUPABASE_URL?.trim();
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();

export const isSupabaseConfigured = Boolean(url && anonKey);

let initializationError: string | undefined;
export const supabase = (() => {
  if (!url || !anonKey) return null;
  try {
    if (!isPublicSupabaseKey(anonKey))
      throw new Error("Use the Supabase anon or publishable API key.");
    return createClient<Database>(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: "pkce",
      },
    });
  } catch (error) {
    initializationError =
      error instanceof Error
        ? error.message
        : "Invalid Supabase configuration.";
    return null;
  }
})();

export function requireSupabase() {
  if (!supabase)
    throw new Error(initializationError ?? "Supabase is not configured.");
  return supabase;
}
