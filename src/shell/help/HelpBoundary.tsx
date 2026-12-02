import { Component, type ReactNode } from 'react';

interface HelpBoundaryProps {
  /** Panel yüklenemezse çizilen yer tutucu. */
  fallback: ReactNode;
  /** Kabuk bu çağrıyla paneli kapatır ve kullanıcıya hata iletisini gösterir. */
  onError: () => void;
  children: ReactNode;
}

/**
 * Yardım panelinin hata sınırı (AJA-2668).
 * Panel ilk açılışta ayrı bir parça olarak iner. Parça inmezse `React.lazy` hata fırlatır.
 * Sınır bu hatayı tutar. Böylece kabuk ve kullanıcının yazdığı form yerinde kalır.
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
