import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

import {
  findUnlistedDirectionalIcons,
  findUnwiredMirroredIcons,
  isIconScanExempt,
  type DirectionalIconViolation,
} from './icon-direction';

const SCAN_EXT = new Set(['.ts', '.tsx']);
const SKIP_DIRS = new Set(['node_modules', 'dist', 'coverage', '.git']);

function walkSourceFiles(dir: string, root: string, acc: string[]): string[] {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      walkSourceFiles(full, root, acc);
    } else if (SCAN_EXT.has(name.slice(name.lastIndexOf('.')))) {
      const rel = relative(root, full).split(sep).join('/');
      if (!isIconScanExempt(rel)) acc.push(rel);
    }
  }
  return acc;
}

/** Scans all product `.ts`/`.tsx` files under `src/` for unlisted or unwired directional icons. */
export function scanDirectionalIcons(root: string = process.cwd()): {
  unlisted: DirectionalIconViolation[];
  unwired: DirectionalIconViolation[];
} {
  const files = walkSourceFiles(join(root, 'src'), root, []);
  const unlisted: DirectionalIconViolation[] = [];
  const unwired: DirectionalIconViolation[] = [];
  for (const file of files) {
    const text = readFileSync(join(root, file), 'utf8');
    unlisted.push(...findUnlistedDirectionalIcons(text, file));
    unwired.push(...findUnwiredMirroredIcons(text, file));
  }
  return { unlisted, unwired };
}
