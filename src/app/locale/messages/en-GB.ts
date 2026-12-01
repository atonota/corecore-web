/**
 * Kaynak katalog: İngiliz İngilizcesi (Karar 44, AJA-1407).
 * Anahtar İngilizce ve ASCII yazılır. Biçim: `<alan>.<parça>.<ad>`.
 * Eylem ve durum ayrı anahtardır. Örnek: `x.action.open` düğme, `x.status.open` durum.
 * Yeni metin önce buraya, sonra öteki kataloglara eklenir.
 */
export const enGB = {
  'aiStudio.notConnected.body':
    'This panel is not connected to the model gateway yet. So the assistant cannot answer.',
  'aiStudio.notConnected.next': 'When the connection is set up, the chat opens on this page.',
  'aiStudio.notConnected.title': 'AI Studio is not connected',
  'controls.dropdown.noResults': 'No results.',
  'controls.dropdown.searchLabel': 'Search the menu',
  'controls.switch.status.off': 'Off',
  'controls.switch.status.on': 'On',
  'genui.choices.label': 'Suggestions',
  'genui.json.unknownBlock': 'This block was not recognised. Showing the raw data.',
  'genui.kpis.label': 'Indicators',
  'genui.source.title': 'Source',
  'genui.table.rowCount': '{count, plural, one {# row} other {# rows}}',
} as const;

export type MessageKey = keyof typeof enGB;
