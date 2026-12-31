/**
 * Directional icon mirroring registry (CW-P12).
 *
 * `MIRRORED_ICONS` lists every icon that expresses inline reading, navigation or communication
 * flow and mirrors horizontally (`scale: -1 1` via `--icon-rtl-scale`) under `[dir="rtl"]`.
 *
 * `NON_MIRRORED_ICONS` lists icons that must never mirror under `[dir="rtl"]`:
 * clocks and clockwise time flow, media player controls, checkmarks, question marks,
 * the brand logo, and non-directional or vertically symmetric icons.
 */

export const ICON_DIRECTION_REGISTRY_FILE = 'src/design/icon-direction.ts';

export const RTL_ICON_ATTR = 'data-rtl-icon';
export const RTL_ICON_MIRROR_VALUE = 'mirror';
export const RTL_ICON_SELECTOR = `[dir="rtl"] [${RTL_ICON_ATTR}="${RTL_ICON_MIRROR_VALUE}"]`;

export const MIRRORED_ICONS = [
  'ArrowCounterClockwise',
  'ArrowLeft',
  'ArrowRight',
  'ArrowSquareOut',
  'CaretLeft',
  'CaretRight',
  'ChartBarHorizontal',
  'ChatCircle',
  'ChatCircleText',
  'ListBullets',
  'RailToggle',
  'SidebarSimple',
  'SignIn',
  'SignOut',
  'SortAscending',
  'TrendDown',
  'TrendUp',
] as const;

export const NON_MIRRORED_ICONS = [
  // Clocks, time flow and clockwise rotation
  'ArrowClockwise',
  'Clock',
  'Hourglass',
  'Timer',
  // Media player controls
  'FastForward',
  'Pause',
  'Play',
  'PlayCircle',
  'Rewind',
  'SkipBack',
  'SkipForward',
  'Stop',
  // Checkmarks
  'CalendarCheck',
  'Check',
  'CheckCircle',
  'CheckSquare',
  'ListChecks',
  'SealCheck',
  'ShieldCheck',
  // Question mark
  'Question',
  // Brand logo
  'BrandLogo',
  // Vertical or symmetric icons whose names match directional families
  'CaretDown',
  'CaretUp',
  'CaretUpDown',
  'Export',
  'List',
  'UploadSimple',
] as const;

export type MirroredIconName = (typeof MIRRORED_ICONS)[number];
export type NonMirroredIconName = (typeof NON_MIRRORED_ICONS)[number];
export type ListedIconName = MirroredIconName | NonMirroredIconName;

const MIRRORED_SET: ReadonlySet<string> = new Set(MIRRORED_ICONS);
const NON_MIRRORED_SET: ReadonlySet<string> = new Set(NON_MIRRORED_ICONS);

/** Returns true when an icon must mirror horizontally in `[dir="rtl"]`. */
export function shouldMirrorIcon(name: string): boolean {
  return MIRRORED_SET.has(name);
}

/** Returns true when an icon has an explicit mirroring decision in this registry. */
export function isListedDirectionIcon(name: string): name is ListedIconName {
  return MIRRORED_SET.has(name) || NON_MIRRORED_SET.has(name);
}

/** Attributes to spread onto an icon element so `[dir="rtl"]` mirrors it when listed in `MIRRORED_ICONS`. */
export function rtlIconProps(name: ListedIconName): { 'data-rtl-icon'?: 'mirror' } {
  return MIRRORED_SET.has(name) ? { [RTL_ICON_ATTR]: RTL_ICON_MIRROR_VALUE } : {};
}

/**
 * Pattern matching Phosphor icon names that carry directional, temporal, player, check or question semantics
 * and therefore require an explicit entry in `MIRRORED_ICONS` or `NON_MIRRORED_ICONS`.
 */
const DIRECTIONAL_ICON_PATTERN =
  /(?:Left|Right|Arrow|Caret|Chat|Forward|Back|Rewind|Skip|Play|Pause|Stop|SignIn|SignOut|Reply|Share|Indent|Outdent|Sidebar|ListBullets|ListNumbers|ListDashes|ListChecks|SortAscending|SortDescending|TrendUp|TrendDown|ChartBarHorizontal|PaperPlane|HandPointing|Quotes|Question|Check|Clock|Timer|Hourglass)/;

export function isDirectionalIconName(name: string): boolean {
  return DIRECTIONAL_ICON_PATTERN.test(name);
}

export interface DirectionalIconViolation {
  file: string;
  icon: string;
  line: number;
  reason: string;
}

