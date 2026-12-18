import { useEffect, useState } from "react";
import { useMock } from "./MockStateContext";
import { mockRequest } from "../services/api";

type Resource<T> =
  | { status: "loading" }
  | { status: "ready"; data: T }
  | { status: "error"; message: string };

export function useMockResource<T>(value: T) {
  const {
    state: { settings },
  } = useMock();
  const [request, setRequest] = useState(0);
  const [result, setResult] = useState<Resource<T>>({ status: "loading" });
  useEffect(() => {
    let cancelled = false;
    setResult({ status: "loading" });
    void mockRequest(settings, () => value).then(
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
  }, [value, settings, request]);
  return { result, retry: () => setRequest((current) => current + 1) };
}
