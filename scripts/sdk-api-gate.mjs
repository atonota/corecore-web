// Semver gate for the shared panel package (CW-P81).
// The released contract is packages/ui/api.json. A removed export needs a higher major version.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Names exported by the package entry. The entry holds `export { ... } from` lists only. */
export function readExports(source) {
  const names = [];
  for (const [, list] of source.matchAll(/export\s+(?:type\s+)?\{([^}]*)\}/g)) {
    for (const item of list.split(',')) {
      const name = item
        .trim()
        .replace(/^type\s+/, '')
        .split(/\s+as\s+/)
        .pop();
      if (name && !/^type\s/.test(item.trim())) names.push(name);
    }
  }
  return names.sort();
}

const major = (version) => Number(String(version).split('.')[0]);

/** Errors for the current version and exports against the released contract. */
export function apiErrors(released, version, exports) {
  if (major(version) > major(released.version)) return [];
  return released.exports
    .filter((name) => !exports.includes(name))
    .map(
      (name) =>
        `Export "${name}" was removed; raise the major version above ${major(released.version)}.`,
    );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  const released = JSON.parse(read('packages/ui/api.json'));
  const { version } = JSON.parse(read('packages/ui/package.json'));
  const exports = readExports(read('src/sdk/index.ts'));
  const errors = apiErrors(released, version, exports);
  const added = exports.filter((name) => !released.exports.includes(name));
  if (added.length) errors.push(`Record new exports in packages/ui/api.json: ${added.join(', ')}.`);
  for (const error of errors) console.error(error);
  process.exitCode = errors.length ? 1 : 0;
}
