// @vitest-environment node
// Test for the Turkish comment gate (AJA-6529).
//
// The gate rejects Turkish comments that a change adds or edits. Old comments that the change does
// not touch stay as they are. The rules come from the counter in scripts/tr-comments.mjs.
// Finding IDs such as `Ö-1` do not count as Turkish. A `lang-ok: <reason>` note lets one comment pass.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  findNewTurkishComments,
  parseAddedLines,
  shouldCheck,
} from '../../scripts/tr-comments-gate.mjs';

const SCRIPT = join(import.meta.dirname, '..', '..', 'scripts', 'tr-comments-gate.mjs');

const check = (file: string, text: string, added: number[]) =>
  findNewTurkishComments([{ file, text, added: new Set(added) }]);

describe('değişen satırları diff çıktısından okuma', () => {
  it('eklenen ve değişen satır numaralarını dosyaya göre verir', () => {
    const diff = [
      'diff --git a/src/a.ts b/src/a.ts',
      'index 1111111..2222222 100644',
      '--- a/src/a.ts',
      '+++ b/src/a.ts',
      '@@ -3,0 +4,2 @@ export const a = 1;',
      '+// one',
      '+// two',
      '@@ -10 +12 @@',
      '-old',
      '+new',
      'diff --git a/src/b.ts b/src/c.ts',
      'similarity index 90%',
      'rename from src/b.ts',
      'rename to src/c.ts',
      '--- a/src/b.ts',
      '+++ b/src/c.ts',
      '@@ -1,2 +1,0 @@',
      '-gone',
      '-gone',
      'diff --git a/src/d.ts b/src/d.ts',
      'deleted file mode 100644',
      '--- a/src/d.ts',
      '+++ /dev/null',
      '@@ -1 +0,0 @@',
      '-x',
    ].join('\n');
    const added = parseAddedLines(diff);
    expect([...(added.get('src/a.ts') ?? [])]).toEqual([4, 5, 12]);
    expect([...(added.get('src/c.ts') ?? [])]).toEqual([]);
    expect(added.has('src/d.ts')).toBe(false);
  });

  it('boşluklu ve tırnaklı dosya adını gerçek adıyla okur', () => {
    const diff = [
      'diff --git a/src/a b.ts b/src/a b.ts',
      '--- /dev/null',
      '+++ b/src/a b.ts\t',
      '@@ -0,0 +1 @@',
      '+// one',
      'diff --git "a/src/\\303\\247al\\304\\261\\305\\237ma.ts" "b/src/\\303\\247al\\304\\261\\305\\237ma.ts"',
      '--- /dev/null',
      '+++ "b/src/\\303\\247al\\304\\261\\305\\237ma.ts"',
      '@@ -0,0 +1,2 @@',
      '+// one',
      '+// two',
      'diff --git "a/src/q\\"u\\\\o\\tte.ts" "b/src/q\\"u\\\\o\\tte.ts"',
      '--- /dev/null',
      '+++ "b/src/q\\"u\\\\o\\tte.ts"',
      '@@ -0,0 +1 @@',
      '+// one',
    ].join('\n');
    const added = parseAddedLines(diff);
    expect([...added.keys()]).toEqual(['src/a b.ts', 'src/çalışma.ts', 'src/q"u\\o\tte.ts']);
    expect([...(added.get('src/çalışma.ts') ?? [])]).toEqual([1, 2]);
  });

  it('başlığa benzeyen eklenmiş satırı dosya başlığı saymaz', () => {
    const diff = [
      'diff --git a/src/a.ts b/src/a.ts',
      '--- a/src/a.ts',
      '+++ b/src/a.ts',
      '@@ -1 +1,2 @@',
      '-old',
      '+++ b/notes.md',
      '+@@ -1 +50 @@',
      '\\ No newline at end of file',
      '@@ -9,0 +11 @@',
      '+// one',
    ].join('\n');
    const added = parseAddedLines(diff);
    expect([...added.keys()]).toEqual(['src/a.ts']);
    expect([...(added.get('src/a.ts') ?? [])]).toEqual([1, 2, 11]);
  });

  it('yalnız sayacın taradığı dosyalara bakar', () => {
    expect(shouldCheck('src/a.tsx')).toBe(true);
    expect(shouldCheck('.github/workflows/ci.yml')).toBe(true);
    expect(shouldCheck('docs/a.md')).toBe(false);
    expect(shouldCheck('src/a.json')).toBe(false);
    expect(shouldCheck('contracts/openapi/a.openapi.yaml')).toBe(false);
    expect(shouldCheck('src/api/generated/schema.ts')).toBe(false);
    expect(shouldCheck('node_modules/x/a.js')).toBe(false);
  });
});

