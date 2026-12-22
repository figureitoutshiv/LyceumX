import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { initialState } from "../mocks/fixtures";
import { mockRequest } from "../services/api";
import type { MockState } from "../types";
import { Toast } from "../components/ui";
import { isSupabaseConfigured } from "../lib/supabase/client";
import { useLiveAuth } from "../features/auth/useLiveAuth";

type StateUpdate = (state: MockState) => MockState;
interface ContextValue {
  state: MockState;
  update: (change: StateUpdate) => void;
  commit: (change: StateUpdate, message?: string) => Promise<boolean>;
  notify: (message: string, error?: boolean) => void;
  busy: boolean;
  liveAuth: ReturnType<typeof useLiveAuth>;
}
const Context = createContext<ContextValue | null>(null);
const key = "lyceumx-v1";
function load(): MockState {
  if (isSupabaseConfigured) {
    return {
      user: null,
      courses: [],
      topics: [],
      drafts: {},
      live: {},
      attempts: [],
      debug: {},
      read: [],
      reflections: {},
      review: [],
      settings: { delay: 0, fail: false },
      deletionRequested: false,
    };
  }
  try {
    const saved = localStorage.getItem(key);
    return saved ? (JSON.parse(saved) as MockState) : initialState();
  } catch {
    return initialState();
  }
}
export function MockStateProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState(load);
  const liveAuth = useLiveAuth();
  const workspaceState = isSupabaseConfigured
    ? { ...state, user: liveAuth.user }
    : state;
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [toast, setToast] = useState<{
    message: string;
    error: boolean;
  } | null>(null);
  useEffect(() => {
    if (isSupabaseConfigured) return;
    try {
      localStorage.setItem(key, JSON.stringify(state));
    } catch {
      /* Keep the current session usable. */
    }
  }, [state]);
  useEffect(() => {
    if (!toast) return;
    const timeout = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(timeout);
  }, [toast]);
  const notify = (message: string, error = false) =>
    setToast({ message, error });
  const commit = async (change: StateUpdate, message?: string) => {
    if (isSupabaseConfigured) {
      notify(
        "This learning action is available in the mock workspace. Live activity services are not connected yet.",
        true,
      );
      return false;
    }
    if (pending.current) return false;
    pending.current = true;
    setBusy(true);
    try {
      await mockRequest(state.settings, () => true);
      setState(change);
      if (message) notify(message);
      return true;
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "Something went wrong.",
        true,
      );
      return false;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  return (
    <Context.Provider
      value={{
        state: workspaceState,
        update: (change) => {
          if (!isSupabaseConfigured) setState(change);
        },
        commit,
        notify,
        busy,
        liveAuth,
      }}
    >
      {children}
      {busy && (
        <div role="status" className="request-status">
          Saving to mock service…
        </div>
      )}
      {toast && (
        <Toast
          message={toast.message}
          error={toast.error}
          onClose={() => setToast(null)}
        />
      )}
    </Context.Provider>
  );
}
export function useMock() {
  const value = useContext(Context);
  if (!value) throw new Error("MockStateProvider missing");
  return value;
}
