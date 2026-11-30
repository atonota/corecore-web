/**
 * Kaynak katalog: İngiliz İngilizcesi (Karar 44, AJA-1407).
 * Anahtar İngilizce ve ASCII yazılır. Biçim: `<alan>.<parça>.<ad>`.
 * Eylem ve durum ayrı anahtardır. Örnek: `x.action.open` düğme, `x.status.open` durum.
 * Yeni metin önce buraya, sonra öteki kataloglara eklenir.
 */
export const enGB = {
  'aiStudio.commands.automation.label': '/automation: Stock rule',
  'aiStudio.commands.orders.label': '/orders: Late orders',
  'aiStudio.commands.report.label': '/report: Sales summary',
  'aiStudio.notConnected.body':
    'This panel is not connected to the model gateway yet. So the assistant cannot answer.',
  'aiStudio.notConnected.next': 'When the connection is set up, the chat opens on this page.',
  'aiStudio.notConnected.title': 'AI Studio is not connected',
  'aiStudio.prompts.orders.label': 'Orders and automation',
  'aiStudio.prompts.orders.late': 'Find late orders',
  'aiStudio.prompts.orders.rule': 'Set up an automation for stock alerts',
  'aiStudio.prompts.report.label': 'Reports and summaries',
  'aiStudio.prompts.report.month': 'Compare sales with last month',
  'aiStudio.prompts.report.week': 'Summarise the sales of this week',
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
