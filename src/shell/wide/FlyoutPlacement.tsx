import type { RefObject } from 'react';
import { useLayoutEffect, useRef } from 'react';

import { shellTokens } from '../tokens';
import type { FlyoutPosition } from './flyoutPosition';
import { flyoutPosition } from './flyoutPosition';

export interface FlyoutPlacementProps {
  anchorRef: RefObject<HTMLElement | null>;
  /** The rail width changes the sidebar's right edge. */
  rail: boolean;
  pos: FlyoutPosition | null;
  onPlace: (pos: FlyoutPosition) => void;
}

/**
 * Right-hand flyout panel on wide screens (F1–F3).
 * Rendered inside the open panel. It measures the item and places the panel next to the sidebar.
 * It also draws the arrow that points at the item. The arrow's parent element is the panel:
 * the parent's own ref is not attached yet when this child's layout effect runs.
 */
export function FlyoutPlacement({ anchorRef, rail, pos, onPlace }: FlyoutPlacementProps) {
  const caretRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const update = () => {
      const btn = anchorRef.current;
      const panel = caretRef.current?.parentElement;
      const sb = btn?.closest('.shell-sb');
      if (!btn || !panel || !sb) return;
      const a = btn.getBoundingClientRect();
      onPlace(
        flyoutPosition({
          anchor: { top: a.top, height: a.height },
          sidebarRight: sb.getBoundingClientRect().right,
          flyoutHeight: panel.offsetHeight,
          viewportHeight: window.innerHeight,
          gap: shellTokens.flyout.gap,
          clampPadding: shellTokens.flyout.clampPadding,
        }),
      );
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [anchorRef, rail, onPlace]);

  return (
    <span
      ref={caretRef}
      className="shell-fly-caret"
      aria-hidden="true"
      style={pos ? { top: pos.caret } : undefined}
    />
  );
}
