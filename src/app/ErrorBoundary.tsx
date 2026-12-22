import { Component, type ReactNode } from "react";
import { Card } from "../components/ui";

export class ErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed)
      return (
        <main className="public-main">
          <Card className="empty">
            <h1>Something went wrong</h1>
            <p>Reload the workspace to try again.</p>
            <button
              className="button button-primary"
              onClick={() => location.reload()}
            >
              Try again
            </button>
            <a className="text-link" href="/">
              Return home
            </a>
          </Card>
        </main>
      );
    return this.props.children;
  }
}
