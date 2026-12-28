import type { Plugin } from 'vite';

/** Icon weights the panel draws. `unused-assets-plugin.node.test.ts` fails if a component uses another weight. */
export const ICON_WEIGHTS = ['fill', 'regular'] as const;

const ICON_DEFINITION = /\/@phosphor-icons\/react\/dist\/defs\/\w+\.es\.js$/;
const FONT_STYLESHEET = /\/@fontsource(?:-variable)?\/[^?]+\.css$/;

/** The library ships six drawings of each icon in one map. Keeps only the ones the panel draws. */
export function keepUsedWeights(code: string): string {
  const kept = code.replace(
    /^ {2}\[\n {4}"(\w+)",\n[\s\S]*?\n {2}\],?\n/gm,
    (entry, weight: string) => ((ICON_WEIGHTS as readonly string[]).includes(weight) ? entry : ''),
  );
  const left = [...kept.matchAll(/^ {4}"(\w+)",$/gm)].map((match) => match[1]).sort();
  if (left.join() !== [...ICON_WEIGHTS].sort().join()) {
    throw new Error(
      `The icon library changed its file format. Weights found: ${left.join() || 'none'}.`,
    );
  }
  return kept;
}

/** Drops the `.woff` copy of a font. Every supported browser reads the `.woff2` file that comes first. */
export function dropLegacyFonts(code: string): string {
  return code.replace(
    /(format\('woff2(?:-variations)?'\)),\s*url\([^)]+\.woff\) format\('woff'\)/g,
    '$1',
  );
}

/** Keeps library files that no screen uses out of the production bundle. */
export function unusedAssetsPlugin(): Plugin {
  return {
    name: 'unused-assets',
    apply: 'build',
    enforce: 'pre',
    transform(code, id) {
      if (ICON_DEFINITION.test(id)) return { code: keepUsedWeights(code), map: null };
      if (FONT_STYLESHEET.test(id)) return { code: dropLegacyFonts(code), map: null };
      return null;
    },
  };
}
