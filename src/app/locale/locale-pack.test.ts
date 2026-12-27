import dayjs from 'dayjs';
import { describe, expect, it, vi } from 'vitest';

/** The packs of the draft languages load only after the language is chosen (CW-P50). */
describe('taslak dilin bileşen metinleri dil seçilince yüklenir', () => {
  it.each([
    ['de-DE', 'de'],
    ['fr-FR', 'fr'],
    ['it-IT', 'it'],
    ['es-ES', 'es'],
  ] as const)('%s', async (tag, name) => {
    vi.resetModules();
    const { loadLocalePack, localeBundle } = await import('./locale-map');
    expect(localeBundle(tag).antd.locale).toBe('en-gb');
    expect(localeBundle(tag).intl).toBe(tag);

    await loadLocalePack(tag);
    expect(localeBundle(tag).antd.locale).toBe(name);
    expect(localeBundle(tag).x.locale).toBe(name);
    expect(dayjs().locale(localeBundle(tag).dayjs).locale()).toBe(name);
  });

  it('katalog hazır olunca bileşen metinleri de hazırdır', async () => {
    vi.resetModules();
    const { localeBundle } = await import('./locale-map');
    const { isCatalogReady, loadBundledCatalog } = await import('./messages');
    await loadBundledCatalog('fr-FR');
    expect(isCatalogReady('fr-FR')).toBe(true);
    expect(localeBundle('fr-FR').antd.locale).toBe('fr');
  });

  it('bileşen dosyası inmezse çeviri metni yine açılır', async () => {
    vi.resetModules();
    vi.doMock('antd/es/locale/it_IT', () => {
      throw new Error('ağ hatası');
    });
    const { localeBundle } = await import('./locale-map');
    const { isCatalogReady, loadBundledCatalog } = await import('./messages');
    await loadBundledCatalog('it-IT');
    vi.doUnmock('antd/es/locale/it_IT');
    expect(isCatalogReady('it-IT')).toBe(true);
    expect(localeBundle('it-IT').antd.locale).toBe('en-gb');
  });

  it('kendi paketi olmayan dilde bir şey yüklenmez', async () => {
    const { loadLocalePack, localeBundle } = await import('./locale-map');
    await loadLocalePack('tr-TR');
    expect(localeBundle('tr').antd.locale).toBe('tr');
  });
});
