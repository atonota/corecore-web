import type { MessageKey } from './en-GB';
import { MACHINE_DRAFT, type DraftCatalog } from './review';

/**
 * Finnish draft catalogue (CW-P51).
 * Sentences are phrased so numbers and placeholders require no attached Finnish case endings.
 * Holds every key of `en-GB`, critical messages included, and carries the `machine-draft` mark.
 */
export const fi: DraftCatalog<MessageKey> = {
  review: MACHINE_DRAFT,
  messages: {
    'aiStudio.notConnected.body':
      'Tätä paneelia ei ole vielä yhdistetty malliyhdyskäytävään. Siksi avustaja ei voi vastata.',
    'aiStudio.notConnected.next':
      'Kun yhteys on otettu käyttöön, keskustelu avautuu tällä sivulla.',
    'aiStudio.notConnected.title': 'AI Studio ei ole yhdistetty',
    'controls.dropdown.noResults': 'Ei tuloksia.',
    'controls.dropdown.searchLabel': 'Hae valikosta',
    'controls.switch.status.off': 'Pois',
    'controls.switch.status.on': 'Päällä',
    'demo.idempotency.changeElsewhere.action': 'Muuta toisessa välilehdessä',
    'demo.idempotency.create.action': 'Avaa pyyntö',
    'demo.idempotency.create.title': 'Avaa tukipyyntö',
    'demo.idempotency.requestCount': 'Lähetetyt pyynnöt: {count}',
    'demo.idempotency.title': 'Tukipyyntö',
    'demo.idempotency.update.action': 'Tallenna',
    'demo.idempotency.update.title': 'Muokkaa tukipyyntöä',
    'genui.choices.label': 'Ehdotukset',
    'genui.json.unknownBlock': 'Tätä lohkoa ei tunnistettu. Näytetään raakatiedot.',
    'genui.kpis.label': 'Mittarit',
    'genui.source.title': 'Lähde',
    'genui.table.rowCount': '{count, plural, one {# rivi} other {# riviä}}',
    'localeDemo.amount': 'Summa',
    'localeDemo.closes': 'Sulkeutuu',
    'localeDemo.distance': 'Tie-etäisyys',
    'localeDemo.draft': 'Luonnos',
    'localeDemo.due': 'Eräpäivä',
    'localeDemo.intl': 'Muotoilualue',
    'localeDemo.intro': 'Kielen vaihtaminen muuttaa vain sanat. Summa ja luonnoksesi säilyvät.',
    'localeDemo.language': 'Kieli',
    'localeDemo.title': 'Tarjouksen yhteenveto',
    'tourDemo.form.label': 'Lomalomake',
    'tourDemo.form.reason': 'Syy',
    'tourDemo.form.save': 'Tallenna',
    'tourDemo.step.intro.body': 'Tämä lyhyt opastus näyttää, miten lomahakemus kirjoitetaan.',
    'tourDemo.step.intro.title': 'Tervetuloa',
    'tourDemo.step.reason.body':
      'Kirjoita loman syy tähän kenttään. Voit kirjoittaa opastuksen ollessa auki.',
    'tourDemo.step.reason.title': 'Syy',
    'tourDemo.step.save.body': 'Kun olet valmis, valitse Tallenna-painike.',
    'tourDemo.step.save.title': 'Tallenna',
    'tourDemo.title': 'Opastuksen esittely',
  },
};
