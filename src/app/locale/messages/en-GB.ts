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
  'localeDemo.amount': 'Amount',
  'localeDemo.closes': 'Closes',
  'localeDemo.distance': 'Road distance',
  'localeDemo.draft': 'Draft',
  'localeDemo.due': 'Due day',
  'localeDemo.intl': 'Format locale',
  'localeDemo.intro':
    'Changing the language changes only the words. The amount and your draft stay.',
  'localeDemo.language': 'Language',
  'localeDemo.title': 'Offer summary',
  'tourDemo.form.label': 'Leave form',
  'tourDemo.form.reason': 'Reason',
  'tourDemo.form.save': 'Save',
  'tourDemo.step.intro.body': 'This short tour shows how to write a leave request.',
  'tourDemo.step.intro.title': 'Welcome',
  'tourDemo.step.reason.body':
    'Write the reason for your leave in this field. You can type while the tour is open.',
  'tourDemo.step.reason.title': 'Reason',
  'tourDemo.step.save.body': 'When you finish, select the save button.',
  'tourDemo.step.save.title': 'Save',
  'tourDemo.title': 'Tour demo',
} as const;

export type MessageKey = keyof typeof enGB;
