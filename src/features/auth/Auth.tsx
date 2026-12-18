import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { BookMarked, MailCheck } from "lucide-react";
import { useMock } from "../../app/MockStateContext";
import {
  Button,
  Card,
  Confirm,
  FormField,
  LinkButton,
  PageTitle,
  StatusBadge,
} from "../../components/ui";
import type { Role } from "../../types";
import { demoUsers } from "../../mocks/fixtures";

export function SignIn() {
  const { commit, update, busy } = useMock();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [register, setRegister] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>(
    params.get("role") === "admin" ? "admin" : "student",
  );
  const submit = async (e: FormEvent) => {
    e.preventDefault();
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
      navigate(
        next?.startsWith("/") && !next.startsWith("//")
          ? next
          : role === "admin"
            ? "/admin/topics"
            : "/dashboard",
      );
    }
  };
  return (
    <Card className="auth-card">
      <span className="brand-icon">
        <BookMarked />
      </span>
      <h1>{register ? "Create an account" : "Sign in"}</h1>
      <p>Access your saved attempts, debugging labs and progress.</p>
      <form className="stack" onSubmit={(e) => void submit(e)}>
        {register && (
          <FormField label="Display name">
            <input
              required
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
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={register ? "new-password" : "current-password"}
          />
        </FormField>
        <FormField label="Mock workspace">
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as Role)}
          >
            <option value="student">Student</option>
            <option value="admin">Faculty</option>
          </select>
        </FormField>
        <Link className="text-link" to="/auth/recovery">
          Forgot password?
        </Link>
        <Button disabled={busy} type="submit">
          {register ? "Create account" : "Sign in"}
        </Button>
      </form>
      <small className="muted">
        Mock authentication · Use any email and a password of at least 6
        characters.
      </small>
      <div className="grid two">
        {(["student", "admin"] as const).map((demoRole) => (
          <Button
            key={demoRole}
            variant="secondary"
            onClick={() => {
              update((s) => ({ ...s, user: demoUsers[demoRole] }));
              const next = params.get("next");
              navigate(
                next?.startsWith("/") &&
                  !next.startsWith("//") &&
                  (demoRole === "admin" || !next.startsWith("/admin"))
                  ? next
                  : demoRole === "admin"
                    ? "/admin/topics"
                    : "/dashboard",
              );
            }}
          >
            {demoRole === "admin" ? "Faculty demo" : "Student demo"}
          </Button>
        ))}
      </div>
      <div className="row between">
        <Button variant="ghost" onClick={() => setRegister(!register)}>
          {register ? "Already have an account? Sign in" : "Create an account"}
        </Button>
        <Link
          to="/library"
          className="text-link"
          onClick={() => update((s) => ({ ...s, user: null }))}
        >
          Browse as guest
        </Link>
      </div>
    </Card>
  );
}
export function Recovery() {
  const { notify } = useMock();
  const [step, setStep] = useState<"request" | "sent" | "reset" | "done">(
    "request",
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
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
          disabled={step === "request"}
          onClick={() => setStep("reset")}
        >
          Set new password
        </Button>
      </div>
      <h1>{step === "done" ? "Password updated" : "Reset password"}</h1>
      {step === "request" && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            setStep("sent");
          }}
        >
          <p>Enter your account email to simulate a recovery link.</p>
          <FormField label="Email address">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </FormField>
          <Button>Send recovery link</Button>
        </form>
      )}
      {step === "sent" && (
        <>
          <MailCheck size={40} />
          <p>
            Recovery request recorded for {email}. In this mock workspace you
            can open the simulated recovery link below.
          </p>
          <Button onClick={() => setStep("reset")}>Open recovery link</Button>
        </>
      )}
      {step === "reset" && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            if (password !== confirm) {
              notify("Passwords do not match.", true);
              return;
            }
            setStep("done");
          }}
        >
          <FormField label="New password">
            <input
              type="password"
              minLength={6}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </FormField>
          <FormField label="Confirm new password">
            <input
              type="password"
              minLength={6}
              required
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </FormField>
          <Button>Update password</Button>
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
          <p>Your mock password update is complete.</p>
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
  const { state, commit, update, busy } = useMock();
  const navigate = useNavigate();
  const [name, setName] = useState(state.user?.name ?? "");
  const [dialog, setDialog] = useState<"signout" | "delete" | null>(null);
  return (
    <>
      <PageTitle
        title="Account settings"
        detail="Manage your profile, session and mock workspace settings."
      />
      {state.user ? (
        <>
          <Card>
            <h2>Profile</h2>
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                void commit(
                  (s) => ({
                    ...s,
                    user: s.user ? { ...s.user, name: name.trim() } : null,
                  }),
                  "Display name saved.",
                );
              }}
            >
              <FormField label="Display name">
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </FormField>
              <FormField label="Email address">
                <input readOnly value={state.user.email} />
              </FormField>
              <Button disabled={busy || !name.trim()} type="submit">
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
        </>
      ) : (
        <Card>
          <h2>You are browsing as a guest</h2>
          <LinkButton to="/auth/sign-in">Sign in</LinkButton>
        </Card>
      )}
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
      {dialog && (
        <Confirm
          title={
            dialog === "signout"
              ? "Sign out of Coursework?"
              : "Request account deletion?"
          }
          message={
            dialog === "signout"
              ? "Your mock learning progress is saved on this device."
              : "The deletion request will be recorded in the mock workspace."
          }
          action={dialog === "signout" ? "Sign out" : "Submit request"}
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            if (dialog === "signout") {
              update((s) => ({ ...s, user: null }));
              navigate("/");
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