describe('yeni yorum denetimi', () => {
  it('yeni Türkçe yorumlu satırı reddeder', () => {
    const text = 'const a = 1;\n// Kullanıcı adı boş kalamaz\n';
    expect(check('src/a.ts', text, [2])).toEqual([
      { file: 'src/a.ts', line: 2, text: 'Kullanıcı adı boş kalamaz' },
    ]);
  });

  it('Türkçe harfi olmayan Türkçe yorumu da reddeder', () => {
    expect(check('src/a.ts', '// Test icin sabit deger\n', [1])).toHaveLength(1);
  });

  it('yeni İngilizce yorumlu satırı geçirir', () => {
    const text = 'const a = 1;\n// The user name must not be empty\n';
    expect(check('src/a.ts', text, [2])).toEqual([]);
  });

  it('dokunulmayan eski Türkçe yorumu geçirir', () => {
    const text = '// Eski açıklama\nconst a = 1;\n// New English note\n';
    expect(check('src/a.ts', text, [3])).toEqual([]);
  });

  it('bir satırı değişen çok satırlı yorumun tamamına bakar', () => {
    const text = ['/*', ' * Eski açıklama', ' * New line', ' */', 'const a = 1;'].join('\n');
    expect(check('src/a.ts', text, [3])).toHaveLength(1);
    expect(check('src/a.ts', text, [5])).toEqual([]);
  });

  it('Türkçe metni olan kod satırında yalnız yoruma bakar', () => {
    expect(check('src/a.tsx', 'const a = "Kaydet"; // save label\n', [1])).toEqual([]);
    expect(check('src/a.tsx', 'const a = "Save"; // kayıt düğmesi\n', [1])).toHaveLength(1);
  });

  it('bulgu kimliğini Türkçe saymaz', () => {
    expect(check('src/a.ts', '// Tab closes the list (Ö-1).\n', [1])).toEqual([]);
  });

  it('gerekçeli lang-ok notu olan yorumu geçirir, gerekçesiz notu reddeder', () => {
    expect(check('src/a.ts', '// Örnek: "Kaydet" lang-ok: UI sample text\n', [1])).toEqual([]);
    expect(check('src/a.ts', '// Örnek: "Kaydet" lang-ok:\n', [1])).toHaveLength(1);
  });

  it('CSS, YAML ve kabuk dosyalarındaki yeni Türkçe yorumu reddeder', () => {
    expect(check('src/a.css', '.a {}\n/* Başlık rengi */\n', [2])).toHaveLength(1);
    expect(check('.github/workflows/ci.yml', 'name: CI\n# İş akışı\n', [2])).toHaveLength(1);
    expect(check('scripts/a.sh', '#!/bin/sh\n# Kur\necho a # sayı yaz\n', [3])).toHaveLength(1);
  });
});

describe('komut satırı ve git', () => {
  let root: string;
  const git = (...args: string[]) =>
    spawnSync(
      'git',
      [
        '-c',
        'user.name=karacaismail',
        '-c',
        'user.email=35493655+karacaismail@users.noreply.github.com',
        '-c',
        'commit.gpgsign=false',
        ...args,
      ],
      { cwd: root, encoding: 'utf8' },
    );
  const put = (file: string, text: string) => {
    const path = join(root, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  };
  const commit = (message: string) => {
    expect(git('add', '-A').status).toBe(0);
    const result = git('commit', '-q', '-m', message);
    expect(result.status, result.stderr).toBe(0);
  };
  const run = (args: string[]) =>
    spawnSync(process.execPath, [SCRIPT, ...args], { cwd: root, encoding: 'utf8' });

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'tr-comments-gate-'));
    expect(git('init', '-q', '-b', 'main').status).toBe(0);
    put('src/a.ts', '// Eski Türkçe açıklama\nexport const a = 1;\n');
    commit('base');
  });

  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('yeni Türkçe yorum varsa hata kodu 1 ile çıkar ve dosyayı satırıyla yazar', () => {
    put('src/a.ts', '// Eski Türkçe açıklama\nexport const a = 1;\n// Yeni açıklama\n');
    commit('change');
    const result = run(['--base', 'main~1']);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('src/a.ts:3');
  });

  it('yalnız İngilizce yorum eklenince 0 ile çıkar, eski yorum kapıyı düşürmez', () => {
    put('src/a.ts', '// Eski Türkçe açıklama\nexport const a = 1;\n// New note\n');
    put('src/b.ts', '// Another English note\nexport const b = 2;\n');
    commit('change');
    const result = run(['--base', 'main~1']);
    expect(result.status, result.stderr).toBe(0);
  });

  it.each(['src/qa/a b.ts', 'src/qa/çalışma.ts', 'src/qa/q"uo\tte.ts'])(
    'dosya adı %j olsa da yeni Türkçe yorumu reddeder',
    (file) => {
      put(file, '// Kullanıcı girişini doğrular.\nexport const b = 2;\n');
      commit('change');
      const result = run(['--base', 'main~1']);
      expect(result.status, result.stdout).toBe(1);
      expect(result.stderr).toContain(`${file}:1`);
    },
  );

  it('yeniden adlandırılan dosyadaki eski yorumu yeni saymaz', () => {
    expect(git('mv', 'src/a.ts', 'src/renamed.ts').status).toBe(0);
    commit('rename');
    expect(run(['--base', 'main~1']).status).toBe(0);
  });

  it('taban verilmezse ya da bulunmazsa hata kodu 2 ile çıkar', () => {
    expect(run([]).status).toBe(2);
    expect(run(['--base', '0000000000000000000000000000000000000000']).status).toBe(2);
    expect(run(['--base', 'no-such-ref']).status).toBe(2);
  });
});
