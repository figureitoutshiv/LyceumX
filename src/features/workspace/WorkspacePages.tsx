import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Button, Card, FormField, LinkButton, PageTitle, AsyncState, formatDate } from "../../components/ui";
import { ThemeChoices } from "../../components/WorkspaceTools";
import { useMock } from "../../app/MockStateContext";
import {
  detectedTimezone, preferredTimezone, timezoneOptions, updatePreferences, usePreferences,
} from "../../lib/preferences";
import { isSupabaseConfigured } from "../../lib/supabase/client";
import { feedbackApi, type FeedbackCategory, type FeedbackEntry } from "../../services/api/feedbackAdapter";

const categories: { value: FeedbackCategory; label: string }[] = [
  { value: "general", label: "General feedback" }, { value: "bug", label: "Report a bug" },
  { value: "idea", label: "Suggest an improvement" }, { value: "faculty_access", label: "Request faculty access" },
];
export function PreferencesPage() {
  const prefs = usePreferences();
  const zones = useMemo(timezoneOptions, []);
  return <>
    <PageTitle title="Preferences" detail="Personalize LyceumX on this device." />
    <Card><h2>Theme</h2><p>Follow your device appearance or choose a theme.</p><ThemeChoices /></Card>
    <Card><h2 id="timezone">Timezone</h2>
      <FormField label="Time zone" hint="Sets when your study day resets and how LyceumX displays dates and times on this device.">
        <select value={prefs.timezone} onChange={e => updatePreferences({ timezone: e.target.value })}>
          <option value="auto">Auto ({detectedTimezone()})</option>
          {zones.map(zone => <option key={zone} value={zone}>{zone}</option>)}
        </select>
      </FormField>
      <small>Current time · {new Intl.DateTimeFormat("en-US", {
        timeZone: preferredTimezone(), dateStyle: "medium", timeStyle: "short",
      }).format(new Date())}</small>
    </Card>
    <Card><h2 id="previews">Feature previews</h2><p>Try optional workspace features on this device.</p>
      <label className="preference-option"><span><strong>Compact tables</strong><small>Reduce spacing in data tables.</small></span>
        <input type="checkbox" checked={prefs.compactTables}
          onChange={e => updatePreferences({ compactTables: e.target.checked })} /></label>
      <label className="preference-option"><span><strong>Keyboard shortcuts</strong><small>Use Ctrl/⌘ K for search and Ctrl/⌘ B for the sidebar.</small></span>
        <input type="checkbox" checked={prefs.shortcuts}
          onChange={e => updatePreferences({ shortcuts: e.target.checked })} /></label>
    </Card>
  </>;
}

export function FeedbackPage() {
  const { state, liveAuth } = useMock();
  const [params] = useSearchParams();
  const initial = params.get("category");
  const [category, setCategory] = useState<FeedbackCategory>(
    categories.find(c => c.value === initial)?.value ?? "general",
  );
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (message.trim().length < 10 || status === "sending") return;
    setStatus("sending");
    try {
      await feedbackApi.submit(liveAuth.userId, category, message);
      setStatus("sent"); setMessage("");
    } catch (e) {
      setStatus("error"); setError(e instanceof Error ? e.message : "Unable to submit feedback.");
    }
  }
  return <>
    <PageTitle title="Feedback" detail="Share a bug report, idea, or access request with the faculty team." />
    {isSupabaseConfigured && liveAuth.loading ? <AsyncState kind="loading" title="Checking your session" /> :
      !state.user ? <Card><p>Sign in to submit feedback.</p>
      <LinkButton to={`/auth/sign-in?next=${encodeURIComponent("/feedback" + (initial ? `?category=${initial}` : ""))}`}>Sign in</LinkButton></Card> :
      <Card><form className="stack" onSubmit={e => void submit(e)}>
        <FormField label="Category"><select value={category} onChange={e => setCategory(e.target.value as FeedbackCategory)}>
          {categories.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select></FormField>
        <FormField label="Message" hint="10–2,000 characters. Faculty administrators can read your message and account ID. Avoid passwords and sensitive information.">
          <textarea required minLength={10} maxLength={2000} rows={6} value={message}
            onChange={e => { setMessage(e.target.value); if (status === "sent") setStatus("idle"); }} />
        </FormField>
        {!isSupabaseConfigured && <small>Demo mode saves feedback on this device.</small>}
        {status === "sent" && <p className="notice notice-success" role="status">Feedback submitted.</p>}
        {status === "error" && <p className="notice notice-error" role="alert">{error}</p>}
        <Button type="submit" disabled={status === "sending" || message.trim().length < 10}>
          {status === "sending" ? "Submitting…" : "Submit feedback"}
        </Button>
      </form></Card>}
  </>;
}

