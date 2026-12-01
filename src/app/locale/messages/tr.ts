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
  'genui.choices.label': 'Öneriler',
  'genui.json.unknownBlock': 'Bu blok tanınmadı. Ham veri gösteriliyor.',
  'genui.kpis.label': 'Göstergeler',
  'genui.source.title': 'Kaynak',
  'genui.table.rowCount': '{count, plural, other {# satır}}',
  'localeDemo.amount': 'Tutar',
  'localeDemo.closes': 'Kapanış',
  'localeDemo.distance': 'Yol uzaklığı',
  'localeDemo.draft': 'Taslak',
  'localeDemo.due': 'Son gün',
  'localeDemo.intl': 'Biçim dili',
  'localeDemo.intro': 'Dil değişince yalnız sözcükler değişir. Tutar ve taslağınız aynı kalır.',
  'localeDemo.language': 'Dil',
  'localeDemo.title': 'Teklif özeti',
  'tourDemo.form.label': 'İzin formu',
  'tourDemo.form.reason': 'Gerekçe',
  'tourDemo.form.save': 'Kaydet',
  'tourDemo.step.intro.body': 'Bu kısa tur izin isteğini nasıl yazacağınızı gösterir.',
  'tourDemo.step.intro.title': 'Hoş geldiniz',
  'tourDemo.step.reason.body': 'İzin gerekçesini bu alana yazın. Tur açıkken de yazabilirsiniz.',
  'tourDemo.step.reason.title': 'Gerekçe',
  'tourDemo.step.save.body': 'Bitince kaydet düğmesine basın.',
  'tourDemo.step.save.title': 'Kaydet',
  'tourDemo.title': 'Tur denemesi',
};
