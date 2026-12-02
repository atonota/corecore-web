import type { CSSProperties } from 'react';
import { useRef } from 'react';

import { MAIN_GLIDE_ITEM, useGlide } from './useGlide';

/**
 * Gliding hover background layer. The parent element is the host.
 * Example: `<nav className="shell-glide-host"><GlideLayer />...</nav>`.
 */
export function GlideLayer({ itemSelector = MAIN_GLIDE_ITEM }: { itemSelector?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const state = useGlide(ref, itemSelector);
  return (
    <span
      ref={ref}
      className="shell-glide"
      aria-hidden="true"
      data-on={state.on ? 'true' : 'false'}
      data-jump={state.jump ? 'true' : 'false'}
      style={
        {
          '--shell-glide-y': `${state.top}px`,
          '--shell-glide-h': `${state.height}px`,
        } as CSSProperties
      }
    />
  );
}
