import { describe, expect, it } from 'vitest';

import { CATALOGS, SOURCE_CATALOG, translate } from './index';
import { demoEnGB } from './demo-en-GB';
import { enGB } from './en-GB';
import { messageArguments } from './format-message';

// Outside production the demo page texts join the source catalogue (CW-P2).
const source: Readonly<Record<string, string>> = { ...enGB, ...demoEnGB };

describe('ürün kataloğu', () => {
  it('kaynak katalog en-GB kataloğudur', () => {
    expect(SOURCE_CATALOG).toBe('en-GB');
    expect(CATALOGS[SOURCE_CATALOG]).toEqual(source);
  });

  it('anahtarlar İngilizce ve ASCII yazılır', () => {
    for (const key of Object.keys(source))
      expect(key).toMatch(/^[a-z][A-Za-z0-9]*(\.[a-z][A-Za-z0-9]*)+$/);
  });

  it('her katalogdaki her ileti çözülür ve değişkenleri kaynakla aynıdır', () => {
    for (const [id, catalog] of Object.entries(CATALOGS)) {
      for (const [key, message] of Object.entries(catalog)) {
        expect(key in source, `${id}: ${key} kaynakta yok`).toBe(true);
        const expected = messageArguments(source[key] ?? '').sort();
        expect(messageArguments(message as string).sort(), `${id}: ${key}`).toEqual(expected);
      }
    }
  });

  it('ileti parça değildir: başta ve sonda boşluk yoktur', () => {
    for (const catalog of Object.values(CATALOGS))
      for (const message of Object.values(catalog))
        expect(message).toBe((message as string).trim());
  });
});

describe('taşınan Türkçe metinler aynen kalır', () => {
  it.each([
    ['controls.dropdown.noResults', {}, 'Sonuç yok.'],
    ['controls.dropdown.searchLabel', {}, 'Menüde ara'],
    ['controls.switch.status.on', {}, 'Açık'],
    ['controls.switch.status.off', {}, 'Kapalı'],
    ['genui.json.unknownBlock', {}, 'Bu blok tanınmadı. Ham veri gösteriliyor.'],
    ['genui.kpis.label', {}, 'Göstergeler'],
    ['genui.source.title', {}, 'Kaynak'],
    ['genui.choices.label', {}, 'Öneriler'],
    ['genui.table.rowCount', { count: 3 }, '3 satır'],
    ['genui.table.rowCount', { count: 1 }, '1 satır'],
    ['demo.idempotency.title', {}, 'Destek kaydı'],
    ['demo.idempotency.create.title', {}, 'Destek kaydı açın'],
    ['demo.idempotency.create.action', {}, 'Kayıt aç'],
    ['demo.idempotency.update.title', {}, 'Destek kaydını düzenleyin'],
    ['demo.idempotency.update.action', {}, 'Kaydet'],
    ['demo.idempotency.changeElsewhere.action', {}, 'Başka sekmede değiştir'],
    ['demo.idempotency.requestCount', { count: 2 }, 'Gönderilen istek: 2'],
    [
      'aiStudio.notConnected.body',
      {},
      'Bu panel henüz model geçidine bağlı değil. Bu yüzden asistan yanıt veremez.',
    ],
    ['aiStudio.notConnected.next', {}, 'Bağlantı kurulunca sohbet bu sayfada açılır.'],
    ['aiStudio.notConnected.title', {}, 'AI Studio bağlantısı kurulmadı'],
  ] as const)('%s', (key, values, text) => {
    expect(translate('tr', key, values)).toBe(text);
  });

  it('kontrol metinlerinin İngilizce karşılığı vardır', () => {
    expect(translate('en', 'controls.dropdown.searchLabel')).toBe('Search the menu');
    expect(translate('en', 'controls.switch.status.on')).toBe('On');
    expect(translate('en', 'controls.switch.status.off')).toBe('Off');
  });

  it('iş anahtarı deneme sayfasının İngilizce karşılığı vardır', () => {
    expect(translate('en', 'demo.idempotency.create.action')).toBe('Open ticket');
    expect(translate('en', 'demo.idempotency.requestCount', { count: 2 })).toBe('Requests sent: 2');
  });

  it('AI Studio metinlerinin İngilizce karşılığı vardır', () => {
    expect(translate('en', 'aiStudio.notConnected.title')).toBe('AI Studio is not connected');
  });

  it('İngilizce satır sayısı tekil ve çoğulu ayırır', () => {
    expect(translate('en', 'genui.table.rowCount', { count: 1 })).toBe('1 row');
    expect(translate('en', 'genui.table.rowCount', { count: 3 })).toBe('3 rows');
  });
});
