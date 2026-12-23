import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import {
  isPrivilegedSupabaseKey,
  isPublicSupabaseKey,
} from "./src/lib/supabase/publicKey";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  // Reject privileged credentials before Vite can embed public environment values.
  for (const [name, value] of Object.entries(env)) {
    if (
      (/SUPABASE.*(?:SERVICE_ROLE|SECRET)/i.test(name) && value.trim()) ||
      isPrivilegedSupabaseKey(value.trim())
    ) {
      throw new Error(
        `Privileged Supabase credential in browser environment variable ${name}.`,
      );
    }
  }
  const publicKey = env.VITE_SUPABASE_ANON_KEY?.trim();
  if (publicKey && !isPublicSupabaseKey(publicKey)) {
    throw new Error(
      "VITE_SUPABASE_ANON_KEY must contain a Supabase anon or publishable key.",
    );
  }
  return {
    plugins: [react(), tailwindcss()],
    optimizeDeps: { entries: ["index.html"] },
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            "react-vendor": ["react", "react-dom", "react-router-dom"],
            markdown: ["react-markdown", "remark-gfm", "rehype-sanitize"],
            ...(env.VITE_SUPABASE_URL?.trim() && publicKey
              ? { supabase: ["@supabase/supabase-js"] }
              : {}),
          },
        },
      },
    },
  };
});
