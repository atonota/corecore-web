import type { Catalog } from './format-message';
import type { MessageKey } from './en-GB';

/**
 * Türkçe katalog. Var olan Türkçe metin buraya aynen taşınır.
 * Eksik anahtar için kaynak katalogdaki (en-GB) metin görünür.
 */
export const tr: Catalog<MessageKey> = {
  'aiStudio.commands.automation.label': '/otomasyon: Stok kuralı',
  'aiStudio.commands.orders.label': '/siparis: Geciken siparişler',
  'aiStudio.commands.report.label': '/rapor: Satış özeti',
  'aiStudio.notConnected.body':
    'Bu panel henüz model geçidine bağlı değil. Bu yüzden asistan yanıt veremez.',
  'aiStudio.notConnected.next': 'Bağlantı kurulunca sohbet bu sayfada açılır.',
  'aiStudio.notConnected.title': 'AI Studio bağlantısı kurulmadı',
  'aiStudio.prompts.orders.label': 'Sipariş ve otomasyon',
  'aiStudio.prompts.orders.late': 'Geciken siparişleri bul',
  'aiStudio.prompts.orders.rule': 'Stok uyarısı için otomasyon kur',
  'aiStudio.prompts.report.label': 'Rapor ve özet',
  'aiStudio.prompts.report.month': 'Geçen ayla satışları karşılaştır',
  'aiStudio.prompts.report.week': 'Bu haftanın satış özetini çıkar',
  'controls.dropdown.noResults': 'Sonuç yok.',
  'controls.dropdown.searchLabel': 'Menüde ara',
  'controls.switch.status.off': 'Kapalı',
  'controls.switch.status.on': 'Açık',
  'genui.choices.label': 'Öneriler',
  'genui.json.unknownBlock': 'Bu blok tanınmadı. Ham veri gösteriliyor.',
  'genui.kpis.label': 'Göstergeler',
  'genui.source.title': 'Kaynak',
  'genui.table.rowCount': '{count, plural, other {# satır}}',
};
