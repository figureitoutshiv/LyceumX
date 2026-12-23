import { useSyncExternalStore } from "react";

export type ThemePreference = "system" | "dark" | "light";
type Preferences = {
  theme: ThemePreference;
  resolvedTheme: "dark" | "light";
  timezone: string;
  compactTables: boolean;
  shortcuts: boolean;
};
const key = "lyceumx.preferences";
const media = window.matchMedia("(prefers-color-scheme: dark)");
const listeners = new Set<() => void>();
function validZone(zone: string) {
  try { new Intl.DateTimeFormat("en", { timeZone: zone }); return true; }
  catch { return false; }
}
function resolveTheme(theme: ThemePreference): Preferences["resolvedTheme"] {
  return theme === "system" ? (media.matches ? "dark" : "light") : theme;
}
function readPreferences(): Preferences {
  let saved: Partial<Preferences> = {};
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === "object") saved = parsed as Partial<Preferences>;
    }
    else {
      const legacy = localStorage.getItem("lyceumx.theme");
      if (legacy === "dark" || legacy === "light") saved.theme = legacy;
    }
  } catch { /* Storage can be unavailable or contain invalid JSON. */ }
  const theme = saved.theme === "dark" || saved.theme === "light" ? saved.theme : "system";
  return {
    theme, resolvedTheme: resolveTheme(theme),
    timezone: typeof saved.timezone === "string" && validZone(saved.timezone) ? saved.timezone : "auto",
    compactTables: saved.compactTables === true, shortcuts: saved.shortcuts !== false,
  };
}
let preferences = readPreferences();
function apply() {
  document.documentElement.dataset.theme = preferences.resolvedTheme;
  document.documentElement.dataset.tableDensity = preferences.compactTables ? "compact" : "comfortable";
  document.querySelector('meta[name="theme-color"]')?.setAttribute(
    "content", preferences.resolvedTheme === "dark" ? "#171717" : "#ffffff",
  );
}
function publish() { apply(); listeners.forEach(listener => listener()); }
apply();
media.addEventListener("change", () => {
  if (preferences.theme !== "system") return;
  preferences = { ...preferences, resolvedTheme: resolveTheme("system") };
  publish();
});
window.addEventListener("storage", event => {
  if (event.key !== key && event.key !== null) return;
  preferences = readPreferences();
  publish();
});
export function updatePreferences(patch: Partial<Omit<Preferences, "resolvedTheme">>) {
  if (patch.timezone && patch.timezone !== "auto" && !validZone(patch.timezone)) return;
  preferences = { ...preferences, ...patch };
  preferences.resolvedTheme = resolveTheme(preferences.theme);
  try {
    const { resolvedTheme: _resolved, ...saved } = preferences;
    void _resolved;
    localStorage.setItem(key, JSON.stringify(saved));
    localStorage.removeItem("lyceumx.theme");
  } catch { /* Keep preferences for this visit. */ }
  publish();
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function usePreferences() {
  return useSyncExternalStore(subscribe, () => preferences);
}
export function detectedTimezone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}
export function preferredTimezone() {
  return preferences.timezone === "auto" ? detectedTimezone() : preferences.timezone;
}
export function timezoneOptions() {
  const intl = Intl as typeof Intl & { supportedValuesOf?: (key: string) => string[] };
  const zones = intl.supportedValuesOf?.("timeZone") ?? ["UTC", detectedTimezone()];
  return [...new Set(["UTC", detectedTimezone(), ...zones])].sort();
}
