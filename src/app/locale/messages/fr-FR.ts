import { MACHINE_DRAFT, type DraftCatalog } from './review';

/**
 * French draft catalogue (CW-P50). Formal address: `vous`.
 * A narrow no-break space (U+202F, written `\u202F`) comes before `?` and `!`.
 * The agent wrote the text as a draft. No translation service was called.
 * Product names such as `AI Studio` are not translated.
 */
export const frFR: DraftCatalog = {
  review: MACHINE_DRAFT,
  messages: {
    'aiStudio.notConnected.body':
      'Ce panneau n’est pas encore connecté à la passerelle de modèles. L’assistant ne peut donc pas répondre.',
    'aiStudio.notConnected.next':
      'Une fois la connexion établie, la discussion s’ouvrira sur cette page.',
    'aiStudio.notConnected.title': 'AI Studio n’est pas connecté',
    'controls.dropdown.noResults': 'Aucun résultat.',
    'controls.dropdown.searchLabel': 'Rechercher dans le menu',
    'controls.switch.status.off': 'Désactivé',
    'controls.switch.status.on': 'Activé',
    'demo.idempotency.changeElsewhere.action': 'Modifier dans un autre onglet',
    'demo.idempotency.create.action': 'Ouvrir le ticket',
    'demo.idempotency.create.title': 'Ouvrez un ticket d’assistance',
    'demo.idempotency.requestCount': 'Requêtes envoyées\u00A0: {count}',
    'demo.idempotency.title': 'Ticket d’assistance',
    'demo.idempotency.update.action': 'Enregistrer',
    'demo.idempotency.update.title': 'Modifiez le ticket d’assistance',
    'genui.choices.label': 'Suggestions',
    'genui.json.unknownBlock': 'Ce bloc n’a pas été reconnu. Les données brutes sont affichées.',
    'genui.kpis.label': 'Indicateurs',
    'genui.source.title': 'Source',
    'genui.table.rowCount': '{count, plural, one {# ligne} other {# lignes}}',
    'localeDemo.amount': 'Montant',
    'localeDemo.closes': 'Clôture',
    'localeDemo.distance': 'Distance routière',
    'localeDemo.draft': 'Brouillon',
    'localeDemo.due': 'Date d’échéance',
    'localeDemo.intl': 'Langue de format',
    'localeDemo.intro':
      'Si vous changez de langue, seuls les mots changent. Le montant et votre brouillon restent.',
    'localeDemo.language': 'Langue',
    'localeDemo.title': 'Résumé de l’offre',
    'tourDemo.form.label': 'Formulaire de congé',
    'tourDemo.form.reason': 'Motif',
    'tourDemo.form.save': 'Enregistrer',
    'tourDemo.step.intro.body':
      'Voulez-vous rédiger une demande de congé\u202F? Cette courte visite vous montre comment faire.',
    'tourDemo.step.intro.title': 'Bienvenue',
    'tourDemo.step.reason.body':
      'Saisissez le motif de votre congé dans ce champ. Vous pouvez écrire pendant que la visite est ouverte.',
    'tourDemo.step.reason.title': 'Motif',
    'tourDemo.step.save.body': 'Lorsque vous avez terminé, sélectionnez le bouton Enregistrer.',
    'tourDemo.step.save.title': 'Enregistrer',
    'tourDemo.title': 'Démo de la visite guidée',
  },
};
