import { MACHINE_DRAFT, type DraftCatalog } from './review';

/**
 * Italian draft catalogue (CW-P50). Formal address: `Lei`.
 * The agent wrote the text as a draft. No translation service was called.
 * Product names such as `AI Studio` are not translated.
 */
export const itIT: DraftCatalog = {
  review: MACHINE_DRAFT,
  messages: {
    'aiStudio.notConnected.body':
      'Questo pannello non è ancora collegato al gateway dei modelli. Per questo l’assistente non può rispondere.',
    'aiStudio.notConnected.next':
      'Quando la connessione sarà configurata, la chat si aprirà in questa pagina.',
    'aiStudio.notConnected.title': 'AI Studio non è collegato',
    'controls.dropdown.noResults': 'Nessun risultato.',
    'controls.dropdown.searchLabel': 'Cerca nel menu',
    'controls.switch.status.off': 'Disattivato',
    'controls.switch.status.on': 'Attivato',
    'demo.idempotency.changeElsewhere.action': 'Modifica in un’altra scheda',
    'demo.idempotency.create.action': 'Apri ticket',
    'demo.idempotency.create.title': 'Apra un ticket di assistenza',
    'demo.idempotency.requestCount': 'Richieste inviate: {count}',
    'demo.idempotency.title': 'Ticket di assistenza',
    'demo.idempotency.update.action': 'Salva',
    'demo.idempotency.update.title': 'Modifichi il ticket di assistenza',
    'genui.choices.label': 'Suggerimenti',
    'genui.json.unknownBlock':
      'Questo blocco non è stato riconosciuto. Vengono mostrati i dati grezzi.',
    'genui.kpis.label': 'Indicatori',
    'genui.source.title': 'Fonte',
    'genui.table.rowCount': '{count, plural, one {# riga} other {# righe}}',
    'localeDemo.amount': 'Importo',
    'localeDemo.closes': 'Chiusura',
    'localeDemo.distance': 'Distanza stradale',
    'localeDemo.draft': 'Bozza',
    'localeDemo.due': 'Giorno di scadenza',
    'localeDemo.intl': 'Lingua del formato',
    'localeDemo.intro':
      'Se Lei cambia lingua, cambiano solo le parole. L’importo e la Sua bozza restano.',
    'localeDemo.language': 'Lingua',
    'localeDemo.title': 'Riepilogo dell’offerta',
    'tourDemo.form.label': 'Modulo di richiesta ferie',
    'tourDemo.form.reason': 'Motivo',
    'tourDemo.form.save': 'Salva',
    'tourDemo.step.intro.body':
      'Vuole scrivere una richiesta di ferie? Questo breve tour Le mostra come fare.',
    'tourDemo.step.intro.title': 'Benvenuto',
    'tourDemo.step.reason.body':
      'Scriva il motivo delle ferie in questo campo. Può scrivere anche mentre il tour è aperto.',
    'tourDemo.step.reason.title': 'Motivo',
    'tourDemo.step.save.body': 'Quando ha finito, selezioni il pulsante Salva.',
    'tourDemo.step.save.title': 'Salva',
    'tourDemo.title': 'Demo del tour',
  },
};
