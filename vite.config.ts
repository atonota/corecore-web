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
                      test: /\/src\/(app\/locale|design)\//,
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
                    // Lazy vendor packages mirror the exact package boundaries of `antd-initial*`
                    // above (so every `$initial` module is already claimed, initial load stays
                    // untouched, base packages never import `antd`, and every chunk stays well
                    // under `singleJsGzipBytes`).
                    {
                      name: 'u1',
                      test: /node_modules\/(?:@babel\/runtime|@ant-design\/(cssinjs|cssinjs-utils|colors|fast-color|icons|icons-svg|react-slick)|(?!.*(?:upload|select|picker|table|field-form|form|virtual-list|tree|cascader))(?:@rc-component|rc-[\w-]+|antd\/es\/(?:dropdown|menu|switch)))\//,
                      includeDependenciesRecursively: false,
                    },
                    {
                      name: 'u2',
                      test: /node_modules\/(?!.*upload)(?:@rc-component\/|rc-)(?:select|picker|table|field-form|form|virtual-list|tree|cascader)/,
                      includeDependenciesRecursively: false,
                    },
                    {
                      name: 'u3',
                      test: /node_modules\/(?:(?:@rc-component\/|rc-)upload|antd\/es\/(?:upload|table|select|date-picker|time-picker|calendar|color-picker|cascader|tree|tree-select))\//,
                      includeDependenciesRecursively: false,
                    },
                    {
                      name: 'u4',
                      test: /node_modules\/antd\//,
                      includeDependenciesRecursively: false,
                    },
                    // The first load reads `analytics/`, the consent panel and the billing live setting,
                    // so these files stay out of the lazy chunks.
                    {
                      name: 'v1',
                      test: /src\/(?:app\/RecordRoute\.tsx$|views\/(?:collection|record)\/)/,
                      includeDependenciesRecursively: false,
                    },
                    {
                      name: 'm1',
                      test: /src\/(?:api\/(?:login|provider|reseller|tour|request-order)(?:-client)?\.ts$|modules\/(?:(?:access|contracts|context|data|shared)\.tsx?$|administration\/users-client\.ts$|(?:account|administration|ai-operations|ai-providers|app-modules|data-transfer|reseller|site-plan)\/|billing\/(?!live-config)|settings\/(?!Consent|consent)))/,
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
