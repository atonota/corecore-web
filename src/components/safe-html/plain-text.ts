import { toTrustedHtml } from './sanitize.ts';

/**
 * HTML değerinin düz metni (GV-2, AJA-2914).
 *
 * Liste hücresi gibi yerler zengin metnin yalnız yazısını gösterir. HTML önce izin listesiyle
 * temizlenir. Temizleyici betik ve stil öğesini içeriğiyle birlikte siler. Sonra ayrıştırıcı
 * etiketleri atar ve `&amp;` gibi kodları harfe çevirir. Ayrıştırıcı betik çalıştırmaz.
 * Ayrıştırıcıya Trusted Types nesnesi gider. Bu yüzden tarayıcı bu yazımı raporlamaz.
 */
export function htmlToPlainText(html: string): string {
  // Tür tanımı yalnız metin kabul eder. Tarayıcı TrustedHTML nesnesini de kabul eder.
  const clean = toTrustedHtml(html) as string;
  const body = new DOMParser().parseFromString(clean, 'text/html').body;
  return (body.textContent ?? '').replace(/\s+/g, ' ').trim();
}
