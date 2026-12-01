/**
 * Kaynak katalog: İngiliz İngilizcesi (Karar 44, AJA-1407).
 * Anahtar İngilizce ve ASCII yazılır. Biçim: `<alan>.<parça>.<ad>`.
 * Eylem ve durum ayrı anahtardır. Örnek: `x.action.open` düğme, `x.status.open` durum.
 * Yeni metin önce buraya, sonra öteki kataloglara eklenir.
 */
export const enGB = {
  'controls.dropdown.noResults': 'No results.',
  'controls.dropdown.searchLabel': 'Search the menu',
  'controls.switch.status.off': 'Off',
  'controls.switch.status.on': 'On',
  'demo.idempotency.changeElsewhere.action': 'Change in another tab',
  'demo.idempotency.create.action': 'Open ticket',
  'demo.idempotency.create.title': 'Open a support ticket',
  'demo.idempotency.requestCount': 'Requests sent: {count}',
  'demo.idempotency.title': 'Support ticket',
  'demo.idempotency.update.action': 'Save',
  'demo.idempotency.update.title': 'Edit the support ticket',
  'genui.choices.label': 'Suggestions',
  'genui.json.unknownBlock': 'This block was not recognised. Showing the raw data.',
  'genui.kpis.label': 'Indicators',
  'genui.source.title': 'Source',
  'genui.table.rowCount': '{count, plural, one {# row} other {# rows}}',
} as const;

export type MessageKey = keyof typeof enGB;
