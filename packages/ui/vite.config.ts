import { fileURLToPath, URL } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

import { runtimeDesignSource } from '../../vite/runtime-design-source.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));

/** Drops chunks that only removed panel pages reach, so the package ships no panel screens. */
function reachableOnly(): Plugin {
  return {
    name: 'sdk-reachable-only',
    generateBundle(_, bundle) {
      const seen = new Set<string>();
      const visit = (file: string) => {
        const chunk = bundle[file];
        if (seen.has(file) || chunk?.type !== 'chunk') return;
        seen.add(file);
        [...chunk.imports, ...chunk.dynamicImports].forEach(visit);
      };
      Object.values(bundle).forEach((c) => c.type === 'chunk' && c.isEntry && visit(c.fileName));
      for (const [file, item] of Object.entries(bundle)) {
        if (item.type === 'chunk' && !seen.has(file)) Reflect.deleteProperty(bundle, file);
      }
    },
  };
}

/** Library build of the shared panel package (CW-P81). Peer libraries stay outside the bundle. */
export default defineConfig({
  root,
  publicDir: false,
  plugins: [react(), reachableOnly()],
  define: {
    __RUNTIME_DESIGN_SOURCE__: JSON.stringify(runtimeDesignSource),
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('../../src', import.meta.url)),
      '@design-source': fileURLToPath(new URL('../../design/source', import.meta.url)),
    },
  },
  build: {
    outDir: fileURLToPath(new URL('./dist', import.meta.url)),
    emptyOutDir: true,
    lib: {
      entry: fileURLToPath(new URL('../../src/sdk/index.ts', import.meta.url)),
      formats: ['es'],
      fileName: 'index',
      cssFileName: 'style',
    },
    rolldownOptions: {
      // Bare package imports are peers or dependencies; only our own source is bundled.
      // Our sources are free of side effects except stylesheets, so unused panel pages drop out.
      treeshake: { moduleSideEffects: (id) => /\.css$/.test(id) },
      external: (id) => /^(?![./]|@\/|@design-source\/)[^\0]/.test(id) && !id.startsWith(root),
    },
  },
});
