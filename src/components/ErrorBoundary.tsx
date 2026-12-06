import { Component, ReactNode } from 'react';

interface Props {
  label: string;
  children: ReactNode;
}

interface State {
  failed: boolean;
}

/** Panel-level boundary: one broken panel must not take down the terminal. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    // Keep the failure visible in devtools without crashing the app shell.
    console.error(`Panel failed: ${this.props.label}`, error);
  }

  render() {
    if (this.state.failed) {
      return (
        <section className="tool-card" role="alert" aria-label={`${this.props.label} unavailable`}>
          <h3>{this.props.label} unavailable</h3>
          <p className="tool-muted">
            This panel hit a rendering error and was isolated. Other panels and live data keep
            working; reload the page to retry this panel.
          </p>
          <button
            type="button"
            className="seg-btn"
            onClick={() => this.setState({ failed: false })}
          >
            Retry panel
          </button>
        </section>
      );
    }
    return this.props.children;
  }
}
