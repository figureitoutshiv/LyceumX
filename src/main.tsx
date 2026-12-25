import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AppRouter } from "./app/Router";
import { ErrorBoundary } from "./app/ErrorBoundary";
import { MockStateProvider } from "./app/MockStateContext";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./styles/tokens.css";
import "./styles/app.css";
import "./styles/workspace.css";
import "./styles/loading.css";
import "./styles/activity.css";
import "./styles/verification.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <MockStateProvider>
        <AppRouter />
      </MockStateProvider>
    </ErrorBoundary>
  </StrictMode>,
);
