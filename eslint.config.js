import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const HTML_SINK_MESSAGE = 'HTML yalnız SafeHtml bileşeniyle basılır (GV-2).';
const HTML_SINK_PROPERTY = '/^(innerHTML|outerHTML|srcdoc)$/';
const HTML_SINK_CALL =
  '/^(insertAdjacentHTML|createContextualFragment|parseFromString|setHTMLUnsafe|parseHTMLUnsafe)$/';
const DOCUMENT_NAME = '/^(document|contentDocument)$/';
const DOCUMENT_OBJECT = `:matches([callee.object.name=${DOCUMENT_NAME}], [callee.object.property.name=${DOCUMENT_NAME}])`;
// Attribute names are case-insensitive in an HTML document.
const SRCDOC_FIRST_ARGUMENT =
  ':matches([arguments.0.value=/^srcdoc$/i], [arguments.0.expressions.length=0][arguments.0.quasis.0.value.cooked=/^srcdoc$/i])';

/**
 * Matches a member name in three spellings: `a.ad`, `a["ad"]` and a[`ad`].
 * If `path` is empty, the node itself is the member. For example, `callee` checks the called member.
 */
function memberNamed(path, pattern) {
  const p = path ? `${path}.` : '';
  return (
    `:matches([${p}property.name=${pattern}], [${p}computed=true][${p}property.value=${pattern}], ` +
    `[${p}computed=true][${p}property.expressions.length=0][${p}property.quasis.0.value.cooked=${pattern}])`
  );
}

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'packages/*/dist/**',
      'node_modules/**',
      'coverage/**',
      'playwright-report/**',
      'test-results/**',
      'design/**',
      '.pane/**',
      '.serena/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  ...tseslint.configs.stylistic,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: { ...globals.browser, ...globals.node },
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      '@typescript-eslint/consistent-type-imports': ['error', { prefer: 'type-imports' }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    // GV-2 (AJA-2283, AJA-2914): HTML is written only from the `src/components/safe-html/` folder.
    // The gate's test is in `src/components/safe-html/html-sink-gate.test.ts`.
    // The rule checks syntax. It cannot see indirect writes such as `Object.assign(el, { innerHTML })`.
    // Trusted Types reports such writes in the browser.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/components/safe-html/**', '**/*.test.{ts,tsx}', '**/e2e/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: `BinaryExpression[operator=/^(===?|!==?)$/]:has(> MemberExpression${memberNamed('', '/^code$/')}):has(> Literal[value=/^Key[A-Z]$/])`,
          message: 'Harf kısayollarında event.key kullanın.',
        },
        {
          selector: 'JSXAttribute[name.name=/^(dangerouslySetInnerHTML|srcDoc)$/]',
          message: HTML_SINK_MESSAGE,
        },
        {
          selector: `AssignmentExpression > MemberExpression.left${memberNamed('', HTML_SINK_PROPERTY)}`,
          message: HTML_SINK_MESSAGE,
        },
        {
          selector: `CallExpression${memberNamed('callee', HTML_SINK_CALL)}`,
          message: HTML_SINK_MESSAGE,
        },
        {
          selector: `CallExpression${memberNamed('callee', '/^setAttribute$/')}${SRCDOC_FIRST_ARGUMENT}`,
          message: HTML_SINK_MESSAGE,
        },
        {
          selector: `CallExpression${memberNamed('callee', '/^(write|writeln)$/')}${DOCUMENT_OBJECT}`,
          message: HTML_SINK_MESSAGE,
        },
      ],
    },
  },
  {
    files: ['**/*.test.{ts,tsx}', 'tests/**/*.ts'],
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },
  {
    files: ['**/*.js', '**/*.mjs'],
    languageOptions: { globals: { ...globals.node } },
    rules: { 'no-redeclare': ['error', { builtinGlobals: false }] },
  },
);
