#!/usr/bin/env node
/* global process, console */
// Writes the shared design token file: design/shared/tokens.json (AJA-4518).
//
// The panel and the sign-in theme read the same values from this file. The values come from
// src/design/shared-tokens.ts, which uses the panel's own computed CSS variables.
// The backend repository copies the file byte for byte (design/shared/sync.mjs there).
//
// Usage:
//   npm run tokens:shared              writes the file
//   npm run tokens:shared -- --check   writes nothing; exits with 1 if the file is out of date

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createServer } from 'vite';

import { brandDocument, readBrand, resolveBrandDir } from './brand.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TARGET = resolve(root, 'design/shared/tokens.json');

/** The exact file text: two-space JSON with a final newline. */
export function serialise(tokens) {
  return `${JSON.stringify(tokens, null, 2)}\n`;
}

async function buildText() {
  // Vite loads the TypeScript module with the project's own config (aliases, `define`).
  const server = await createServer({
    root,
    configFile: resolve(root, 'vite.config.ts'),
    logLevel: 'error',
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  try {
    // The colours come from the brand folder (AJA-4625). The brand is set before the design modules run.
    const brandModule = await server.ssrLoadModule('/src/brand/index.ts');
    // The file is always built from the repository brand folder, whatever BRAND_DIR says.
    brandModule.setBrand(brandDocument(readBrand(resolveBrandDir({}, root))));
    const mod = await server.ssrLoadModule('/src/design/shared-tokens.ts');
    const sha = createHash('sha256')
      .update(readFileSync(resolve(root, mod.SHARED_SOURCE_FILE)))
      .digest('hex');
    return serialise(mod.buildSharedTokens(sha));
  } finally {
    await server.close();
  }
}

async function main() {
  const check = process.argv.slice(2).includes('--check');
  const text = await buildText();
  const current = existsSync(TARGET) ? readFileSync(TARGET, 'utf8') : null;
  if (check) {
    if (current !== text) {
      console.error(
        'design/shared/tokens.json güncel değil. Şunu çalıştırın: npm run tokens:shared',
      );
      process.exit(1);
    }
    console.log('design/shared/tokens.json güncel.');
    return;
  }
  mkdirSync(dirname(TARGET), { recursive: true });
  writeFileSync(TARGET, text);
  console.log('design/shared/tokens.json yazıldı.');
}

await main();
