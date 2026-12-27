import type { MessageKey } from './en-GB';

export interface MessageMetadata {
  /** Where the text appears on screen and any grammar or placeholder guidance for the translator. */
  readonly context: string;
  /** Maximum number of perceived characters (grapheme clusters) allowed in the UI slot. */
  readonly maxLength: number;
}

/**
 * Context notes and character budgets for every product catalogue message (CW-P21).
 * Loaded on demand with the translator editor chunk so initial page bundles carry zero extra bytes.
 */
export const MESSAGE_METADATA: Readonly<Record<MessageKey, MessageMetadata>> = {
  'aiStudio.notConnected.body': {
    context:
      'Body paragraph on the AI Studio screen explaining that the model gateway is not connected yet.',
    maxLength: 140,
  },
  'aiStudio.notConnected.next': {
    context:
      'Follow-up paragraph on the AI Studio screen explaining what happens once the gateway connection is configured.',
    maxLength: 120,
  },
  'aiStudio.notConnected.title': {
    context: 'Main page heading shown on the AI Studio screen when no model gateway is connected.',
    maxLength: 60,
  },
  'controls.dropdown.noResults': {
    context:
      'Empty-state status line shown inside a searchable dropdown menu when no item matches.',
    maxLength: 40,
  },
  'controls.dropdown.searchLabel': {
    context:
      'Accessible label and placeholder of the search input at the top of a searchable dropdown menu.',
    maxLength: 32,
  },
  'controls.switch.status.off': {
    context: 'Short state label drawn inside the switch track when the switch is turned off.',
    maxLength: 12,
  },
  'controls.switch.status.on': {
    context: 'Short state label drawn inside the switch track when the switch is turned on.',
    maxLength: 12,
  },
  'demo.idempotency.changeElsewhere.action': {
    context:
      'Secondary button on the idempotency demo screen simulating a concurrent edit in another tab.',
    maxLength: 36,
  },
  'demo.idempotency.create.action': {
    context: 'Action button that submits a new support ticket on the idempotency demo screen.',
    maxLength: 24,
  },
  'demo.idempotency.create.title': {
    context: 'Section heading above the new support ticket action on the idempotency demo screen.',
    maxLength: 48,
  },
  'demo.idempotency.requestCount': {
    context:
      'Status line reporting how many network requests were sent. Keep the {count} placeholder.',
    maxLength: 48,
  },
  'demo.idempotency.title': {
    context: 'Page heading of the support ticket idempotency demo screen.',
    maxLength: 40,
  },
  'demo.idempotency.update.action': {
    context: 'Primary button that saves edits to the existing support ticket.',
    maxLength: 20,
  },
  'demo.idempotency.update.title': {
    context: 'Section heading above the ticket update controls on the idempotency demo screen.',
    maxLength: 48,
  },
  'genui.choices.label': {
    context: 'Group label for suggested reply actions in generated assistant UI blocks.',
    maxLength: 28,
  },
  'genui.json.unknownBlock': {
    context:
      'Fallback notice shown above raw JSON data when an unrecognised generated UI block arrives.',
    maxLength: 96,
  },
  'genui.kpis.label': {
    context: 'Region label for the key performance indicator cards in generated UI blocks.',
    maxLength: 28,
  },
  'genui.source.title': {
    context: 'Heading or column header identifying the data source of a generated UI block.',
    maxLength: 24,
  },
  'genui.table.rowCount': {
    context:
      'Pluralised row counter shown for generated data tables. Keep the {count, plural, ...} ICU form.',
    maxLength: 64,
  },
  'localeDemo.amount': {
    context: 'Definition list label for the formatted currency amount on the locale demo page.',
    maxLength: 28,
  },
  'localeDemo.closes': {
    context: 'Definition list label for the closing date and time row on the locale demo page.',
    maxLength: 28,
  },
  'localeDemo.distance': {
    context: 'Definition list label for the formatted road distance row on the locale demo page.',
    maxLength: 32,
  },
  'localeDemo.draft': {
    context: 'Field label above the free-text draft box on the locale demo page.',
    maxLength: 28,
  },
  'localeDemo.due': {
    context: 'Definition list label for the due date row on the locale demo page.',
    maxLength: 28,
  },
  'localeDemo.intl': {
    context: 'Definition list label showing the active Intl formatting locale tag.',
    maxLength: 28,
  },
  'localeDemo.intro': {
    context:
      'Introductory paragraph on the locale demo page explaining that language switches preserve form drafts.',
    maxLength: 140,
  },
  'localeDemo.language': {
    context: 'Group label above the language switcher buttons on the locale demo page.',
    maxLength: 24,
  },
  'localeDemo.title': {
    context: 'Main page heading of the offer summary locale demo page.',
    maxLength: 40,
  },
  'tourDemo.form.label': {
    context: 'Accessible form label of the sample leave request form on the tour demo page.',
    maxLength: 32,
  },
  'tourDemo.form.reason': {
    context: 'Input field label for the leave reason on the tour demo page.',
    maxLength: 28,
  },
  'tourDemo.form.save': {
    context: 'Primary submit button of the leave request form on the tour demo page.',
    maxLength: 20,
  },
  'tourDemo.step.intro.body': {
    context: 'Body text of the first guided tour step introducing the leave request form.',
    maxLength: 120,
  },
  'tourDemo.step.intro.title': {
    context: 'Heading of the opening welcome step in the guided tour.',
    maxLength: 32,
  },
  'tourDemo.step.reason.body': {
    context: 'Body text of the second guided tour step explaining how to fill in the leave reason.',
    maxLength: 140,
  },
  'tourDemo.step.reason.title': {
    context: 'Heading of the guided tour step pointing to the reason field.',
    maxLength: 32,
  },
  'tourDemo.step.save.body': {
    context: 'Body text of the final guided tour step pointing to the form save button.',
    maxLength: 100,
  },
  'tourDemo.step.save.title': {
    context: 'Heading of the final guided tour step pointing to the save button.',
    maxLength: 32,
  },
  'tourDemo.title': {
    context: 'Main page heading of the guided tour demo screen.',
    maxLength: 40,
  },
  'translateMode.action.cancel': {
    context: 'Secondary button in the bottom translation sheet that closes without saving.',
    maxLength: 20,
  },
  'translateMode.action.close': {
    context: 'Accessible label of the icon button that closes the translation editor sheet.',
    maxLength: 40,
  },
  'translateMode.action.save': {
    context: 'Primary button in the bottom translation sheet that submits the draft translation.',
    maxLength: 24,
  },
  'translateMode.error.empty': {
    context: 'Validation alert shown when the translator tries to save an empty translation.',
    maxLength: 80,
  },
  'translateMode.error.invalidFormat': {
    context:
      'Validation alert shown when ICU syntax is broken or required placeholders do not match the source.',
    maxLength: 96,
  },
  'translateMode.error.limitExceeded': {
    context:
      'Validation alert shown when the draft exceeds the character budget. Keep {current} and {max}.',
    maxLength: 120,
  },
  'translateMode.error.saveFailed': {
    context: 'Error alert shown when the server rejects or fails to store the draft translation.',
    maxLength: 96,
  },
  'translateMode.field.context': {
    context: 'Label above the translator context note in the bottom translation sheet.',
    maxLength: 32,
  },
  'translateMode.field.key': {
    context: 'Label above the message catalogue key in the bottom translation sheet.',
    maxLength: 32,
  },
  'translateMode.field.limit': {
    context: 'Label above the character limit counter in the bottom translation sheet.',
    maxLength: 32,
  },
  'translateMode.field.limitValue': {
    context: 'Character count and maximum budget display. Keep {current} and {max}.',
    maxLength: 24,
  },
  'translateMode.field.source': {
    context: 'Label above the British English source text in the bottom translation sheet.',
    maxLength: 36,
  },
  'translateMode.field.translation': {
    context: 'Field label for the editable draft translation text area.',
    maxLength: 32,
  },
  'translateMode.sheet.title': {
    context: 'Dialog heading of the bottom sheet used by translators to edit UI text in place.',
    maxLength: 40,
  },
};
