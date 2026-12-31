// @vitest-environment node
// The product catalogue list (`index.ts`) reads `import.meta.env`; its types come from Vite.
/// <reference types="vite/client" />
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  findUsedKeys,
  findUnusedKeys,
  scanSourceFiles,
} from '../../../../scripts/catalog-gate.mjs';
import { run as syncContracts } from '../../../../contracts/sync.mjs';

import { demoEnGB } from './demo-en-GB';
import { enGB } from './en-GB';
import { longestTextLength } from './format-message';
import { CATALOGS, SOURCE_CATALOG } from './index';
import { MESSAGE_LIMITS, lengthViolations } from './limits';
import { doNotTranslateViolations, readGlossaryTerms } from './terms';

/**
 * CW-P23: catalogue gates that run in CI with `npm test`.
 * A: a catalogue key that no code uses fails the test and is named.
 * B: a do-not-translate name written differently in a catalogue fails the test.
 * C: a translation longer than the key's character limit fails the test.
 */
const ROOT = join(import.meta.dirname, '..', '..', '..', '..');
const GLOSSARY = join(ROOT, 'contracts', 'glossary.json');
const sourceKeys = Object.keys(enGB);
const dirs: string[] = [];

function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('CW-P23-A kullanılmayan katalog anahtarı', () => {
  it('ürün kodundaki her anahtar TypeScript ayrıştırıcısıyla bulunur', () => {
    const used = findUsedKeys(
      [
        {
          path: 'src/x/View.tsx',
          text: [
            "const a = m('genui.kpis.label');",
            '// m("genui.source.title") yorumdur, kullanım değildir.',
            'const b = `controls.switch.status.${on ? "on" : "off"}`;',
            'const c = <Text>{m(`genui.choices.label`)}</Text>;',
          ].join('\n'),
        },
      ],
      sourceKeys,
    );
    expect([...used].sort()).toEqual([
      'controls.switch.status.off',
      'controls.switch.status.on',
      'genui.choices.label',
      'genui.kpis.label',
    ]);
  });

  it('kodda kullanılmayan anahtar adıyla raporlanır', () => {
    const files = [{ path: 'src/x/View.tsx', text: "m('genui.kpis.label');" }];
    expect(findUnusedKeys(files, ['genui.kpis.label', 'genui.removed.title'])).toEqual([
      'genui.removed.title',
    ]);
  });

  it('katalog, test ve e2e dosyaları kullanım sayılmaz', () => {
    const root = tempDir('cw-p23-scan-');
    const write = (path: string, text: string) => {
      mkdirSync(join(root, path, '..'), { recursive: true });
      writeFileSync(join(root, path), text);
    };
    write('src/app/locale/messages/en-GB.ts', "export const enGB = { 'a.b': 'x', 'a.c': 'y' };");
    write('src/app/locale/messages/limits.ts', "export const L = { 'a.c': 3 };");
    write('src/x/View.test.tsx', "m('a.c');");
    write('src/x/e2e/view.spec.ts', "m('a.c');");
    write('src/x/View.tsx', "m('a.b');");
    expect(findUnusedKeys(scanSourceFiles(root), ['a.b', 'a.c'])).toEqual(['a.c']);
  });

  it('gerçek katalogda kullanılmayan anahtar yoktur', () => {
    const unused = findUnusedKeys(scanSourceFiles(ROOT), sourceKeys);
    expect(unused, `Kodda kullanılmayan anahtar: ${unused.join(', ')}`).toEqual([]);
  });
});