export function FeedbackInbox() {
  const [entries, setEntries] = useState<FeedbackEntry[] | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setEntries(null); setError("");
    void feedbackApi.list().then(data => { if (active) setEntries(data); },
      (e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Unable to load feedback."); });
    return () => { active = false; };
  }, [revision]);
  return <>
    <PageTitle title="Feedback inbox" detail="Recent feedback and faculty access requests.">
      <Button variant="secondary" onClick={() => setRevision(n => n + 1)}>Refresh</Button>
    </PageTitle>
    {error ? <AsyncState kind="error" title="Feedback unavailable" detail={error} retry={() => setRevision(n => n + 1)} />
      : !entries ? <AsyncState kind="loading" title="Loading feedback" />
        : entries.length === 0 ? <AsyncState title="No feedback yet" />
          : <Card className="list-card">{entries.map(entry => <div className="list-row feedback-entry" key={entry.id}>
            <div><strong>{categories.find(c => c.value === entry.category)?.label}</strong><small>{formatDate(entry.created_at)}</small></div>
            {entry.category === "faculty_access" && entry.user_id && <small>Account ID · {entry.user_id}</small>}
            <p>{entry.message}</p>
          </div>)}</Card>}
  </>;
}

export function WorkspaceAccessPage() {
  const { state } = useMock();
  return <>
    <PageTitle title="Workspace access" detail="View the areas available to your account." />
    <Card><h2>{state.user?.role === "admin" ? "Faculty workspace" : state.user ? "Student workspace" : "Guest access"}</h2>
      <p>{state.user?.role === "admin" ? "Manage courses, topics and content analytics."
        : state.user ? "Browse courses, practice activities and track your progress."
          : "Browse published learning content. Sign in to save your progress."}</p>
      <div className="row wrap">
        <LinkButton to={state.user?.role === "admin" ? "/admin/topics" : "/library"}>Open workspace</LinkButton>
        {!state.user && <LinkButton to="/auth/sign-in" variant="secondary">Sign in</LinkButton>}
        {state.user?.role === "student" && <LinkButton to="/feedback?category=faculty_access" variant="secondary">Request faculty access</LinkButton>}
      </div>
      <small>Faculty access is assigned by an administrator. Requests are reviewed through the feedback inbox.</small>
    </Card>
  </>;
}

export function ChangelogPage() {
  return <>
    <PageTitle title="Changelog" detail="Recent updates to LyceumX." />
    <Card><span className="eyebrow">Workspace update</span><h2>Account and workspace tools</h2>
      <ul className="change-list"><li>Search navigation and published topics.</li>
        <li>Choose a theme, timezone and optional workspace preferences.</li>
        <li>Send feedback and request faculty access.</li></ul>
    </Card>
    <Card><h2>Learning and content tools</h2><p>Review queues, progress reports, course management and content analytics are available in their respective workspaces.</p></Card>
  </>;
}
export function HelpPage() {
  return <>
    <PageTitle title="Help" detail="Find your way around the learning workspace." />
    <Card><h2>Getting started</h2><p>Browse the library to open a topic, then choose a quiz, debugging lab or case study when available.</p>
      <div className="row wrap"><LinkButton to="/library">Open library</LinkButton><LinkButton to="/review" variant="secondary">Review queue</LinkButton></div>
    </Card>
    <Card><h2>Account and preferences</h2><p>Use the account menu to update your profile, theme and timezone.</p>
      <Link className="text-link" to="/preferences">Open preferences</Link></Card>
    <Card><h2>Need help?</h2><p>Report a bug or share an idea with the faculty team.</p>
      <LinkButton to="/feedback?category=bug" variant="secondary">Send feedback</LinkButton></Card>
  </>;
}
