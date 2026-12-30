/**
 * Translator metadata served by the mock translation session (CW-P21).
 * It represents the server translation records of CC-P298 and CC-P304.
 */
export const sampleTranslationMetadata: Readonly<
  Record<string, { readonly context: string; readonly max_length: number }>
> = {
  'aiStudio.notConnected.body': {
    context:
      'Body paragraph on the AI Studio screen explaining that the model gateway is not connected yet.',
    max_length: 140,
  },
  'aiStudio.notConnected.next': {
    context:
      'Follow-up paragraph on the AI Studio screen explaining what happens once the gateway connection is configured.',
    max_length: 120,
  },
  'aiStudio.notConnected.title': {
    context: 'Main page heading shown on the AI Studio screen when no model gateway is connected.',
    max_length: 60,
  },
  'controls.dropdown.noResults': {
    context:
      'Empty-state status line shown inside a searchable dropdown menu when no item matches.',
    max_length: 40,
  },
  'controls.dropdown.searchLabel': {
    context:
      'Accessible label and placeholder of the search input at the top of a searchable dropdown menu.',
    max_length: 32,
  },
  'controls.switch.status.off': {
    context: 'Short state label drawn inside the switch track when the switch is turned off.',
    max_length: 12,
  },
  'controls.switch.status.on': {
    context: 'Short state label drawn inside the switch track when the switch is turned on.',
    max_length: 12,
  },
  'demo.idempotency.changeElsewhere.action': {
    context:
      'Secondary button on the idempotency demo screen simulating a concurrent edit in another tab.',
    max_length: 36,
  },
  'demo.idempotency.create.action': {
    context: 'Action button that submits a new support ticket on the idempotency demo screen.',
    max_length: 24,
  },
  'demo.idempotency.create.title': {
    context: 'Section heading above the new support ticket action on the idempotency demo screen.',
    max_length: 48,
  },
  'demo.idempotency.requestCount': {
    context:
      'Status line reporting how many network requests were sent. Keep the {count} placeholder.',
    max_length: 48,
  },
  'demo.idempotency.title': {
    context: 'Page heading of the support ticket idempotency demo screen.',
    max_length: 40,
  },
  'demo.idempotency.update.action': {
    context: 'Primary button that saves edits to the existing support ticket.',
    max_length: 20,
  },
  'demo.idempotency.update.title': {
    context: 'Section heading above the ticket update controls on the idempotency demo screen.',
    max_length: 48,
  },
  'genui.choices.label': {
    context: 'Group label for suggested reply actions in generated assistant UI blocks.',
    max_length: 28,
  },
  'genui.json.unknownBlock': {
    context:
      'Fallback notice shown above raw JSON data when an unrecognised generated UI block arrives.',
    max_length: 96,
  },
  'genui.kpis.label': {
    context: 'Region label for the key performance indicator cards in generated UI blocks.',
    max_length: 28,
  },
  'genui.source.title': {
    context: 'Heading or column header identifying the data source of a generated UI block.',
    max_length: 24,
  },
  'genui.table.rowCount': {
    context:
      'Pluralised row counter shown for generated data tables. Keep the {count, plural, ...} ICU form.',
    max_length: 64,
  },
  'localeDemo.amount': {
    context: 'Definition list label for the formatted currency amount on the locale demo page.',
    max_length: 28,
  },
  'localeDemo.closes': {
    context: 'Definition list label for the closing date and time row on the locale demo page.',
    max_length: 28,
  },
  'localeDemo.distance': {
    context: 'Definition list label for the formatted road distance row on the locale demo page.',
    max_length: 32,
  },
  'localeDemo.draft': {
    context: 'Field label above the free-text draft box on the locale demo page.',
    max_length: 28,
  },
  'localeDemo.due': {
    context: 'Definition list label for the due date row on the locale demo page.',
    max_length: 28,
  },
  'localeDemo.intl': {
    context: 'Definition list label showing the active Intl formatting locale tag.',
    max_length: 28,
  },
  'localeDemo.intro': {
    context:
      'Introductory paragraph on the locale demo page explaining that language switches preserve form drafts.',
    max_length: 140,
  },
  'localeDemo.language': {
    context: 'Group label above the language switcher buttons on the locale demo page.',
    max_length: 24,
  },
  'localeDemo.title': {
    context: 'Main page heading of the offer summary locale demo page.',
    max_length: 40,
  },
  'shell.header.filter': {
    context: 'Button in the page header toolbar that opens the list filters. One or two words.',
    max_length: 20,
  },
  'shell.languageDemo.form': {
    context: 'Accessible name of the sample request form on the language demo page.',
    max_length: 32,
  },
  'shell.languageDemo.intro': {
    context:
      'Introductory paragraph on the language demo page. It asks the user to fill the form and change the language.',
    max_length: 120,
  },
  'shell.languageDemo.subject': {
    context: 'Input field label for the request subject on the language demo page.',
    max_length: 28,
  },
  'shell.languageDemo.title': {
    context: 'Main page heading of the language demo page.',
    max_length: 40,
  },
  'translateMode.action.cancel': {
    context: 'Secondary button in the bottom translation sheet that closes without saving.',
    max_length: 20,
  },
  'translateMode.action.close': {
    context: 'Accessible label of the icon button that closes the translation editor sheet.',
    max_length: 40,
  },
  'translateMode.action.save': {
    context: 'Primary button in the bottom translation sheet that submits the draft translation.',
    max_length: 24,
  },
  'translateMode.error.empty': {
    context: 'Validation alert shown when the translator tries to save an empty translation.',
    max_length: 80,
  },
  'translateMode.error.invalidFormat': {
    context:
      'Validation alert shown when ICU syntax is broken or required placeholders do not match the source.',
    max_length: 96,
  },
  'translateMode.error.limitExceeded': {
    context: 'Validation alert shown when the draft exceeds the character budget. Keep {max}.',
    max_length: 120,
  },
  'translateMode.error.saveFailed': {
    context: 'Error alert shown when the server rejects or fails to store the draft translation.',
    max_length: 96,
  },
  'translateMode.field.context': {
    context: 'Label above the translator context note in the bottom translation sheet.',
    max_length: 32,
  },
  'translateMode.field.key': {
    context: 'Label above the message catalogue key in the bottom translation sheet.',
    max_length: 32,
  },
  'translateMode.field.limit': {
    context: 'Label above the character limit counter in the bottom translation sheet.',
    max_length: 32,
  },
  'translateMode.field.limitValue': {
    context: 'Character count and maximum budget display. Keep {current} and {max}.',
    max_length: 24,
  },
  'translateMode.field.source': {
    context: 'Label above the British English source text in the bottom translation sheet.',
    max_length: 36,
  },
  'translateMode.field.translation': {
    context: 'Field label for the editable draft translation text area.',
    max_length: 32,
  },
  'translateMode.sheet.title': {
    context: 'Dialog heading of the bottom sheet used by translators to edit UI text in place.',
    max_length: 40,
  },
};
