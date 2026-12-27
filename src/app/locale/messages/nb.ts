import type { MessageKey } from './en-GB';
import { MACHINE_DRAFT, type DraftCatalog } from './review';

/**
 * Norwegian Bokmal draft catalogue (CW-P51).
 * Uses the `nb` language subtag (`nb-NO`); `no` is never used.
 * Holds every key of `en-GB`, critical messages included, and carries the `machine-draft` mark.
 */
export const nb: DraftCatalog<MessageKey> = {
  review: MACHINE_DRAFT,
  messages: {
    'aiStudio.notConnected.body':
      'Dette panelet er ikke koblet til modellporten ennå. Derfor kan ikke assistenten svare.',
    'aiStudio.notConnected.next': 'Når tilkoblingen er satt opp, åpnes chatten på denne siden.',
    'aiStudio.notConnected.title': 'AI Studio er ikke tilkoblet',
    'controls.dropdown.noResults': 'Ingen treff.',
    'controls.dropdown.searchLabel': 'Søk i menyen',
    'controls.switch.status.off': 'Av',
    'controls.switch.status.on': 'På',
    'demo.idempotency.changeElsewhere.action': 'Endre i en annen fane',
    'demo.idempotency.create.action': 'Åpne sak',
    'demo.idempotency.create.title': 'Åpne en supportsak',
    'demo.idempotency.requestCount': 'Sendte forespørsler: {count}',
    'demo.idempotency.title': 'Supportsak',
    'demo.idempotency.update.action': 'Lagre',
    'demo.idempotency.update.title': 'Rediger supportsaken',
    'genui.choices.label': 'Forslag',
    'genui.json.unknownBlock': 'Denne blokken ble ikke gjenkjent. Viser rådata.',
    'genui.kpis.label': 'Indikatorer',
    'genui.source.title': 'Kilde',
    'genui.table.rowCount': '{count, plural, one {# rad} other {# rader}}',
    'localeDemo.amount': 'Beløp',
    'localeDemo.closes': 'Stenger',
    'localeDemo.distance': 'Veiavstand',
    'localeDemo.draft': 'Utkast',
    'localeDemo.due': 'Forfallsdag',
    'localeDemo.intl': 'Formatlokale',
    'localeDemo.intro': 'Å bytte språk endrer bare ordene. Beløpet og utkastet ditt blir stående.',
    'localeDemo.language': 'Språk',
    'localeDemo.title': 'Tilbudsoversikt',
    'tourDemo.form.label': 'Permisjonsskjema',
    'tourDemo.form.reason': 'Årsak',
    'tourDemo.form.save': 'Lagre',
    'tourDemo.step.intro.body':
      'Denne korte omvisningen viser hvordan du skriver en permisjonssøknad.',
    'tourDemo.step.intro.title': 'Velkommen',
    'tourDemo.step.reason.body':
      'Skriv årsaken til permisjonen i dette feltet. Du kan skrive mens omvisningen er åpen.',
    'tourDemo.step.reason.title': 'Årsak',
    'tourDemo.step.save.body': 'Når du er ferdig, velger du knappen Lagre.',
    'tourDemo.step.save.title': 'Lagre',
    'tourDemo.title': 'Omvisningsdemo',
  },
};
