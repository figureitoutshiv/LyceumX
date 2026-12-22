import { useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { isSupabaseConfigured } from "../../lib/supabase/client";
import type { User } from "../../types";
import { authErrorMessage, authService } from "./authService";

type ProfileResult =
  | { id: string; user: User; error?: never }
  | { id: string; user?: never; error: string };

export function useLiveAuth() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [sessionError, setSessionError] = useState("");
  const [profile, setProfile] = useState<ProfileResult | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [recovery, setRecovery] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    try {
      // Keep the auth callback synchronous. Profile requests run in a separate effect.
      return authService.subscribe((event, next) => {
        setSession(next);
        if (event === "PASSWORD_RECOVERY") setRecovery(true);
        if (event === "SIGNED_OUT") {
          setRecovery(false);
          setProfile(null);
        }
        setSessionError("");
      });
    } catch (error) {
      setSessionError(authErrorMessage(error));
      setSession(null);
    }
  }, []);

  const id = session?.user.id;
  const email = session?.user.email ?? "";
  const recoveryAttempted = useRef(false);
  useEffect(() => {
    recoveryAttempted.current = false;
  }, [id]);
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    void authService.fetchProfile(id, email).then(
      (user) => {
        if (!cancelled) setProfile({ id, user });
      },
      async (error) => {
        if (cancelled) return;
        const message = authErrorMessage(error);
        // An expired access token should not block every page: refresh once,
        // then clear the stale session so the app shows the signed-out state.
        if (/jwt expired|invalid jwt|token (is )?expired|token.*invalid/i.test(message)) {
          if (!recoveryAttempted.current) {
            recoveryAttempted.current = true;
            try {
              const next = await authService.refreshSession();
              if (cancelled) return;
              if (next) {
                setRefresh((value) => value + 1);
                return;
              }
            } catch {
              // Fall through to a local sign-out.
            }
          }
          if (cancelled) return;
          await authService.signOut().catch(() => undefined);
          return;
        }
        setProfile({ id, error: message });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [id, email, refresh]);

  const currentProfile = id && profile?.id === id ? profile : null;
  const error = sessionError || currentProfile?.error || "";
  return {
    user: currentProfile?.user ?? null,
    userId: id,
    hasSession: Boolean(session),
    loading:
      isSupabaseConfigured &&
      !error &&
      (session === undefined || Boolean(id && !currentProfile)),
    error,
    recovery,
    refreshProfile: () => setRefresh((value) => value + 1),
    setDisplayName: (name: string) =>
      setProfile((previous) =>
        previous?.user && previous.id === id
          ? { id: previous.id, user: { ...previous.user, name } }
          : previous,
      ),
  };
}
