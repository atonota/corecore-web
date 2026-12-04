/**
 * Source catalogue: British English (Decision 44, AJA-1407).
 * Keys are written in English and ASCII. Format: `<area>.<part>.<name>`.
 * An action and a status are separate keys.
 * Example: `x.action.open` button, `x.status.open` status.
 * New text is added here first, then to the other catalogues.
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
