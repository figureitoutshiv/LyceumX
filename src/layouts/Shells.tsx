import {
  BookOpen,
  LayoutDashboard,
  RotateCcw,
  BarChart3,
  Settings,
  Layers,
  LogIn,
  ArrowLeft,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  Moon,
  X,
} from "lucide-react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useEffect, useState } from "react";
import { useMock } from "../app/MockStateContext";
import { Card, LinkButton } from "../components/ui";
import { demoUsers } from "../mocks/fixtures";
import { isSupabaseConfigured } from "../lib/supabase/client";
import lightIcon from "../components/ui/Charcoal Aristotle Bust Emblem.png";
import darkIcon from "../components/ui/Icon for dark Mode.png";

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
        <img className="brand-icon-light" src={lightIcon} alt="" />
        <img className="brand-icon-dark" src={darkIcon} alt="" />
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
];
function applyFavicon(dark: boolean) {
  const href = dark ? darkIcon : lightIcon;
  for (const rel of ["icon", "apple-touch-icon"]) {
    let link = document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
    if (!link) {
      link = document.createElement("link");
      link.rel = rel;
      document.head.append(link);
    }
    link.type = "image/png";
    link.href = href;
  }
}
function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === "dark");
  const label = dark ? "Switch to light mode" : "Switch to dark mode";
  useEffect(() => {
    applyFavicon(dark);
  }, [dark]);

  function toggle() {
    const theme = dark ? "light" : "dark";
    const root = document.documentElement;
    root.dataset.theme = theme;
    setDark(!dark);
    document.querySelector('meta[name="theme-color"]')?.setAttribute(
      "content", getComputedStyle(root).getPropertyValue("--canvas").trim(),
    );
    try {
      localStorage.setItem("lyceumx.theme", theme);
    } catch {
      // Keep the selection for this visit when storage is unavailable.
    }
  }

  return (
    <button type="button" className="theme-toggle" onClick={toggle} aria-label={label} title={label}>
      {dark ? <Sun size={19} /> : <Moon size={19} />}
    </button>
  );
}

function Account() {
  const { state, liveAuth } = useMock();
  if (isSupabaseConfigured && liveAuth.loading)
    return <small role="status">Checking session…</small>;
  return state.user ? (
    <Link
      to="/settings"
      className="account"
      aria-label={`Account settings for ${state.user.name}`}
    >
      <span className="avatar">
        {state.user.name
          .split(" ")
          .map((s) => s[0])
          .slice(0, 2)
          .join("")}
      </span>
      <span>{state.user.name}</span>
    </Link>
  ) : (
    <LinkButton to="/auth/sign-in" variant="secondary">
      <LogIn size={16} /> Sign in
    </LinkButton>
  );
}
export function PublicShell() {
  return (
    <>
      <header className="public-header">
        <Brand />
        <nav className="row">
          <Link to="/library">Library</Link>
          <ThemeToggle />
          {isSupabaseConfigured ? (
            <Account />
          ) : (
            <LinkButton to="/auth/sign-in" variant="secondary">
              Sign in
            </LinkButton>
          )}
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
  const location = useLocation();
  const nav = admin ? adminNav : studentNav;
  const section =
    nav.find((n) => location.pathname.startsWith(n.to))?.title ??
    (admin ? "Topics" : "Library");
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "b") {
        event.preventDefault();
        setCollapsed((current) => {
          persistCollapsed(!current);
          return !current;
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const due = state.user
    ? state.review.filter(
        (item) =>
          item.due.slice(0, 10) <= new Date().toISOString().slice(0, 10),
      ).length
    : 0;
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
      <aside id="app-sidebar" className={`sidebar ${open ? "sidebar-open" : ""}`}>
        <Brand />
        <div className="stack">
          <div className="eyebrow">
            {admin ? "Content Studio" : "Learning workspace"}
          </div>
          <nav aria-label="Primary navigation">{entries}</nav>
        </div>
        <div className="sidebar-foot">
          <div className="sidebar-foot-text">
            <strong>{admin ? "Faculty Workspace" : "Fall Term 2026"}</strong>
            <small>{admin ? "Fall Term 2026" : "Machine Learning Track"}</small>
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
            className="mobile-menu icon-button"
            onClick={() => setOpen(!open)}
            aria-label="Toggle navigation"
            aria-expanded={open}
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
          <span>
            {admin ? "Content Studio" : section}
            {trail && (
              <>
                {" "}
                <span className="breadcrumb-separator">/</span> {trail}
              </>
            )}
          </span>
          <ThemeToggle />
          <Account />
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
          <ThemeToggle />
          <Account />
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
          <ThemeToggle />
          <Link to="/library">Back to library</Link>
        </div>
      </header>
      <main className="auth-main" id="main">
        <Outlet />
      </main>
    </div>
  );
}
