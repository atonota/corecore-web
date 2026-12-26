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
  'help.translationReport.action': 'Report a translation error',
  'help.translationReport.cancel': 'Cancel',
  'help.translationReport.chooseFirst': 'Choose the wrong text first.',
  'help.translationReport.empty': 'This page shows no text to report yet.',
  'help.translationReport.failed': 'The report was not sent. Try again.',
  'help.translationReport.intro': 'Choose the wrong text. Then write a short note if you like.',
  'help.translationReport.noMatch':
    'The text you selected is not in this list. Choose the closest text from the list.',
  'help.translationReport.note': 'Short note',
  'help.translationReport.noteHint':
    'You can leave the note empty. Do not write personal data in the note.',
  'help.translationReport.placeholder': 'Choose a text',
  'help.translationReport.repeat': '{text} ({index})',
  'help.translationReport.send': 'Send',
  'help.translationReport.sent': 'Your report was sent. Thank you.',
  'help.translationReport.text': 'Wrong text',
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
