// @vitest-environment node
// Eski ürün adı kapısının testi (AJA-4460).
//
// Uygulamanın yeni adı "corecore" oldu. Kimlik ürününün yeni adı "idp pass" oldu.
// Üç dosya eski adı ürün adı olarak yazmamalı: AGENTS.md, README.md ve package.json açıklaması.
// Kod ve yol adları aynen kalır. Örneğin `atonota-web` paket adı kalır.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkFiles, findOldNames } from '../../scripts/brand-name-gate.mjs';

const ROOT = join(import.meta.dirname, '..', '..');
// Kalıplar parçalı yazıldı. Böylece bu dosya kapının kendi aramasına benzemez.
const OLD = ['Ato', 'nota'].join('');
const OLD_LOGIN = `${OLD.slice(0, 6)}A Login`;
const OLD_DOMAIN = `${OLD.toLowerCase()}.net`;

describe('brand name gate', () => {
  it('finds the old product name', () => {
    expect(findOldNames(`Bu depo ${OLD} platformunun arayüzüdür.`)).toHaveLength(1);
  });

  it('finds the old login product name', () => {
    expect(findOldNames(`Sunucu (${OLD_LOGIN}).`).length).toBeGreaterThan(0);
  });

  it('finds the old domain in any form', () => {
    expect(findOldNames(`Sunucu \`api.login.${OLD_DOMAIN}\`.`).length).toBeGreaterThan(0);
  });

  it('keeps code and path names', () => {
    const lower = OLD.toLowerCase();
    expect(findOldNames(`# ${lower}-web: ajan talimatları`)).toEqual([]);
    expect(findOldNames(`Yol \`identity/keycloak/themes/${lower}/\` kalır.`)).toEqual([]);
  });

  it('rejects the old name under any other themes/ path', () => {
    expect(findOldNames(`https://example.org/themes/${OLD_LOGIN}`)).toHaveLength(1);
    expect(findOldNames(`src/themes/${OLD.toLowerCase()}/`)).toHaveLength(1);
    expect(findOldNames(`identity/keycloak/themes/${OLD} Login`)).toHaveLength(1);
  });

  it('rejects capitalized spellings of the kept path and package names', () => {
    expect(findOldNames(`identity/keycloak/themes/${OLD}/`)).toHaveLength(1);
    expect(findOldNames(`${OLD}-web`)).toHaveLength(1);
  });

  it('checks only the description field of package.json', () => {
    const pkg = JSON.stringify({ name: `${OLD.toLowerCase()}-web`, description: `${OLD} arayüzü` });
    const hits = checkFiles({ 'package.json': pkg });
    expect(hits).toHaveLength(1);
    expect(hits[0]).toContain('package.json');
  });

  it('the three files use the new names', () => {
    const read = (file: string) => readFileSync(join(ROOT, file), 'utf8');
    const files = Object.fromEntries(
      ['AGENTS.md', 'README.md', 'package.json'].map((file) => [file, read(file)]),
    );
    expect(checkFiles(files)).toEqual([]);
    for (const file of ['AGENTS.md', 'README.md', 'package.json']) {
      expect(files[file]).toContain('corecore');
    }
    for (const name of ['idp pass', 'login.idpass.dev', 'api.idpass.dev']) {
      expect(files['AGENTS.md']).toContain(name);
    }
    expect(JSON.parse(files['package.json'] ?? '{}').name).toBe(`${OLD.toLowerCase()}-web`);
  });
});
