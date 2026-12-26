import { describe, expect, it } from 'vitest';

import { enGB } from '@/app/locale/messages/en-GB';
import { tr } from '@/app/locale/messages/tr';

import { formatCollectionMessage } from './messages';

describe('liste dil kataloğu (IC-9, IC-11)', () => {
  it('katalog anahtarları İngilizce ve ASCII yazılır', () => {
    for (const key of Object.keys(enGB).filter((name) => name.startsWith('collection.')))
      expect(key).toMatch(/^collection(?:\.[a-z][A-Za-z0-9]*)+$/);
  });

  it('sayılı metin ortak ICU çoğul biçimiyle yazılır', () => {
    expect(formatCollectionMessage('tr', 'collection.bulk.selectedCount', { count: 3 })).toBe(
      '3 kayıt seçildi',
    );
    expect(formatCollectionMessage('tr', 'collection.bulk.selectedCount', { count: 1 })).toBe(
      '1 kayıt seçildi',
    );
    expect(
      formatCollectionMessage('tr', 'collection.bulk.previewSummary', { count: 2, names: 'A, B' }),
    ).toBe('2 kayıt onaylanır: A, B.');
    expect(formatCollectionMessage('en', 'collection.bulk.selectedCount', { count: 1 })).toBe(
      '1 record selected',
    );
  });

  it('deneme sayfası başlığı katalogdan gelir (AJA-1621)', () => {
    expect(tr).toHaveProperty(['collection.preview.title'], 'Koleksiyon örneği');
  });

  it('kaynak metin İngilizcedir: en dili İngilizce metni gösterir', () => {
    expect(formatCollectionMessage('en', 'collection.bulk.cancel')).toBe('Cancel');
    expect(formatCollectionMessage('tr', 'collection.bulk.cancel')).toBe('Vazgeç');
  });
});