describe('CW-P23-B çevrilmeyecek adlar', () => {
  const glossary = {
    terms: [
      { term: 'corecore', do_not_translate: true },
      { term: 'AI Studio', do_not_translate: true },
      { term: 'Destek', do_not_translate: false },
    ],
  };

  it('terim sözlüğünden yalnız çevrilmeyecek adlar alınır', () => {
    expect(readGlossaryTerms(glossary)).toEqual(['corecore', 'AI Studio']);
  });

  it('bozuk sözlük sessizce boş liste olmaz', () => {
    expect(() => readGlossaryTerms({ terms: 'corecore' })).toThrow();
    expect(() => readGlossaryTerms({ terms: [{ term: '' }] })).toThrow();
  });

  it('ru kataloğunda Kiril harfle yazılan marka adı satırıyla bulunur', () => {
    const source = { 'shell.brand.welcome': 'Welcome to corecore' };
    const catalogs = {
      'en-GB': source,
      ru: { 'shell.brand.welcome': 'Добро пожаловать в коркор' },
      tr: { 'shell.brand.welcome': 'corecore uygulamasına hoş geldiniz' },
    };
    expect(doNotTranslateViolations(catalogs, source, readGlossaryTerms(glossary))).toEqual([
      {
        catalog: 'ru',
        key: 'shell.brand.welcome',
        term: 'corecore',
        message: 'Добро пожаловать в коркор',
      },
    ]);
  });

  it('gerçek kataloglarda çevrilmeyecek ad kaynakla aynı yazılır', () => {
    // The list comes from the backend glossary (CC-P297) through `npm run contracts:sync`.
    // Until the backend publishes it, the AI Studio name in the code stands for the list.
    const terms = existsSync(GLOSSARY)
      ? readGlossaryTerms(JSON.parse(readFileSync(GLOSSARY, 'utf8')))
      : ['AI Studio'];
    const hits = doNotTranslateViolations(CATALOGS, CATALOGS[SOURCE_CATALOG] ?? {}, terms);
    expect(hits).toEqual([]);
  });

  it('contracts:sync sunucunun terim sözlüğünü de eşitler', () => {
    const source = tempDir('cw-p23-backend-');
    const target = tempDir('cw-p23-web-');
    mkdirSync(join(source, 'contracts'));
    mkdirSync(join(source, 'docs'));
    writeFileSync(join(source, 'contracts', 'shell.openapi.yaml'), 'openapi: 3.1.0\n');
    writeFileSync(join(source, 'contracts', 'glossary.json'), JSON.stringify(glossary));
    writeFileSync(join(source, 'docs', 'contracts.md'), '# Contracts\n');
    writeFileSync(join(source, 'SOURCE_COMMIT'), 'abcdef1234567\n');

    syncContracts(['--source', source, '--target', target]);
    const copied = JSON.parse(readFileSync(join(target, 'glossary.json'), 'utf8'));
    expect(readGlossaryTerms(copied)).toEqual(['corecore', 'AI Studio']);
    expect(syncContracts(['--source', source, '--target', target, '--check']).ok).toBe(true);

    writeFileSync(join(target, 'glossary.json'), '{"terms":[]}');
    expect(syncContracts(['--source', source, '--target', target, '--check']).problems).toContain(
      'farklı: glossary.json',
    );
  });
});

describe('CW-P23-C karakter sınırı', () => {
  it('uzunluk en uzun çoğul biçimdeki metindir, değişken sayılmaz', () => {
    expect(longestTextLength('Requests sent: {count}')).toBe('Requests sent: '.length);
    expect(longestTextLength('{count, plural, one {# row} other {# rows}}')).toBe(' rows'.length);
    expect(longestTextLength('Добро')).toBe(5);
  });

  it('sınırı aşan çeviri anahtar, dil ve uzunlukla raporlanır', () => {
    const catalogs = {
      'en-GB': { 'controls.switch.status.on': 'On' },
      tr: { 'controls.switch.status.on': 'Açık durumda' },
    };
    expect(lengthViolations(catalogs, { 'controls.switch.status.on': 6 })).toEqual([
      { catalog: 'tr', key: 'controls.switch.status.on', length: 12, limit: 6 },
    ]);
  });

  it('sınır yalnız kaynakta bulunan anahtar için yazılır', () => {
    const source = { ...enGB, ...demoEnGB };
    for (const key of Object.keys(MESSAGE_LIMITS)) expect(key in source, key).toBe(true);
  });

  it('gerçek kataloglarda hiçbir çeviri sınırı aşmaz', () => {
    expect(lengthViolations(CATALOGS, MESSAGE_LIMITS)).toEqual([]);
  });
});
