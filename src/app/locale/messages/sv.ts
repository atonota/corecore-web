import type { MessageKey } from './en-GB';
import { MACHINE_DRAFT, type DraftCatalog } from './review';

/**
 * Swedish draft catalogue (CW-P51).
 * Holds every key of `en-GB`, critical messages included, and carries the `machine-draft` mark.
 * Untranslatable names such as `AI Studio` and placeholders such as `{count}` stay unchanged.
 */
export const sv: DraftCatalog<MessageKey> = {
  review: MACHINE_DRAFT,
  messages: {
    'aiStudio.notConnected.body':
      'Den här panelen är inte ansluten till modellporten än. Därför kan assistenten inte svara.',
    'aiStudio.notConnected.next': 'När anslutningen är inställd öppnas chatten på den här sidan.',
    'aiStudio.notConnected.title': 'AI Studio är inte anslutet',
    'controls.dropdown.noResults': 'Inga resultat.',
    'controls.dropdown.searchLabel': 'Sök i menyn',
    'controls.switch.status.off': 'Av',
    'controls.switch.status.on': 'På',
    'demo.idempotency.changeElsewhere.action': 'Ändra i en annan flik',
    'demo.idempotency.create.action': 'Öppna ärende',
    'demo.idempotency.create.title': 'Öppna ett supportärende',
    'demo.idempotency.requestCount': 'Skickade förfrågningar: {count}',
    'demo.idempotency.title': 'Supportärende',
    'demo.idempotency.update.action': 'Spara',
    'demo.idempotency.update.title': 'Redigera supportärendet',
    'genui.choices.label': 'Förslag',
    'genui.json.unknownBlock': 'Det här blocket kändes inte igen. Visar rådata.',
    'genui.kpis.label': 'Indikatorer',
    'genui.source.title': 'Källa',
    'genui.table.rowCount': '{count, plural, one {# rad} other {# rader}}',
    'localeDemo.amount': 'Belopp',
    'localeDemo.closes': 'Stänger',
    'localeDemo.distance': 'Vägavstånd',
    'localeDemo.draft': 'Utkast',
    'localeDemo.due': 'Förfallodag',
    'localeDemo.intl': 'Formatlokal',
    'localeDemo.intro': 'Att byta språk ändrar bara orden. Beloppet och ditt utkast finns kvar.',
    'localeDemo.language': 'Språk',
    'localeDemo.title': 'Offertöversikt',
    'tourDemo.form.label': 'Ledighetsformulär',
    'tourDemo.form.reason': 'Orsak',
    'tourDemo.form.save': 'Spara',
    'tourDemo.step.intro.body': 'Den här korta guiden visar hur du skriver en ledighetsansökan.',
    'tourDemo.step.intro.title': 'Välkommen',
    'tourDemo.step.reason.body':
      'Skriv orsaken till din ledighet i det här fältet. Du kan skriva medan guiden är öppen.',
    'tourDemo.step.reason.title': 'Orsak',
    'tourDemo.step.save.body': 'När du är klar väljer du knappen Spara.',
    'tourDemo.step.save.title': 'Spara',
    'tourDemo.title': 'Guidedemo',
  },
};
