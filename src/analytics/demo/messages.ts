/**
 * Texts for the e2e-only measurement demo page (`/_demo/olcum`, CW-P44).
 * Kept in a `.ts` catalogue module so `.tsx` contains zero embedded screen text.
 */
export const demoText = {
  title: 'Reklam ölçümü denemesi',
  lead: 'Bu ekran yalnız sınama kipinde açılır. Örnek satın alma olayını ölçüm yoluna gönderir.',
  privacyNote:
    'Belge adı satıcılara gönderilmez. Her satın alma olayı rastgele bir dönüşüm kimliği alır.',
  sampleBadge: 'Örnek veri',
  docLabel: 'Örnek belge adı',
  docValue: 'FTR-2026-0044',
  planLabel: 'Örnek plan kodu',
  planValue: 'plus-10',
  amountLabel: 'Örnek tutar',
  amountValue: '100 EUR',
  trigger: 'Satın alma olayını tetikle',
  idle: 'Henüz satın alma olayı gönderilmedi.',
  sent: (count: number) => `Satın alma olayı ölçüm yoluna gönderildi. Gönderim sayısı: ${count}.`,
} as const;
