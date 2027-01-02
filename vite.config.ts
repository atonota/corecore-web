import { globSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';

import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

import { resolveBase } from './vite/base-path.ts';
import { devBackendPlugin, devBackendProxy, readDevBackend } from './vite/dev-backend.ts';
import { e2eEnvPlugin } from './vite/e2e-env.ts';
import { mockWorkerPlugin } from './vite/mock-worker-plugin.ts';
import { fakeVendorPlugin } from './vite/sahte-satici.ts';
import { runtimeDesignSource } from './vite/runtime-design-source.ts';
import { SECURITY_HEADERS } from './vite/security-headers.ts';
import { unusedAssetsPlugin } from './vite/unused-assets-plugin.ts';

/**
 * e2e build (`vite build --mode e2e`): each feature's standalone harness pages are bundled too.
 * Rule: `src/<feature>/preview/index.html` or `src/<feature>/harness/index.html`. The preview server
 * serves these pages at the same path, e.g. /src/views/collection/preview/. They stay out of the production build.
 */
function e2eInputs(): Record<string, string> {
  const extra = globSync('src/**/{preview,harness}/index.html', {
    exclude: (p) => p.includes('node_modules'),
  });
  return Object.fromEntries([
    ['main', 'index.html'],
    ...extra.map((p) => [p.replace(/\/index\.html$/, '').replace(/\//g, '-'), p]),
  ]);
}

/**
 * A language file of antd, its picker and pagination packages or Day.js. Example: `antd/es/locale/de_DE.js`.
 * The shared lazy groups leave these files out (CW-P6). So each file stays in the chunk of the tag that
 * imports it, and only the chosen tag's files download. `en_US` and `common` stay in: antd itself imports them.
 */
const LOCALE_FILE =
  /node_modules\/(?:antd\/es\/(?:[\w-]+\/)?locale|rc-picker\/es\/locale|rc-pagination\/es\/locale|dayjs\/locale)\/(?!en_US\.|common\.)[\w-]+\.js$/;

/** A group test that leaves the language files out. */
const withoutLocales = (pattern: RegExp) => (id: string) =>
  pattern.test(id) && !LOCALE_FILE.test(id);

/** Shell tests that use `vi.mock('@ant-design/x')`. See the `projects` comment below. */
const ANTD_X_MOCK_TESTS = [
  'src/shell/layout/AppShell.test.tsx',
  'src/shell/layout/layoutSwitch.test.tsx',
  'src/shell/shellRoutes.test.tsx',
  'src/shell/sidebar/Sidebar.test.tsx',
  'src/shell/sidebar/SidebarWidePending.test.tsx',
  'src/shell/sidebar/SidebarWideFailed.test.tsx',
];

export default defineConfig(({ mode }) => {
  // Local backend: if `VITE_DEV_BACKEND` is set, Frappe paths are proxied to it (vite/dev-backend.ts).
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const backend = readDevBackend(env);
  // Accept existing deployment settings at build time. Only the neutral keys reach the panel.
  const legacyIdpUrl = env['VITE_KEYCLOAK_URL'];
  const legacyIdpRealm = env['VITE_KEYCLOAK_REALM'];
  return {
    // Panel base path: `/panel/` in production, `/` in development and e2e mode (vite/base-path.ts).
    base: resolveBase({ mode, env: process.env }),
    // mockWorkerPlugin: serves the mock server's worker file only when needed (vite/mock-worker-plugin.ts).
    // e2eEnvPlugin: mock server and Keycloak values for e2e mode (vite/e2e-env.ts). The repository has no
    // `.env` file. Values come from the `loadEnv` result; `.env.e2e.local` is read as well.
    plugins: [
      react(),
      unusedAssetsPlugin(),
      mockWorkerPlugin(),
      e2eEnvPlugin(),
      // Fake measurement vendor endpoints, active in e2e mode only (CW-P43, CW-P44).
      fakeVendorPlugin(),
      devBackendPlugin(backend, env['VITE_CSRF_META_NAME'] || undefined),
    ],
    define: {
      ...(mode !== 'e2e' && env['VITE_IDP_URL'] === undefined && legacyIdpUrl !== undefined
        ? { 'import.meta.env.VITE_IDP_URL': JSON.stringify(legacyIdpUrl) }
        : {}),
      ...(mode !== 'e2e' && env['VITE_IDP_REALM'] === undefined && legacyIdpRealm !== undefined
        ? { 'import.meta.env.VITE_IDP_REALM': JSON.stringify(legacyIdpRealm) }
        : {}),
      __RUNTIME_DESIGN_SOURCE__: JSON.stringify(runtimeDesignSource),
    },
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
        '@design-source': fileURLToPath(new URL('./design/source', import.meta.url)),
      },
    },
    build: {
      // Build manifest (.vite/manifest.json): list of chunks and dependencies. Capability-based delivery
      // tests (adaptive, modules) use it to verify that a page downloads only its own chunks.
      manifest: true,
      rolldownOptions: {
        ...(mode === 'e2e' ? { input: e2eInputs() } : {}),
        output: {
          // A language file's chunk name starts with `locale-` (CW-P6). Day.js `tr` and the `tr` text catalogue differ.
          chunkFileNames: ({ facadeModuleId }) =>
            `assets/${facadeModuleId && LOCALE_FILE.test(facadeModuleId) ? 'locale-' : ''}[name]-[hash].js`,
          // Code splitting: libraries are separate chunks; on a version change only that chunk is re-downloaded.
          // Pages and the shell land in their own chunks via lazy `import()` (App.tsx and shell routes).
          codeSplitting: {
            groups: [
              { name: 'react', test: /node_modules\/(react|react-dom|scheduler)\// },
              { name: 'router', test: /node_modules\/(react-router|react-router-dom)\// },
              // The routes that use antd components decide where they go. The Ant Design X group does not pull them in.
              {
                name: 'antd-x',
                test: /node_modules\/@ant-design\/x\//,
                includeDependenciesRecursively: false,
              },
              { name: 'icons', test: /node_modules\/@phosphor-icons\// },
              // antd modules that the entry screen already downloads stay in their own group ('$initial').
              // Reason: when a lazy chunk (for example the help panel) takes some of these modules,
              // the bundler splits the entry chunks. Split chunks are compressed separately, so the initial load grows.
              // antd modules used only by lazy pages do not join this group.
              // The group is off in e2e mode. In that mode the demo pages are entry points too ('$initial'
              // counts them as well), so table code would enter the entry chunk. The production bundle is checked by
              // src/app/build-output.node.test.ts.
              ...(mode === 'e2e'
                ? []
                : [
                    // The group is two chunks, split at the package boundary. Why: one chunk is over the
                    // single-chunk limit (scripts/size-budget.json, singleJsGzipBytes). `antd` imports the
                    // base packages; the base packages never import `antd`. So the chunks form no cycle.
                    // Do not split with `maxSize`: it cut between modules that import each other, the
                    // chunks imported each other in a cycle and the page stayed blank (AJA-3891).
                    // Our own locale and design code on the first page is one file. As several small files
                    // it was 1 KB larger: each file is compressed alone and has its own HTTP headers.
                    {
                      name: 'app-initial',
                      // The menu rule is in it too: the lazy coverage page shares the rule (CW-P157).
                      test: /\/src\/(?:(?:app\/locale|design)\/|app\/sidebar-menu\.)/,
                      tags: ['$initial' as const],
                      includeDependenciesRecursively: false,
                    },
                    {
                      name: 'antd-initial-base',
                      test: /node_modules\/(@rc-component|rc-[\w-]+|@ant-design\/(cssinjs|cssinjs-utils|colors|fast-color|icons|react-slick))\//,
                      tags: ['$initial' as const],
                    },
                    {
                      name: 'antd-initial',
                      test: /node_modules\/antd\//,
                      tags: ['$initial' as const],
                    },
                    // Library code of the lazy pages. A few larger files compress better than many small ones,
                    // so the total stays under `totalJsGzipBytes`. Every group follows the import direction:
                    // small base packages, then form and table bases, then antd. The antd groups also take what
                    // they import. A group that breaks this order makes chunks import each other in a cycle and
                    // the page stays blank. src/app/build-output.node.test.ts checks it.
                    {
                      name: 'lazy-base',
                      test: withoutLocales(
                        /node_modules\/(?:@babel\/runtime|@ant-design\/(?:cssinjs|cssinjs-utils|colors|fast-color|icons|icons-svg|react-slick)|(?:@rc-component\/|rc-)(?!(?:select|picker|table|field-form|form|virtual-list|tree|cascader|tree-select)\/)[\w-]+)\//,
                      ),
                      includeDependenciesRecursively: false,
                    },
                    {
                      name: 'lazy-form-base',
                      test: withoutLocales(
                        /node_modules\/(?:@rc-component\/|rc-)(?:select|picker|table|field-form|form|virtual-list|tree|cascader|tree-select)\//,
                      ),
                      includeDependenciesRecursively: false,
                    },
                    {
                      name: 'lazy-antd',
                      test: /node_modules\/antd\/es\/(?:_util|style|theme|button|space|input|input-number|checkbox|radio|form|grid|switch|tag|tabs|modal|drawer|alert|card|list|steps|segmented|descriptions|empty|spin|skeleton|badge|popconfirm|popover|collapse|divider|result|typography|dropdown|menu|flex)\//,
                    },
                    {
                      name: 'lazy-antd-data',
                      test: withoutLocales(
                        /node_modules\/antd\/es\/(?:upload|table|select|date-picker|time-picker|calendar|color-picker|cascader|tree|tree-select|pagination|transfer|auto-complete|progress|image)\//,
                      ),
                    },
                    // Small files that most module pages share. Other `api/` files belong to the first load.
                    // They stay out, or the sign-in page would download this chunk.
                    // The e-mail check (CW-P18) serves the module forms and the record screens, which
                    // already load this file.
                    {
                      name: 'module-shared',
                      test: /src\/(?:api\/(?:provider|reseller|tour|request-order|idempotency|module-sdk)|modules\/(?:shared|data|context|contracts|access)|app\/locale\/email)/,
                      includeDependenciesRecursively: false,
                    },
                    // List and record screens open one after another, so they share one file.
                    // Their route files and the number input and phone code go with them, because
                    // only these screens use them. Small route files cost more as separate files.
                    // The record page stylesheet joins too; a split stylesheet made a chunk cycle.
                    {
                      name: 'record-views',
                      test: /src\/(?:views\/(?:record|collection)\/|modules\/(?:approvals\/|record-block)|api\/approvals\.ts|app\/(?:RecordRoute|NewRecord|record-slug)\.tsx?|shell\/pages\/(?:RecordPage\.tsx|CollectionRoute\.tsx|recordLayout\.ts|record-split\.css)|app\/locale\/(?:useNumberInput|unread-number|phone))/,
                      includeDependenciesRecursively: false,
                    },
                    // The first load reads the billing live setting and the consent panel. They stay out.
                    // The plan screen's idempotent action (CW-P35) joins it, or it would land in the page's
                    // entry chunk and the two chunks would import each other.
                    {
                      name: 'account-pages',
                      test: /src\/(?:modules\/(?:billing|settings|site-plan)\/(?!live-config|.*onsent)|modules\/idempotent-action)/,
                      includeDependenciesRecursively: false,
                    },
                    // The two AI module pages share their model code.
                    {
                      name: 'ai-module-pages',
                      test: /src\/modules\/(?:ai-providers|ai-operations)\//,
                      includeDependenciesRecursively: false,
                    },
                    // The user and identity pages share their form code.
                    {
                      name: 'people-pages',
                      test: /src\/modules\/(?:administration|identity)\//,
                      includeDependenciesRecursively: false,
                    },
                    // The shell and translation report share controls, help markers and data hooks.
                    {
                      name: 'shared-controls',
                      test: /src\/(?:components\/controls\/|shell\/(?:access\.|help\/(?:HelpMarker|context)\.|view-data\/))/,
                      includeDependenciesRecursively: false,
                    },
                    // The conductor chat (CW-P53) and the AI page share the confirm card. One file is
                    // 0.6 KB smaller than the three split chunks the bundler made without this group.
                    {
                      name: 'conductor',
                      test: /src\/(?:shell\/assist\/(?:ConductorChat|conductor)|genui\/(?:blocks\/(?:ConfirmView|ChangeTable|useDecision|ServerText)|useGenuiStrings|strings\.ts|reply-language))/,
                      includeDependenciesRecursively: false,
                    },
                  ]),
            ],
          },
        },
      },
    },
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      headers: { ...SECURITY_HEADERS },
      ...(backend ? { proxy: devBackendProxy(backend) } : {}),
    },
    preview: {
      host: '127.0.0.1',
      port: 4173,
      strictPort: true,
      headers: { ...SECURITY_HEADERS },
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['tests/setup/vitest.setup.ts'],
      css: false,
      restoreMocks: true,
      // Single unit test gate: every src/**/*.test.{ts,tsx} file runs.
      // There are two projects. Why: even the CJS build of @ant-design/x requires antd/es files;
      // Node 24 rejects this at the "antd/es/version" directory import. The fix is to pre-bundle
      // the package (optimizer). Three shell tests, however, mock @ant-design/x with vi.mock;
      // mocking and pre-bundling do not work together. Only those three files run in the "shell" project.
      // Other shell tests (e.g. route loaders open the AI Studio page) are in the "app" project.
      // Remove the "shell" project once the shell mock is gone.
      projects: [
        {
          extends: true,
          test: {
            name: 'shell',
            include: ANTD_X_MOCK_TESTS,
            exclude: ['node_modules', 'dist', '**/e2e/**'],
          },
        },
        {
          extends: true,
          test: {
            name: 'app',
            include: ['src/**/*.test.{ts,tsx}', 'vite/**/*.test.ts'],
            exclude: ['node_modules', 'dist', '**/e2e/**', ...ANTD_X_MOCK_TESTS],
            deps: {
              optimizer: {
                client: { enabled: true, include: ['antd', '@ant-design/x'] },
              },
            },
          },
        },
      ],
    },
  };
});
