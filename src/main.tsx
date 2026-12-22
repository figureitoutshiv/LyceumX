import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AppRouter } from "./app/Router";
import { ErrorBoundary } from "./app/ErrorBoundary";
import { MockStateProvider } from "./app/MockStateContext";
import "./styles/tokens.css";
import "./styles/app.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <MockStateProvider>
        <AppRouter />
      </MockStateProvider>
    </ErrorBoundary>
  </StrictMode>,
);
