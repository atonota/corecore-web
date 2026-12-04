import { Component, type ReactNode } from 'react';

interface HelpBoundaryProps {
  /** Placeholder drawn when the panel cannot load. */
  fallback: ReactNode;
  /** The shell closes the panel with this call and shows the user the error message. */
  onError: () => void;
  children: ReactNode;
}

/**
 * Error boundary of the help panel (AJA-2668).
 * The panel downloads as a separate chunk on first open. If the chunk fails, `React.lazy` throws.
 * The boundary catches this error. So the shell and the form the user typed stay in place.
 */
export class HelpBoundary extends Component<HelpBoundaryProps, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch() {
    this.props.onError();
  }

  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
