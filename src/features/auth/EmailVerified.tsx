import { useEffect, useState } from "react";
import { ArrowRight, Check, Mail, TriangleAlert } from "lucide-react";
import { Link } from "react-router-dom";
import { Button, Card, FormField, LinkButton } from "../../components/ui";
import { authErrorMessage, authService } from "./authService";
import { isSupabaseConfigured, requireSupabase } from "../../lib/supabase/client";
import logo from "../../assets/lyceumx-logo.svg";

type VerificationState = "checking" | "verified" | "unavailable";

export function EmailVerified() {
  const [state, setState] = useState<VerificationState>("checking");
  const [message, setMessage] = useState("");
  const [revision, setRevision] = useState(0);
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [resendMessage, setResendMessage] = useState("");
  const [linkError] = useState(() => {
    const query = new URLSearchParams(window.location.search);
    const hash = new URLSearchParams(window.location.hash.slice(1));
    return query.has("error") || hash.has("error") || query.has("error_code") || hash.has("error_code");
  });

  useEffect(() => {
    let active = true;
    setState("checking");
    async function confirm() {
      try {
        if (!isSupabaseConfigured) throw new Error("Email verification is unavailable. Please try again later.");
        if (linkError) throw new Error("This confirmation link has expired or has already been used. Try signing in, or request a fresh link.");
        const auth = requireSupabase().auth;
        // The shared SDK owns the PKCE exchange. Wait for it, avoiding a second
        // exchange of a single-use code when React mounts or StrictMode retries.
        const initialized = await auth.initialize();
        const { data, error } = await auth.getUser();
        if (error || !data.user) {
          if (initialized.error) throw new Error("We could not finish signing you in from this link. Open it in the browser where you registered, or sign in to continue.");
          throw new Error("Sign in to confirm your email status and continue. If you opened the link in another browser, your email may already be verified.");
        }
        if (!data.user.email_confirmed_at) throw new Error("Your email is still awaiting confirmation. Open the latest confirmation email to finish.");
        if (active) setState("verified");
      } catch (error) {
        if (active) {
          setMessage(error instanceof Error ? error.message : "We could not check your email status. Please try again.");
          setState("unavailable");
        }
      }
    }
    void confirm();
    return () => { active = false; };
  }, [linkError, revision]);

  return <Card className="auth-card verification-card">
    <Link className="verification-wordmark" to="/" aria-label="LyceumX home">
      <img src={logo} alt="" /><span>LyceumX</span>
    </Link>
    <div className={`verification-symbol ${state === "verified" ? "is-verified" : ""}`} aria-hidden="true">
      {state === "verified" ? <Check size={28} /> : state === "checking" ? <Mail size={28} /> : <TriangleAlert size={28} />}
    </div>
    <div role="status" aria-live="polite" className="verification-copy">
      <h1>{state === "verified" ? "Email Verified" : state === "checking" ? "Confirming your email" : "Let’s confirm your email"}</h1>
      <p>{state === "verified" ? "You’re all set. Your learning workspace is ready."
        : state === "checking" ? "Just a moment while we check your confirmation." : message}</p>
    </div>
    {state === "verified" ? <LinkButton to="/dashboard">Go to dashboard <ArrowRight size={16} /></LinkButton>
      : state === "unavailable" ? <div className="stack">
        <LinkButton to="/auth/sign-in?next=%2Fauth%2Fverified">Sign in to continue <ArrowRight size={16} /></LinkButton>
        <Button variant="ghost" onClick={() => setRevision(value => value + 1)}>Check again</Button>
        {isSupabaseConfigured && <details className="verification-resend">
          <summary>Need a new confirmation email?</summary>
          <form className="stack" onSubmit={async event => {
            event.preventDefault(); setSending(true); setResendMessage("");
            try {
              await authService.resendConfirmation(email);
              setResendMessage("If this address has an account awaiting confirmation, a new link will arrive shortly.");
            } catch (error) { setResendMessage(authErrorMessage(error)); }
            finally { setSending(false); }
          }}>
            <FormField label="Email address"><input type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} /></FormField>
            <Button type="submit" variant="secondary" disabled={sending}>{sending ? "Sending…" : "Send a new link"}</Button>
            {resendMessage && <p role="status">{resendMessage}</p>}
          </form>
        </details>}
      </div> : <Button disabled className="full">Checking confirmation…</Button>}
    <Link to="/library" className="verification-library">Browse the library</Link>
  </Card>;
}
