import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { requireSupabase } from "../../lib/supabase/client";
import type { User } from "../../types";

function redirectTo(path: string) {
  return new URL(path, window.location.origin).href;
}

export const authService = {
  async resendConfirmation(email: string) {
    const { error } = await requireSupabase().auth.resend({
      type: "signup",
      email: email.trim(),
      options: { emailRedirectTo: redirectTo("/auth/verified") },
    });
    if (error) throw error;
  },
  async signUp(email: string, password: string, displayName: string) {
    const { data, error } = await requireSupabase().auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { display_name: displayName.trim() },
        emailRedirectTo: redirectTo("/auth/verified"),
      },
    });
    if (error) throw error;
    return data.session;
  },

  async signIn(email: string, password: string) {
    const { data, error } = await requireSupabase().auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw error;
    return data.session;
  },

  async signOut() {
    const { error } = await requireSupabase().auth.signOut({ scope: "local" });
    if (error) throw error;
  },

  async refreshSession() {
    const { data, error } = await requireSupabase().auth.refreshSession();
    if (error) throw error;
    return data.session;
  },

  async requestPasswordReset(email: string) {
    const { error } = await requireSupabase().auth.resetPasswordForEmail(
      email.trim(),
      {
        redirectTo: redirectTo("/auth/reset"),
      },
    );
    if (error) throw error;
  },

  async updatePassword(password: string) {
    const { error } = await requireSupabase().auth.updateUser({ password });
    if (error) throw error;
  },

  subscribe(
    listener: (event: AuthChangeEvent, session: Session | null) => void,
  ) {
    const {
      data: { subscription },
    } = requireSupabase().auth.onAuthStateChange(listener);
    return () => subscription.unsubscribe();
  },

  async fetchProfile(id: string, email: string): Promise<User> {
    const { data, error } = await requireSupabase()
      .from("profiles")
      .select("id,display_name,role")
      .eq("id", id)
      .single();
    if (error) throw error;
    return { name: data.display_name, email, role: data.role };
  },

  async updateDisplayName(userId: string, displayName: string) {
    const { data, error } = await requireSupabase()
      .from("profiles")
      .update({ display_name: displayName.trim() })
      .eq("id", userId)
      .select("display_name")
      .single();
    if (error) throw error;
    return data.display_name;
  },
};

export function authErrorMessage(error: unknown) {
  if (
    error &&
    typeof error === "object" &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }
  return "The request could not be completed. Please try again.";
}
