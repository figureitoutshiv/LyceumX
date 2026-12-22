import { useEffect, useState, type FormEvent } from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import { BookMarked, MailCheck } from "lucide-react";
import { useMock } from "../../app/MockStateContext";
import {
  Button,
  AsyncState,
  Card,
  Confirm,
  FormField,
  LinkButton,
  PageTitle,
  StatusBadge,
} from "../../components/ui";
import type { Role } from "../../types";
import { demoUsers } from "../../mocks/fixtures";
import { isSupabaseConfigured } from "../../lib/supabase/client";
import { authErrorMessage, authService } from "./authService";

const live = isSupabaseConfigured;
function destination(next: string | null, role: Role) {
  if (
    next?.startsWith("/") &&
    !next.startsWith("//") &&
    !next.includes("\\") &&
    (role === "admin" || !next.startsWith("/admin"))
  )
    return next;
  return role === "admin" ? "/admin/topics" : live ? "/library" : "/dashboard";
}

export function SignIn() {
  const { commit, update, busy, notify, liveAuth } = useMock();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [register, setRegister] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [confirmationSent, setConfirmationSent] = useState(false);
  const [role, setRole] = useState<Role>(
    params.get("role") === "admin" ? "admin" : "student",
  );
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (live) {
      setPending(true);
      setConfirmationSent(false);
      try {
        const session = register
          ? await authService.signUp(email, password, name)
          : await authService.signIn(email, password);
        if (!session) {
          setConfirmationSent(true);
          return;
        }
        const profile = await authService.fetchProfile(
          session.user.id,
          session.user.email ?? email,
        );
        notify(register ? "Account created." : "Signed in.");
        navigate(destination(params.get("next"), profile.role));
      } catch (error) {
        notify(authErrorMessage(error), true);
      } finally {
        setPending(false);
      }
      return;
    }
    const display =
      name.trim() ||
      (role === "admin"
        ? "Dr. Maya Lin"
        : email.split("@")[0].replace(/[._-]/g, " "));
    if (
      await commit(
        (s) => ({ ...s, user: { name: display, email, role } }),
        register ? "Mock account created." : "Signed in.",
      )
    ) {
      const next = params.get("next");
      navigate(destination(next, role));
    }
  };
  return (
    <Card className="auth-card">
      <span className="brand-icon">
        <BookMarked />
      </span>
      <h1>{register ? "Create an account" : "Sign in"}</h1>
      <p>
        {live
          ? "Sign in to your learning workspace."
          : "Access your saved attempts, debugging labs and progress."}
      </p>
      {live && liveAuth.error && (
        <p className="notice notice-error" role="alert">
          {liveAuth.error}
        </p>
      )}
      {live && liveAuth.user && (
        <p className="notice notice-success">
          Signed in as {liveAuth.user.name}.{" "}
          <Link
            className="text-link"
            to={destination(params.get("next"), liveAuth.user.role)}
          >
            Open workspace
          </Link>
        </p>
      )}
      {confirmationSent && (
        <p role="status" className="notice notice-success">
          Check your inbox for the confirmation link. After confirming your
          email, you can sign in.
        </p>
      )}
      <form className="stack" onSubmit={(e) => void submit(e)}>
        {register && (
          <FormField label="Display name">
            <input
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="name"
            />
          </FormField>
        )}
        <FormField label="Email address">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />
        </FormField>
        <FormField label="Password">
          <input
            type="password"
            required
            minLength={live ? (register ? 8 : 1) : 6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={register ? "new-password" : "current-password"}
          />
        </FormField>
        {!live && (
          <FormField label="Mock workspace">
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
            >
              <option value="student">Student</option>
              <option value="admin">Faculty</option>
            </select>
          </FormField>
        )}
        <Link className="text-link" to="/auth/recovery">
          Forgot password?
        </Link>
        <Button disabled={busy || pending} type="submit">
          {pending ? "Please wait…" : register ? "Create account" : "Sign in"}
        </Button>
      </form>
      {!live && (
        <small className="muted">
          Mock authentication · Use any email and a password of at least 6
          characters.
        </small>
      )}
      {!live && (
        <div className="grid two">
          {(["student", "admin"] as const).map((demoRole) => (
            <Button
              key={demoRole}
              variant="secondary"
              onClick={() => {
                update((s) => ({ ...s, user: demoUsers[demoRole] }));
                const next = params.get("next");
                navigate(destination(next, demoRole));
              }}
            >
              {demoRole === "admin" ? "Faculty demo" : "Student demo"}
            </Button>
          ))}
        </div>
      )}
      <div className="row between">
        <Button variant="ghost" onClick={() => setRegister(!register)}>
          {register ? "Already have an account? Sign in" : "Create an account"}
        </Button>
        {(!live || !liveAuth.hasSession) && (
          <Link
            to="/library"
            className="text-link"
            onClick={() => {
              if (!live) update((s) => ({ ...s, user: null }));
            }}
          >
            Browse as guest
          </Link>
        )}
      </div>
    </Card>
  );
}
export function Recovery() {
  const { notify, liveAuth } = useMock();
  const { pathname } = useLocation();
  const [step, setStep] = useState<"request" | "sent" | "reset" | "done">(
    live && pathname === "/auth/reset" ? "reset" : "request",
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pending, setPending] = useState(false);
  async function request(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    try {
      if (live) await authService.requestPasswordReset(email);
      setStep("sent");
    } catch (error) {
      notify(authErrorMessage(error), true);
    } finally {
      setPending(false);
    }
  }
  async function reset(e: FormEvent) {
    e.preventDefault();
    if (password !== confirm) {
      notify("Passwords do not match.", true);
      return;
    }
    setPending(true);
    try {
      if (live) await authService.updatePassword(password);
      setPassword("");
      setConfirm("");
      setStep("done");
    } catch (error) {
      notify(authErrorMessage(error), true);
    } finally {
      setPending(false);
    }
  }
  if (live && step === "reset" && liveAuth.loading && !liveAuth.hasSession)
    return <AsyncState kind="loading" title="Checking your recovery session" />;
  return (
    <Card className="auth-card">
      <div className="row">
        <Button
          variant={step === "request" ? "primary" : "secondary"}
          onClick={() => setStep("request")}
        >
          Request reset
        </Button>
        <Button
          variant={step === "reset" ? "primary" : "secondary"}
          disabled={
            live ? !liveAuth.hasSession || step === "done" : step === "request"
          }
          onClick={() => setStep("reset")}
        >
          Set new password
        </Button>
      </div>
      <h1>{step === "done" ? "Password updated" : "Reset password"}</h1>
      {step === "request" && (
        <form className="stack" onSubmit={(e) => void request(e)}>
          <p>
            {live
              ? "Enter your account email to request a recovery link."
              : "Enter your account email to simulate a recovery link."}
          </p>
          <FormField label="Email address">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </FormField>
          <Button disabled={pending}>
            {pending ? "Sending…" : "Send recovery link"}
          </Button>
        </form>
      )}
      {step === "sent" && (
        <>
          <MailCheck size={40} />
          <p>
            {live
              ? "If an account exists for this address, a recovery link will be sent to your inbox."
              : `Recovery request recorded for ${email}. In this mock workspace you can open the simulated recovery link below.`}
          </p>
          {!live && (
            <Button onClick={() => setStep("reset")}>Open recovery link</Button>
          )}
        </>
      )}
      {step === "reset" && live && !liveAuth.hasSession && (
        <>
          <p role="alert">
            The recovery session is unavailable or expired. Request a new
            recovery link.
          </p>
          <Button onClick={() => setStep("request")}>Request a new link</Button>
        </>
      )}
      {step === "reset" && (!live || liveAuth.hasSession) && (
        <form className="stack" onSubmit={(e) => void reset(e)}>
          <FormField label="New password">
            <input
              type="password"
              minLength={live ? 8 : 6}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </FormField>
          <FormField label="Confirm new password">
            <input
              type="password"
              minLength={live ? 8 : 6}
              required
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </FormField>
          <Button disabled={pending}>
            {pending ? "Updating…" : "Update password"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => setStep("request")}
          >
            Link expired? Request a new one
          </Button>
        </form>
      )}
      {step === "done" && (
        <>
          <p>
            {live
              ? "Your password has been updated."
              : "Your mock password update is complete."}
          </p>
          <LinkButton to="/auth/sign-in">Return to sign in</LinkButton>
        </>
      )}
      <Link to="/auth/sign-in" className="text-link">
        Back to sign in
      </Link>
    </Card>
  );
}
export function AccountSettings() {
  const { state, commit, update, busy, notify, liveAuth } = useMock();
  const navigate = useNavigate();
  const [name, setName] = useState(state.user?.name ?? "");
  const [pending, setPending] = useState(false);
  const [dialog, setDialog] = useState<"signout" | "delete" | null>(null);
  useEffect(() => {
    setName(state.user?.name ?? "");
  }, [state.user?.name]);
  const saveName = async (e: FormEvent) => {
    e.preventDefault();
    if (live && liveAuth.userId) {
      setPending(true);
      try {
        const saved = await authService.updateDisplayName(
          liveAuth.userId,
          name,
        );
        liveAuth.setDisplayName(saved);
        notify("Display name saved.");
      } catch (error) {
        notify(authErrorMessage(error), true);
      } finally {
        setPending(false);
      }
      return;
    }
    await commit(
      (s) => ({ ...s, user: s.user ? { ...s.user, name: name.trim() } : null }),
      "Display name saved.",
    );
  };
  if (live && liveAuth.loading)
    return <AsyncState kind="loading" title="Loading account settings" />;
  if (live && liveAuth.error)
    return (
      <>
        <AsyncState
          kind="error"
          title="Account unavailable"
          detail={liveAuth.error}
          retry={liveAuth.refreshProfile}
        />
        <LinkButton to="/auth/sign-in" variant="secondary">
          Return to sign in
        </LinkButton>
      </>
    );
  return (
    <>
      <PageTitle
        title="Account settings"
        detail={
          live
            ? "Manage your profile and session."
            : "Manage your profile, session and mock workspace settings."
        }
      />
      {state.user ? (
        <>
          <Card>
            <h2>Profile</h2>
            <form className="stack" onSubmit={(e) => void saveName(e)}>
              <FormField label="Display name">
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  maxLength={100}
                />
              </FormField>
              <FormField label="Email address">
                <input readOnly value={state.user.email} />
              </FormField>
              <Button disabled={busy || pending || !name.trim()} type="submit">
                Save display name
              </Button>
            </form>
          </Card>
          <Card>
            <h2>Security & session</h2>
            <p>Signed in as {state.user.role}.</p>
            <div className="row wrap">
              <LinkButton to="/auth/recovery" variant="secondary">
                Reset password
              </LinkButton>
              <Button variant="secondary" onClick={() => setDialog("signout")}>
                Sign out
              </Button>
            </div>
          </Card>
          {!live && (
            <Card>
              <h2>Privacy</h2>
              <h3>Account deletion</h3>
              <p>A mock account deletion request is recorded for review.</p>
              {state.deletionRequested ? (
                <StatusBadge status="Request pending" />
              ) : (
                <Button variant="danger" onClick={() => setDialog("delete")}>
                  Request account deletion
                </Button>
              )}
            </Card>
          )}
        </>
      ) : (
        <Card>
          <h2>You are browsing as a guest</h2>
          <LinkButton to="/auth/sign-in">Sign in</LinkButton>
        </Card>
      )}
      {!live && (
        <Card>
          <h2>Mock service controls</h2>
          <p>Test the application's loading and error handling.</p>
          <FormField
            label={`Simulated response delay (${state.settings.delay} ms)`}
          >
            <input
              type="range"
              min="0"
              max="2000"
              step="250"
              value={state.settings.delay}
              onChange={(e) =>
                update((s) => ({
                  ...s,
                  settings: { ...s.settings, delay: Number(e.target.value) },
                }))
              }
            />
          </FormField>
          <label className="row">
            <input
              type="checkbox"
              checked={state.settings.fail}
              onChange={(e) =>
                update((s) => ({
                  ...s,
                  settings: { ...s.settings, fail: e.target.checked },
                }))
              }
            />{" "}
            Simulate API errors
          </label>
        </Card>
      )}
      {dialog && (
        <Confirm
          title={
            dialog === "signout"
              ? "Sign out of Coursework?"
              : "Request account deletion?"
          }
          message={
            dialog === "signout"
              ? live
                ? "This will end your session on this device."
                : "Your mock learning progress is saved on this device."
              : "The deletion request will be recorded in the mock workspace."
          }
          action={dialog === "signout" ? "Sign out" : "Submit request"}
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            if (dialog === "signout") {
              if (pending) return;
              if (live) {
                setPending(true);
                try {
                  await authService.signOut();
                  navigate("/");
                } catch (error) {
                  notify(authErrorMessage(error), true);
                } finally {
                  setPending(false);
                }
              } else {
                update((s) => ({ ...s, user: null }));
                navigate("/");
              }
            } else if (
              await commit(
                (s) => ({ ...s, deletionRequested: true }),
                "Deletion request submitted.",
              )
            )
              setDialog(null);
          }}
        />
      )}
    </>
  );
}
