// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const DIR = import.meta.dirname;

function read(name: string) {
  return readFileSync(join(DIR, name), 'utf8');
}

/** Comments are not visible text. Example: `// The select button opens selection mode.` */
function code(name: string) {
  return read(name)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

/**
 * Visible texts added with AJA-1195. These texts come from the language catalogue (IC-10).
 * The text must not be written in the component inside quotes or as JSX text.
 */
const MOVED: Record<string, readonly string[]> = {
  'BulkActions.tsx': [
    'Kayıtlar değişmedi. Onay işlemi henüz bağlı değil.',
    'Toplu işlem',
    'kayıt seçildi',
    'Seçilenleri onayla',
    'Seçimi kaldır',
    'Toplu işlem önizlemesi',
    'Önizleme.',
    'kayıt onaylanır',
    'Risk düzeyi: R2 Orta. Çok kaydı değiştirir.',
    'Önizlemeyi okudum.',
    'Onayla',
    'Vazgeç',
    'Seçilenleri sil',
    'kayıt silinir',
    'Risk düzeyi: R3 Yüksek. Kayıtlar kalıcı olarak silinir.',
    'Kayıtlar siliniyor.',
  ],
  'CardView.tsx': [' kayıtları', ' seç'],
  'TableView.tsx': ['Bu sayfadaki tüm kayıtları seç', ' seç'],
  'CollectionView.tsx': [
    'Kayıtlı görünüm',
    'Görünüm',
    'Liste araçları',
    'Süzgeç',
    'Sırala',
    'Seç',
    'Tablo',
    'İstenen görünüm şu anda kapalı. Tablo gösteriliyor.',
    'süzgeç etkin',
    'Etkin süzgeç yok.',
    'Etkin süzgeçler',
    'Kaldır',
    'Süzgeçleri temizle',
    'Kayıt ara',
    'Ara',
    'Sıralama alanı',
    'Sıralama yönü',
    'Artan',
    'Azalan',
    'Tümü',
    'Arama: ',
    'Aramayı kaldır',
    ' süzgecini kaldır',
    'Koleksiyon içeriği',
  ],
  // AJA-1567 added a single h1 to the preview page. The heading is not visible but screen readers read it (AJA-1621).
  'preview/main.tsx': ['Koleksiyon örneği'],
};

/** Text written inline in the component: inside quotes or between two JSX tags. */
function embedded(source: string, text: string) {
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`['"\`]${escaped}|${escaped}['"\`]|>\\s*${escaped}\\s*<`).test(source);
}

describe('liste metinleri dil kataloğundan gelir (IC-10)', () => {
  it('bileşenler AJA-1195 metinlerini gömülü yazmaz', () => {
    const offenders = Object.entries(MOVED).flatMap(([file, texts]) =>
      texts.filter((text) => embedded(code(file), text)).map((text) => `${file}: ${text}`),
    );
    expect(offenders).toEqual([]);
  });
});

/** Finding an element by class name. Example: `locator('.collection-select')`, `querySelector('.x')`. */
const CLASS_LOCATOR = /(?:locator|querySelector(?:All)?(?:<[^>]+>)?)\(\s*['"`][^'"`]*\.[a-z][\w-]*/;

/** e2e files added with AJA-1195. Every line of these files is new. */
const NEW_SPEC_FILES = ['list-parts.spec.ts', 'phone.spec.ts', 'phone-helpers.ts', 'bulk.spec.ts'];

/**
 * `collection.spec.ts` is an old file. AJA-1195 added two opening lines to this file.
 * Old lines are not touched (KR-2). So only the two added lines are checked.
 */
const NEW_COLLECTION_LINES = [/filter\(\{ has: popupOwner \}\)/, /filter\(\{ has: viewType \}\)/];

describe('yeni e2e testleri öğeyi rol ve etiketle bulur (TE-4)', () => {
  it('yeni satırlarda sınıf adıyla öğe bulunmaz', () => {
    const lines = [
      ...NEW_SPEC_FILES.flatMap((file) =>
        read('e2e/' + file)
          .split('\n')
          .map((line) => `${file}: ${line.trim()}`),
      ),
      ...read('e2e/collection.spec.ts')
        .split('\n')
        .filter((line) => NEW_COLLECTION_LINES.some((pattern) => pattern.test(line)))
        .map((line) => `collection.spec.ts: ${line.trim()}`),
    ];
    // The axe scan scope is given as a CSS selector. This line does not find an element, it names the area to scan.
    const offenders = lines.filter((line) => CLASS_LOCATOR.test(line) && !/AxeBuilder/.test(line));
    expect(offenders).toEqual([]);
  });
});
