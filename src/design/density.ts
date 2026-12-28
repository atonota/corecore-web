/**
 * Density profiles (CW-P26). Two profiles: comfortable and compact.
 * A profile changes only the spacing tokens and the antd component size.
 * The touch area (`--hit-target`) and the text size do not change. The smallest text stays 14 CSS px.
 * The profile is written on `<html data-density>`. The user's choice wins; without it the server's
 * regional suggestion (`locale.density_hint`, CC-P275) applies.
 */
import { space } from './tokens';

export type DensityProfile = 'comfortable' | 'compact';

export const DENSITY_PROFILES: readonly DensityProfile[] = ['comfortable', 'compact'];
export const DEFAULT_DENSITY: DensityProfile = 'comfortable';
export const DENSITY_ATTR = 'data-density';

export function isDensityProfile(value: unknown): value is DensityProfile {
  return value === 'comfortable' || value === 'compact';
}

type SpaceKey = keyof typeof space;
const SPACE_KEYS = Object.keys(space) as SpaceKey[];

/**
 * Spacing scale of a profile. Comfortable is the base scale.
 * Compact moves each step one step down the same scale. The smallest step stays.
 * Example: `sm` 12 px becomes 8 px, `lg` 24 px becomes 16 px.
 */
export function densitySpace(profile: DensityProfile): Record<SpaceKey, number> {
  const steps = SPACE_KEYS.map((key) => space[key]);
  return Object.fromEntries(
    SPACE_KEYS.map((key, index) => [
      key,
      profile === 'compact' ? (steps[index - 1] ?? steps[0] ?? space[key]) : space[key],
    ]),
  ) as Record<SpaceKey, number>;
}

/** CSS variables a profile sets. Only `--space-*` values. */
export function densityVariables(profile: DensityProfile): Record<string, string> {
  const scale = densitySpace(profile);
  return Object.fromEntries(SPACE_KEYS.map((key) => [`--space-${key}`, `${scale[key]}px`]));
}

/** CSS of the compact profile. The comfortable profile uses the root values. */
export function densityCss(): string {
  const body = Object.entries(densityVariables('compact'))
    .map(([name, value]) => `  ${name}: ${value};`)
    .join('\n');
  return `html[${DENSITY_ATTR}="compact"] {\n${body}\n}`;
}

/**
 * antd component size of a profile. Components do not pick the small size themselves.
 * Comfortable leaves the antd default. Compact gives `small`. Small controls keep 14 px text or more.
 */
export const densityComponentSize: Record<DensityProfile, 'small' | undefined> = {
  comfortable: undefined,
  compact: 'small',
};

/** The user's choice wins. Without it the server's suggestion applies. Without both, comfortable. */
export function resolveDensity(
  choice: DensityProfile | null,
  hint: DensityProfile | undefined,
): DensityProfile {
  return choice ?? hint ?? DEFAULT_DENSITY;
}
