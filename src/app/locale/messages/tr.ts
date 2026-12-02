import type { Catalog } from './format-message';
import type { MessageKey } from './en-GB';

/**
 * Türkçe katalog. Var olan Türkçe metin buraya aynen taşınır.
 * Eksik anahtar için kaynak katalogdaki (en-GB) metin görünür.
 */
export const tr: Catalog<MessageKey> = {
  'aiStudio.notConnected.body':
    'Bu panel henüz model geçidine bağlı değil. Bu yüzden asistan yanıt veremez.',
  'aiStudio.notConnected.next': 'Bağlantı kurulunca sohbet bu sayfada açılır.',
  'aiStudio.notConnected.title': 'AI Studio bağlantısı kurulmadı',
  'controls.dropdown.noResults': 'Sonuç yok.',
  'controls.dropdown.searchLabel': 'Menüde ara',
  'controls.switch.status.off': 'Kapalı',
  'controls.switch.status.on': 'Açık',
  'demo.idempotency.changeElsewhere.action': 'Başka sekmede değiştir',
  'demo.idempotency.create.action': 'Kayıt aç',
  'demo.idempotency.create.title': 'Destek kaydı açın',
  'demo.idempotency.requestCount': 'Gönderilen istek: {count}',
  'demo.idempotency.title': 'Destek kaydı',
  'demo.idempotency.update.action': 'Kaydet',
  'demo.idempotency.update.title': 'Destek kaydını düzenleyin',
  'genui.choices.label': 'Öneriler',
  'genui.json.unknownBlock': 'Bu blok tanınmadı. Ham veri gösteriliyor.',
  'genui.kpis.label': 'Göstergeler',
  'genui.source.title': 'Kaynak',
  'genui.table.rowCount': '{count, plural, other {# satır}}',
};
