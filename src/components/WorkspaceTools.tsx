import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  BookOpen, ChevronRight, CircleHelp, Clock, FlaskConical, History, Lightbulb,
  LogIn, LogOut, MessageSquare, Search, Settings, UserRound, WalletCards,
} from "lucide-react";
import { Confirm, Dialog } from "./ui";
import { useMock } from "../app/MockStateContext";
import { useCatalog } from "../features/catalog/useCatalog";
import { authService, authErrorMessage } from "../features/auth/authService";
import { isSupabaseConfigured } from "../lib/supabase/client";
import {
  detectedTimezone, usePreferences, updatePreferences, type ThemePreference,
} from "../lib/preferences";

export function ThemeChoices() {
  const { theme } = usePreferences();
  return <div className="theme-choices" role="group" aria-label="Theme">
    {(["system", "dark", "light"] as ThemePreference[]).map(value =>
      <button key={value} type="button" aria-pressed={theme === value}
        onClick={() => updatePreferences({ theme: value })}>
        <span className="choice-dot" aria-hidden="true" />{value[0].toUpperCase() + value.slice(1)}
      </button>)}
  </div>;
}

function AccountMenu() {
  const { state, liveAuth, update, notify } = useMock();
  const prefs = usePreferences();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setOpen(false); trigger.current?.focus(); }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const user = state.user;
  const close = () => setOpen(false);
  async function signOut() {
    setBusy(true);
    try {
      if (isSupabaseConfigured) await authService.signOut();
      else update(s => ({ ...s, user: null }));
      setConfirm(false);
      navigate("/");
    } catch (error) { notify(authErrorMessage(error), true); }
    finally { setBusy(false); }
  }
  const initials = user?.name.trim().split(/\s+/).slice(0, 2).map(s => s[0]).join("");
  return <div className="account-menu" ref={root}>
    <button ref={trigger} type="button" className="account-trigger" aria-label="Account menu"
      aria-expanded={open} aria-controls={open ? "account-popover" : undefined}
      onClick={() => setOpen(v => !v)}>
      <span className="avatar">{initials || <UserRound size={17} />}</span>
    </button>
    {open && <div id="account-popover" className="account-popover" aria-label="Account menu">
      <div className="account-menu-heading">
        <strong>{user?.name ?? (liveAuth.loading ? "Checking session…" : "Guest")}</strong>
        {user && <small>{user.email}</small>}
      </div>
      <div className="account-menu-group">
        <Link to="/settings" onClick={close}><UserRound size={16} /> Account</Link>
        <Link to="/preferences#previews" onClick={close}><FlaskConical size={16} /> Feature previews</Link>
        <Link to="/changelog" onClick={close}><History size={16} /> Changelog</Link>
      </div>
      <div className="account-menu-group">
        <span className="menu-label">Theme</span>
        <ThemeChoices />
      </div>
      <div className="account-menu-group">
        <Link to="/preferences#timezone" className="timezone-link" onClick={close}>
          <Clock size={16} /><span>Timezone<small>{prefs.timezone === "auto" ? `Auto (${detectedTimezone()})` : prefs.timezone}</small></span>
          <ChevronRight size={15} />
        </Link>
      </div>
      <div className="account-menu-group">
        <Link to="/workspace-access" onClick={close}><WalletCards size={16} /> Workspace access</Link>
        {user ? <button type="button" onClick={() => { close(); setConfirm(true); }}><LogOut size={16} /> Sign out</button>
          : <Link to="/auth/sign-in" onClick={close}><LogIn size={16} /> Sign in</Link>}
      </div>
    </div>}
    {confirm && <Confirm title="Sign out?" message="This will end your session on this device."
      action={busy ? "Signing out…" : "Sign out"} onClose={() => { if (!busy) setConfirm(false); }}
      onConfirm={() => { if (!busy) void signOut(); }} />}
  </div>;
}

function SearchDialog({ onClose }: { onClose: () => void }) {
  const { state } = useMock();
  const { result } = useCatalog();
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const pages = [
    ["Learning library", "/library"], ["Overview", "/dashboard"], ["Review queue", "/review"],
    ["Progress", "/progress"], ["Account settings", "/settings"], ["Preferences", "/preferences"],
    ["Help", "/help"], ["Changelog", "/changelog"],
    ...(state.user?.role === "admin" ? [
      ["Content Studio", "/admin/topics"], ["Courses & modules", "/admin/structure"], ["Analytics", "/admin/analytics"],
      ["Activity", "/admin/activity"],
    ] : []),
  ].filter(([label]) => !needle || label.toLowerCase().includes(needle));
  const topics = needle && result.status === "ready" ? result.data.topics.filter(t =>
    t.status === "published" && `${t.title} ${t.summary}`.toLowerCase().includes(needle)).slice(0, 8) : [];
  return <Dialog title="Search LyceumX" onClose={onClose}>
    <div className="stack">
      <div className="search"><Search size={18} /><input data-autofocus placeholder="Search pages and topics…"
        aria-label="Search pages and topics" value={query} onChange={e => setQuery(e.target.value)} /></div>
      <div className="search-results">
        {pages.length > 0 && <><span className="menu-label">Pages</span>{pages.map(([label, path]) =>
          <Link key={path} to={path} onClick={onClose}><Settings size={15} />{label}</Link>)}</>}
        {topics.length > 0 && <><span className="menu-label">Topics</span>{topics.map(t =>
          <Link key={t.id} to={`/topics/${t.id}`} onClick={onClose}><BookOpen size={15} />{t.title}</Link>)}</>}
        {needle && result.status === "loading" && <small>Loading topics…</small>}
        {needle && result.status === "error" && <small>Topic search is temporarily unavailable.</small>}
        {needle && !pages.length && !topics.length && result.status === "ready" && <p>No matching pages or topics.</p>}
      </div>
    </div>
  </Dialog>;
}

export function HeaderTools() {
  const { state, liveAuth } = useMock();
  const { shortcuts } = usePreferences();
  const [search, setSearch] = useState(false);
  useEffect(() => {
    if (!shortcuts) return;
    const keydown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearch(current => !current);
      }
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [shortcuts]);
  return <div className="header-tools">
    <Link className="header-feedback" to="/feedback" aria-label="Feedback"><MessageSquare size={16} /><span>Feedback</span></Link>
    <button type="button" className="header-search" onClick={() => setSearch(true)} aria-label="Search LyceumX">
      <Search size={20} /><span>Search...</span>{shortcuts && <kbd>Ctrl K</kbd>}
    </button>
    <Link className="header-icon" to="/help" aria-label="Help" title="Help"><CircleHelp size={22} /></Link>
    <Link className="header-icon" to="/preferences#previews" aria-label="Feature previews" title="Feature previews"><Lightbulb size={20} /></Link>
    {!state.user && !liveAuth.loading && <Link className="header-signin" to="/auth/sign-in">Sign in</Link>}
    <AccountMenu />
    {search && <SearchDialog onClose={() => setSearch(false)} />}
  </div>;
}
