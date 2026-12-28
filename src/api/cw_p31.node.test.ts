import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { BROWSER_CONTRACTS } from '../../contracts/generate-types.mjs';
import { run } from '../../contracts/sync.mjs';

const root = resolve(__dirname, '../..');
const contracts = join(root, 'contracts');
// The removed backend app name is built here, so this file does not match its own search.
const REMOVED_APP = ['hrms', 'tr'].join('_');
const OLD_COMMIT = 'cca755895c7141902556fe36d188beaf5089700b';

interface Manifest {
  repository: string;
  commit: string;
  files: { path: string; sha256: string }[];
}

function manifest(): Manifest {
  return JSON.parse(readFileSync(join(contracts, 'SOURCE.json'), 'utf8')) as Manifest;
}

function contract(name: string) {
  return readFileSync(join(contracts, 'openapi', name), 'utf8');
}

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

describe('CW-P31 contract copy follows the current backend', () => {
  it('points at a newer commit of atonota/corecore than the old copy', () => {
    const stored = manifest();
    expect(stored.repository).toBe('atonota/corecore');
    expect(stored.commit).not.toBe(OLD_COMMIT);
  });

  it('drops the removed HR contract from the copy, the type list and the generated types', () => {
    const paths = manifest().files.map((file) => file.path);
    expect(paths).not.toContain(`openapi/${REMOVED_APP}.openapi.yaml`);
    expect(existsSync(join(contracts, 'openapi', `${REMOVED_APP}.openapi.yaml`))).toBe(false);
    expect(BROWSER_CONTRACTS).not.toContain(REMOVED_APP);
    expect(existsSync(join(root, 'src', 'api', 'generated', `${REMOVED_APP}.ts`))).toBe(false);
  });

  it('carries the subscription, invoice download, support access and notification contracts', () => {
    const paths = manifest().files.map((file) => file.path);
    for (const name of [
      'platform_core-subscription',
      'platform_core-invoices',
      'platform_core-support',
      'platform_core-notifications',
    ]) {
      expect(paths).toContain(`openapi/${name}.openapi.yaml`);
    }
  });

  it('carries the Press plan endpoints and more than the manifest endpoint for modules', () => {
    const press = contract('press_tr.openapi.yaml');
    expect(press).toContain('press_tr.pricing.get_panel_plans');
    expect(press).toContain('press_tr.api.billing.start_plan_checkout');
    const modules = contract('platform_core-app-modules.openapi.yaml');
    expect(modules.match(/operationId:/g)?.length ?? 0).toBeGreaterThan(1);
  });

  it('leaves no reference to the removed HR app under src/', () => {
    const hits = filesUnder(join(root, 'src')).filter((path) =>
      readFileSync(path, 'utf8').includes(REMOVED_APP),
    );
    expect(hits).toEqual([]);
  });

  // CW-P31-A needs a local backend copy. It runs only when ATONOTA_BACKEND_DIR names one.
  const backend = process.env.ATONOTA_BACKEND_DIR;
  it.skipIf(!backend)('matches the local backend copy with --check', () => {
    const result = run(['--source', backend ?? '', '--check']);
    expect(result.problems).toEqual([]);
    expect(result.ok).toBe(true);
  });
});
