import { MACHINE_DRAFT, type DraftCatalog } from './review';

/**
 * German draft catalogue (CW-P50). Formal address: `Sie`.
 * The agent wrote the text as a draft. No translation service was called.
 * Product names such as `AI Studio` are not translated.
 */
export const deDE: DraftCatalog = {
  review: MACHINE_DRAFT,
  messages: {
    'aiStudio.notConnected.body':
      'Dieses Panel ist noch nicht mit dem Modell-Gateway verbunden. Daher kann der Assistent nicht antworten.',
    'aiStudio.notConnected.next':
      'Sobald die Verbindung eingerichtet ist, öffnet sich der Chat auf dieser Seite.',
    'aiStudio.notConnected.title': 'AI Studio ist nicht verbunden',
    'controls.dropdown.noResults': 'Keine Ergebnisse.',
    'controls.dropdown.searchLabel': 'Menü durchsuchen',
    'controls.switch.status.off': 'Aus',
    'controls.switch.status.on': 'Ein',
    'demo.idempotency.changeElsewhere.action': 'In einem anderen Tab ändern',
    'demo.idempotency.create.action': 'Ticket eröffnen',
    'demo.idempotency.create.title': 'Eröffnen Sie ein Support-Ticket',
    'demo.idempotency.requestCount': 'Gesendete Anfragen: {count}',
    'demo.idempotency.title': 'Support-Ticket',
    'demo.idempotency.update.action': 'Speichern',
    'demo.idempotency.update.title': 'Bearbeiten Sie das Support-Ticket',
    'genui.choices.label': 'Vorschläge',
    'genui.json.unknownBlock': 'Dieser Block wurde nicht erkannt. Die Rohdaten werden angezeigt.',
    'genui.kpis.label': 'Kennzahlen',
    'genui.source.title': 'Quelle',
    'genui.table.rowCount': '{count, plural, one {# Zeile} other {# Zeilen}}',
    'localeDemo.amount': 'Betrag',
    'localeDemo.closes': 'Endet',
    'localeDemo.distance': 'Straßenentfernung',
    'localeDemo.draft': 'Entwurf',
    'localeDemo.due': 'Fälligkeitstag',
    'localeDemo.intl': 'Formatsprache',
    'localeDemo.intro':
      'Wenn Sie die Sprache ändern, ändern sich nur die Wörter. Der Betrag und Ihr Entwurf bleiben erhalten.',
    'localeDemo.language': 'Sprache',
    'localeDemo.title': 'Angebotsübersicht',
    'tourDemo.form.label': 'Urlaubsantrag',
    'tourDemo.form.reason': 'Grund',
    'tourDemo.form.save': 'Speichern',
    'tourDemo.step.intro.body':
      'Möchten Sie einen Urlaubsantrag schreiben? Diese kurze Tour zeigt Ihnen, wie es geht.',
    'tourDemo.step.intro.title': 'Willkommen',
    'tourDemo.step.reason.body':
      'Schreiben Sie den Grund für Ihren Urlaub in dieses Feld. Sie können schreiben, während die Tour geöffnet ist.',
    'tourDemo.step.reason.title': 'Grund',
    'tourDemo.step.save.body': 'Wenn Sie fertig sind, wählen Sie die Schaltfläche „Speichern“.',
    'tourDemo.step.save.title': 'Speichern',
    'tourDemo.title': 'Tour-Demo',
  },
};
