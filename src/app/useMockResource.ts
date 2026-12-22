import { useEffect, useState } from "react";
import { useMock } from "./MockStateContext";
import type { MockState } from "../types";

type Resource<T> =
  | { status: "loading" }
  | { status: "ready"; data: T }
  | { status: "error"; message: string };

export function useMockResource<Input, T = Input>(
  value: Input,
  read: (value: Input, settings: MockState["settings"]) => Promise<T>,
) {
  const {
    state: { settings },
  } = useMock();
  const [request, setRequest] = useState(0);
  const [result, setResult] = useState<Resource<T>>({ status: "loading" });
  useEffect(() => {
    let cancelled = false;
    setResult({ status: "loading" });
    void read(value, settings).then(
      (data) => {
        if (!cancelled) setResult({ status: "ready", data });
      },
      (error: unknown) => {
        if (!cancelled)
          setResult({
            status: "error",
            message:
              error instanceof Error ? error.message : "Unable to load data.",
          });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [value, settings, request, read]);
  return { result, retry: () => setRequest((current) => current + 1) };
}
