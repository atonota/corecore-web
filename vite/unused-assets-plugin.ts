import { fileURLToPath } from 'node:url';

import type { Plugin } from 'vite';

/** Icon weights the panel draws. `unused-assets-plugin.node.test.ts` fails if a component uses another weight. */
const ICON_WEIGHTS = ['fill', 'regular'] as const;

/** Icons the panel also draws filled. The other icons keep only the regular drawing. */
export const FILLED_ICONS: readonly string[] = [
  'CheckCircle',
  'Star',
  'ThumbsDown',
  'ThumbsUp',
  'XCircle',
];

const ICON_DEFINITION = /\/@phosphor-icons\/react\/dist\/defs\/(\w+)\.es\.js$/;
const FONT_STYLESHEET = /\/@fontsource(?:-variable)?\/[^?]+\.css$/;

/** The drawings one icon needs. */
export const usedWeights = (icon: string): readonly string[] =>
  FILLED_ICONS.includes(icon) ? ICON_WEIGHTS : ['regular'];

/** The library ships six drawings of each icon in one map. Keeps only the ones the panel draws. */
export function keepUsedWeights(code: string, icon: string): string {
  const used = usedWeights(icon);
  const kept = code.replace(
    /^ {2}\[\n {4}"(\w+)",\n[\s\S]*?\n {2}\],?\n/gm,
    (entry, weight: string) => (used.includes(weight) ? entry : ''),
  );
  const left = [...kept.matchAll(/^ {4}"(\w+)",$/gm)].map((match) => match[1]).sort();
  if (left.join() !== [...used].sort().join()) {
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

const replacement = (name: string) =>
  fileURLToPath(new URL(`./replacements/${name}.ts`, import.meta.url));

/** antd parts that no screen shows: the file that imports the part, the import, and the stand-in. */
export const UNUSED_PARTS = [
  ['app/App.js', '../modal/useModal', 'no-app-overlay'],
  ['app/App.js', '../notification/useNotification', 'no-app-overlay'],
  ['table/InternalTable.js', './RcTable/VirtualTable', 'no-virtual-table'],
  ['table/InternalTable.js', '../pagination', 'no-table-pagination'],
  ['table/InternalTable.js', './hooks/useSelection', 'no-table-selection'],
  ['table/Table.js', './hooks/useSelection', 'no-table-selection'],
  ['table/hooks/useFilter/index.js', './FilterDropdown', 'no-table-filter-menu'],
  ['upload/Upload.js', './UploadList', 'no-upload-list'],
  ['color-picker/ColorPickerPanel.js', './components/PanelPresets', 'no-color-presets'],
  ['typography/Base/index.js', '../Editable', 'no-typography-edit'],
  ['typography/Base/index.js', './CopyBtn', 'no-typography-copy'],
  ['typography/Base/index.js', '../hooks/useCopyClick', 'no-typography-copy-click'],
] as const;

/** The small file that stands in for a library file the panel never runs, or null. */
export function replacementFor(source: string, importer: string | undefined): string | null {
  if (source === 'resize-observer-polyfill') return replacement('native-resize-observer');
  // rc-table constructs its virtual renderer on import, even when no table uses it.
  if (source === './VirtualTable' && importer?.endsWith('/rc-table/es/index.js')) {
    return replacement('no-virtual-table');
  }
  const part = UNUSED_PARTS.find(
    ([file, name]) => source === name && importer?.endsWith(`/antd/es/${file}`),
  );
  return part ? replacement(part[2]) : null;
}

/** Keeps library files that no screen uses out of the production bundle. */
export function unusedAssetsPlugin(): Plugin {
  return {
    name: 'unused-assets',
    apply: 'build',
    enforce: 'pre',
    resolveId(source, importer) {
      // The login screen needs form context, not the field engine. Resolve the same provider
      // directly so the rest of rc-field-form stays with pages that actually render forms.
      if (source === 'rc-field-form' && importer?.endsWith('/antd/es/form/context.js')) {
        return this.resolve('rc-field-form/es/FormContext', importer);
      }
      // The shared dialog renders Modal directly. Its static helpers would bring back useModal.
      if (source === './modal' && importer?.endsWith('/antd/es/index.js')) {
        return this.resolve('./modal/Modal', importer);
      }
      return replacementFor(source, importer);
    },
    transform(code, id) {
      const icon = ICON_DEFINITION.exec(id)?.[1];
      if (icon) return { code: keepUsedWeights(code, icon), map: null };
      if (FONT_STYLESHEET.test(id)) return { code: dropLegacyFonts(code), map: null };
      return null;
    },
  };
}
