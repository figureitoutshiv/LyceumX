import {
  BookOpen,
  LayoutDashboard,
  RotateCcw,
  BarChart3,
  Settings,
  Layers,
  ArrowLeft,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  MessageSquare,
  Activity,
  X,
} from "lucide-react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { useMock } from "../app/MockStateContext";
import { Card, LinkButton } from "../components/ui";
import { demoUsers } from "../mocks/fixtures";
import { isSupabaseConfigured } from "../lib/supabase/client";
import { preferredTimezone, usePreferences } from "../lib/preferences";
import { HeaderTools } from "../components/WorkspaceTools";
import { progressAdapter } from "../services/api/progressAdapter";
import brandLogo from "../assets/lyceumx-logo.svg";

const SIDEBAR_KEY = "cw_sidebar_collapsed";
function readCollapsed() {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === "true";
  } catch {
    return false;
  }
}
function persistCollapsed(value: boolean) {
  try {
    localStorage.setItem(SIDEBAR_KEY, String(value));
  } catch {
    // Storage may be blocked; the state still works for this visit.
  }
}

export function Brand() {
  return (
    <Link to="/" className="brand">
      <span className="brand-icon brand-icon-image">
        <img src={brandLogo} alt="" />
      </span>
      <span className="brand-name">LyceumX</span>
      <span className="brand-sub">Coursework</span>
    </Link>
  );
}
const studentNav = [
  { to: "/dashboard", title: "Overview", icon: LayoutDashboard },
  { to: "/library", title: "Library", icon: BookOpen },
  { to: "/review", title: "Review", icon: RotateCcw },
  { to: "/progress", title: "Progress", icon: BarChart3 },
];
const adminNav = [
  { to: "/admin/topics", title: "Topics", icon: BookOpen },
  { to: "/admin/structure", title: "Courses & modules", icon: Layers },
  { to: "/admin/analytics", title: "Analytics", icon: BarChart3 },
  { to: "/admin/activity", title: "Activity", icon: Activity },
  { to: "/admin/feedback", title: "Feedback", icon: MessageSquare },
];
function Tools() {
  return <HeaderTools />;
}
export function PublicShell() {
  return (
    <>
      <header className="public-header">
        <Brand />
        <nav className="row">
          <Link to="/library">Library</Link>
          <Tools />
        </nav>
      </header>
      <main className="public-main" id="main">
        <Outlet />
      </main>
      <footer className="public-header footer">
        <Brand />
        <span>
          {isSupabaseConfigured
            ? "Public access for published courses and case studies"
            : "Public access for sample quizzes and case studies"}
        </span>
        <Link to="/library">Library</Link>
      </footer>
    </>
  );
}
function Workspace({ admin = false }: { admin?: boolean }) {
  const { state, update } = useMock();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [liveDueCount, setLiveDueCount] = useState<number | null>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const location = useLocation();
  const { shortcuts, timezone } = usePreferences();
  const nav = admin ? adminNav : studentNav;
  const section =
    nav.find((n) => location.pathname.startsWith(n.to))?.title ??
    (admin ? "Topics" : "Library");
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
      if (shortcuts && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "b") {
        event.preventDefault();
        setCollapsed((current) => {
          persistCollapsed(!current);
          return !current;
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shortcuts]);
  useEffect(() => {
    if (!open) return;
    const menu = menuRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const elements = Array.from(
        sidebarRef.current?.querySelectorAll<HTMLElement>("a[href], button:not(:disabled)") ?? [],
      ).filter((element) => element.getClientRects().length > 0);
      const first = elements[0];
      const last = elements[elements.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    const onResize = () => {
      if (window.matchMedia("(min-width: 901px)").matches) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
      menu?.focus();
    };
  }, [open]);
  useEffect(() => {
    if (admin || !isSupabaseConfigured || !state.user) {
      setLiveDueCount(null);
      return;
    }
    let active = true;
    const refreshDueCount = () => {
      void progressAdapter.overview(preferredTimezone()).then(data => {
        if (active) setLiveDueCount(data.due_count);
      }).catch(() => {
        if (active) setLiveDueCount(null);
      });
    };
    refreshDueCount();
    window.addEventListener("focus", refreshDueCount);
    window.addEventListener("lyceumx:review-queue-updated", refreshDueCount);
    return () => {
      active = false;
      window.removeEventListener("focus", refreshDueCount);
      window.removeEventListener("lyceumx:review-queue-updated", refreshDueCount);
    };
  }, [admin, location.pathname, state.user, timezone]);
  const mockDue = state.user
    ? state.review.filter(
        (item) =>
          item.due.slice(0, 10) <= new Date().toISOString().slice(0, 10),
      ).length
    : 0;
  const due = isSupabaseConfigured ? liveDueCount ?? 0 : mockDue;
  const trail = admin
    ? section
    : location.pathname.includes("/topics/")
      ? "Topic workspace"
      : location.pathname.includes("/courses/")
        ? "Course syllabus"
        : "";
  const entries = nav.map(({ to, title, icon: Icon }) => (
    <NavLink
      key={to}
      to={to}
      title={title}
      aria-label={title}
      onClick={() => setOpen(false)}
      className={({ isActive }) =>
        `nav-item ${isActive || (title === section && !admin) ? "active" : ""}`
      }
    >
      <Icon size={20} />
      <span className="nav-label">{title}</span>
      {title === "Review" && due > 0 && (
        <span className="nav-count">{due}</span>
      )}
    </NavLink>
  ));
  const toggleLabel = collapsed ? "Expand sidebar" : "Collapse sidebar";
  return (
    <div className={`workspace ${collapsed ? "sidebar-collapsed" : ""}`}>
      <aside ref={sidebarRef} id="app-sidebar" className={`sidebar ${open ? "sidebar-open" : ""}`}>
        <button ref={closeRef} type="button" className="drawer-close icon-button" aria-label="Close navigation" onClick={() => setOpen(false)}>
          <X size={18} />
        </button>
        <Brand />
        <div className="stack">
          <div className="eyebrow">
            {admin ? "Content Studio" : "Learning workspace"}
          </div>
          <nav aria-label="Primary navigation">{entries}</nav>
        </div>
        <div className="sidebar-foot">
          <div className="sidebar-foot-text">
            <strong>{admin ? "Faculty workspace" : "Learning workspace"}</strong>
            <small>{admin ? "Content management" : "Student area"}</small>
          </div>
          {state.user && !isSupabaseConfigured && (
            <Link
              className="nav-item"
              to={admin ? "/dashboard" : "/admin/topics"}
              title={admin ? "Student demo" : "Faculty demo"}
              aria-label={admin ? "Student demo" : "Faculty demo"}
              onClick={() => {
                setOpen(false);
                update((s) => ({
                  ...s,
                  user: demoUsers[admin ? "student" : "admin"],
                }));
              }}
            >
              {admin ? <BookOpen size={18} /> : <Settings size={18} />}{" "}
              <span className="nav-label">{admin ? "Student demo" : "Faculty demo"}</span>
            </Link>
          )}
          {isSupabaseConfigured && state.user?.role === "admin" && (
            <Link
              to={admin ? "/library" : "/admin/topics"}
              className="nav-item"
              title={admin ? "Learning library" : "Content Studio"}
              aria-label={admin ? "Learning library" : "Content Studio"}
              onClick={() => setOpen(false)}
            >
              {admin ? <BookOpen size={18} /> : <Settings size={18} />}
              <span className="nav-label">{admin ? "Learning library" : "Content Studio"}</span>
            </Link>
          )}
        </div>
      </aside>
      {open && (
        <button
          className="scrim"
          aria-label="Close navigation"
          onClick={() => setOpen(false)}
        />
      )}
      <div className="workspace-body">
        <header className="topbar">
          <button
            ref={menuRef}
            className="mobile-menu icon-button"
            onClick={() => setOpen(!open)}
            aria-label="Toggle navigation"
            aria-expanded={open}
            aria-controls="app-sidebar"
          >
            {open ? <X /> : <Menu />}
          </button>
          <button
            type="button"
            className="sidebar-toggle"
            onClick={() => {
              setCollapsed((current) => {
                persistCollapsed(!current);
                return !current;
              });
            }}
            aria-label={toggleLabel}
            aria-expanded={!collapsed}
            aria-controls="app-sidebar"
            title={`${toggleLabel} (Ctrl/⌘ B)`}
          >
            {collapsed ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}
          </button>
          <div className="workspace-crumbs" aria-label="Current location">
            <Link to={admin ? "/admin/topics" : "/library"}>
              {admin ? "Content Studio" : "Learning"}
            </Link>
            <span className="breadcrumb-separator" aria-hidden="true">/</span>
            <span aria-current="page">{trail || section}</span>
          </div>
          <Tools />
        </header>
        <main id="main" className="workspace-main">
          <Outlet />
        </main>
        {!admin && (
          <nav className="bottom-nav" aria-label="Mobile primary navigation">
            {entries}
          </nav>
        )}
      </div>
    </div>
  );
}
export function StudentShell() {
  return <Workspace />;
}
export function AdminShell() {
  const { state, liveAuth } = useMock();
  const location = useLocation();
  if (isSupabaseConfigured && liveAuth.loading)
    return (
      <main id="main" className="public-main">
        <Card className="empty">
          <p role="status">Checking faculty access…</p>
        </Card>
      </main>
    );
  if (state.user?.role !== "admin")
    return (
      <main id="main" className="public-main">
        <Card className="empty">
          <h1>Faculty access required</h1>
          <p>
            {isSupabaseConfigured
              ? "An administrator-assigned faculty role is required."
              : "Sign in to the mock faculty workspace to manage course content."}
          </p>
          <div className="row wrap">
            <LinkButton
              to={`/auth/sign-in?${isSupabaseConfigured ? "" : "role=admin&"}next=${encodeURIComponent(location.pathname + location.search)}`}
            >
              Sign in as faculty
            </LinkButton>
            <LinkButton to="/library" variant="secondary">
              Back to library
            </LinkButton>
          </div>
        </Card>
      </main>
    );
  return <Workspace admin />;
}
export function FocusShell() {
  const { pathname } = useLocation();
  const id =
    pathname.split("/")[pathname.startsWith("/learn/") ? 3 : 2] ||
    "naive-bayes";
  return (
    <>
      <header className="public-header focus-header">
        <Link className="row" to={`/topics/${id}`}>
          <ArrowLeft size={18} /> Back to topic
        </Link>
        <strong>
          {pathname.includes("/debug")
            ? "Debugging lab"
            : pathname.includes("/case") || pathname.includes("/industry")
              ? "Industry case study"
              : "MCQ assessment"}
        </strong>
        <div className="row">
          <Tools />
        </div>
      </header>
      <main className="focus-main" id="main">
        <Outlet />
      </main>
    </>
  );
}
export function AuthShell() {
  return (
    <div className="auth-layout">
      <header className="public-header">
        <Brand />
        <div className="row">
          <Tools />
          <Link to="/library">Back to library</Link>
        </div>
      </header>
      <main className="auth-main" id="main">
        <Outlet />
      </main>
    </div>
  );
}
