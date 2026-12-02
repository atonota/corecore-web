/**
 * Wide-screen chunk (AJA-3667, design document AJA-3605 section 3).
 * This is the only entry of `src/shell/wide/`. The shell loads it only with `import()`,
 * and only when `COMPACT_QUERY` does not match. Phones never download this chunk.
 * `wide.css` is imported only here, so Vite puts the styles in the same chunk.
 */
import './wide.css';

export { FlyoutPlacement } from './FlyoutPlacement';
export type { FlyoutPosition } from './flyoutPosition';
export { GlideLayer } from './Glide';
export { RailToggle } from './RailToggle';
export { FLY_GLIDE_ITEM, MAIN_GLIDE_ITEM } from './useGlide';