const PHOSPHOR_IMPORT_RE =
  /import\s+(?!type\b)\{([^}]+)\}\s+from\s+['"]@phosphor-icons\/react['"]/g;

function stripCodeComments(text: string): string {
  const blank = (match: string) => match.replace(/[^\n]/g, ' ');
  return text
    .replace(/\/\*[\s\S]*?\*\//g, blank)
    .replace(/(^|[^:\\'"`])\/\/[^\n]*/g, (match, lead: string) => lead + blank(match.slice(1)));
}

function lineNumberAt(text: string, index: number): number {
  return text.slice(0, index).split('\n').length;
}

export function isIconScanExempt(file: string): boolean {
  const normalized = file.replace(/\\/g, '/');
  return (
    normalized.startsWith('tests/') ||
    normalized.startsWith('scripts/') ||
    normalized.startsWith('src/testing/') ||
    normalized.startsWith('src/api/generated/') ||
    /\/(__fixtures__|__tests__)\//.test(normalized) ||
    /\.(test|spec)\.[cm]?[jt]sx?$/.test(normalized) ||
    /\/e2e\//.test(normalized)
  );
}

interface ImportedPhosphorIcon {
  importedName: string;
  localName: string;
  line: number;
}

function parsePhosphorImports(source: string): ImportedPhosphorIcon[] {
  const clean = stripCodeComments(source);
  const out: ImportedPhosphorIcon[] = [];
  for (const match of clean.matchAll(PHOSPHOR_IMPORT_RE)) {
    const specifiers = match[1] ?? '';
    const line = lineNumberAt(clean, match.index ?? 0);
    for (const raw of specifiers.split(',')) {
      const trimmed = raw.trim();
      if (!trimmed || trimmed.startsWith('type ')) continue;
      const parts = trimmed.split(/\s+as\s+/);
      const importedName = (parts[0] ?? '').trim();
      const localName = (parts[1] ?? importedName).trim();
      if (!importedName || importedName === 'Icon' || importedName === 'IconContext') continue;
      out.push({ importedName, localName, line });
    }
  }
  return out;
}

/**
 * Finds directional Phosphor icons imported in a source file that are missing from both
 * `MIRRORED_ICONS` and `NON_MIRRORED_ICONS` (CW-P12-B).
 */
export function findUnlistedDirectionalIcons(
  source: string,
  file: string,
): DirectionalIconViolation[] {
  if (isIconScanExempt(file) || !source.includes('@phosphor-icons/react')) return [];
  const violations: DirectionalIconViolation[] = [];
  for (const item of parsePhosphorImports(source)) {
    if (isDirectionalIconName(item.importedName) && !isListedDirectionIcon(item.importedName)) {
      violations.push({
        file,
        icon: item.importedName,
        line: item.line,
        reason: `Unlisted directional icon "${item.importedName}". Add it to MIRRORED_ICONS or NON_MIRRORED_ICONS in ${ICON_DIRECTION_REGISTRY_FILE}.`,
      });
    }
  }
  return violations;
}

/**
 * Finds icons from `MIRRORED_ICONS` imported in a source file without RTL mirroring wiring
 * (`rtlIconProps('<Name>')`, `withRtlMirror(..., '<Name>')`, `DirectionalIcon` with `name="<Name>"`,
 * or `data-rtl-icon="mirror"`).
 */
export function findUnwiredMirroredIcons(
  source: string,
  file: string,
): DirectionalIconViolation[] {
  if (isIconScanExempt(file) || !source.includes('@phosphor-icons/react')) return [];
  const clean = stripCodeComments(source);
  const violations: DirectionalIconViolation[] = [];
  for (const item of parsePhosphorImports(source)) {
    if (!shouldMirrorIcon(item.importedName)) continue;
    const escaped = item.importedName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const wiredPattern = new RegExp(
      `rtlIconProps\\(\\s*['"]${escaped}['"]\\s*\\)|withRtlMirror\\([^,]+,\\s*['"]${escaped}['"]\\s*\\)|name\\s*=\\s*['"]${escaped}['"]|${RTL_ICON_ATTR}\\s*=\\s*['"]${RTL_ICON_MIRROR_VALUE}['"]`,
    );
    if (!wiredPattern.test(clean)) {
      violations.push({
        file,
        icon: item.importedName,
        line: item.line,
        reason: `Mirrored icon "${item.importedName}" is imported without RTL mirroring wiring (rtlIconProps('${item.importedName}') or withRtlMirror).`,
      });
    }
  }
  return violations;
}
