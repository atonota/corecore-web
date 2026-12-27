import type { IncomingMessage, ServerResponse } from 'node:http';

import type { Plugin } from 'vite';

import {
  BRAND_DOCUMENT,
  BRAND_FILES,
  brandDocument,
  readBrand,
  resolveBrandDir,
} from '../scripts/brand.mjs';

/** Brand files are served under `<base>brand/`. The client reads the same path (src/brand). */
export const BRAND_PATH = 'brand/';

interface BrandMiddlewareOptions {
  base: string;
  /** Brand folder. Read on every request, so a changed folder needs no restart. */
  dir: () => string;
}

type Next = () => void;

/**
 * Serves `brand.json` and the logo files from the brand folder (AJA-4625).
 * `brand.env`, `tokens.json` and every other path under `brand/` answer 404.
 * SVG files are sent with a policy that blocks scripts and external loads.
 */
export function brandMiddleware({ base, dir }: BrandMiddlewareOptions) {
  const prefix = `${base.endsWith('/') ? base : `${base}/`}${BRAND_PATH}`;
  const images = new Set<string>(Object.values(BRAND_FILES));
  return (req: IncomingMessage, res: ServerResponse, next: Next): void => {
    const path = (req.url ?? '').split('?')[0] ?? '';
    if (!path.startsWith(prefix)) {
      next();
      return;
    }
    const name = path.slice(prefix.length);
    const notFound = () => {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Not found');
    };
    if (name !== BRAND_DOCUMENT && !images.has(name)) {
      notFound();
      return;
    }
    const brand = readBrand(dir());
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (name === BRAND_DOCUMENT) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(brandDocument(brand)));
      return;
    }
    const key = (Object.keys(BRAND_FILES) as (keyof typeof BRAND_FILES)[]).find(
      (k) => BRAND_FILES[k] === name,
    );
    const svg = key ? brand.files[key] : undefined;
    if (svg === undefined) {
      notFound();
      return;
    }
    res.setHeader('Content-Type', 'image/svg+xml');
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
    res.end(svg);
  };
}

/**
 * Vite plugin: the dev and preview servers serve the brand folder (`BRAND_DIR`, default `brand/`).
 * The build output never contains the brand folder. A deployment serves the files written by
 * `node scripts/brand.mjs write <dir>` at the same path.
 */
export function brandPlugin(root: string, env: Record<string, string | undefined>): Plugin {
  const dir = () => resolveBrandDir(env, root);
  return {
    name: 'brand-folder',
    configResolved(config) {
      // Only the servers read the brand. A build stays brand-free and needs no brand folder.
      // A broken folder fails early here with a clear message.
      if (config.command === 'serve') readBrand(dir());
    },
    configureServer(server) {
      server.middlewares.use(brandMiddleware({ base: server.config.base, dir }));
    },
    configurePreviewServer(server) {
      server.middlewares.use(brandMiddleware({ base: server.config.base, dir }));
    },
  };
}
