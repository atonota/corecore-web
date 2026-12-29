/** Operator mode and Customer 360 texts (CW-P37). Spread into the source catalogue `en-GB.ts`. */
const notice = {
  'operator.live.off':
    'Operator data is not connected yet. The panel sends no request to the site manager.',
  'operator.mode.exit': 'Leave operator mode',
  'operator.mode.note': 'You work as a platform operator. Tenant pages are hidden.',
  'operator.mode.title': 'Operator mode',
  'operator.search.pageTitle': 'Customers',
} as const;

const customer = {
  'operator.collection.note':
    'The site manager computes the stage from the stored invoices and sites. Collection actions come later.',
  'operator.collection.stage': 'Collection stage',
  'operator.collection.stage.clear': 'No open invoice',
  'operator.collection.stage.open': 'Open invoice, not late',
  'operator.collection.stage.overdue': 'Overdue',
  'operator.collection.stage.suspended': 'Overdue, site suspended',
  'operator.collection.stage.uncollectible': 'Uncollectible',
  'operator.collection.title': 'Collection',
  'operator.customer.back': 'Back to the search',
  'operator.customer.notFound': 'This customer was not found.',
  'operator.customer.title': 'Customer 360',
  'operator.notGiven': 'Not given',
  'operator.search.action': 'Search',
  'operator.search.empty': 'No customer matches this name.',
  'operator.search.hint': 'Type at least two letters or digits of the team name.',
  'operator.search.label': 'Team name',
  'operator.search.pages': 'Search result pages',
  'operator.search.results': 'Search results',
  'operator.search.siteCount': '{count, plural, one {# site} other {# sites}}',
  'operator.search.title': 'Find a customer',
  'operator.sites.empty': 'The team has no site.',
  'operator.sites.modules': 'Modules',
  'operator.sites.more': 'The team has more sites. Only the first 100 are shown.',
  'operator.sites.open': 'Details',
  'operator.sites.openNamed': 'Details: {name}',
  'operator.sites.plan': 'Plan',
  'operator.sites.scroll': 'Site table',
  'operator.sites.sheetTitle': 'Site {name}',
  'operator.sites.site': 'Site',
  'operator.sites.status': 'Status',
  'operator.sites.title': 'Sites',
  'operator.sites.trialEnd': 'Trial ends',
  'operator.subscriptions.empty': 'The team has no enabled subscription.',
  'operator.subscriptions.interval': 'Billing interval',
  'operator.subscriptions.list': 'Subscriptions',
  'operator.subscriptions.more': 'The team has more subscriptions. Only the first 200 are shown.',
  'operator.subscriptions.noPaidPlan': 'No paid period covers today.',
  'operator.subscriptions.paidPlan': 'Paid plan',
  'operator.subscriptions.paidUntil': 'Paid until',
  'operator.subscriptions.record': 'Subscription',
  'operator.subscriptions.subject': 'Subscribed record',
  'operator.subscriptions.title': 'Subscription and modules',
  'operator.subscriptions.type': 'Record type',
  'operator.support.administrator': 'Administrator access',
  'operator.support.approved': 'Approved',
  'operator.support.empty': 'The team has no support record.',
  'operator.support.expires': 'Access ends',
  'operator.support.list': 'Last support records',
  'operator.support.no': 'No',
  'operator.support.record': 'Record',
  'operator.support.requested': 'Requested',
  'operator.support.status': 'Status',
  'operator.support.title': 'Support records',
  'operator.support.yes': 'Yes',
  'operator.team.company': 'Company name',
  'operator.team.country': 'Country',
  'operator.team.currency': 'Currency',
  'operator.team.disabled': 'Disabled',
  'operator.team.enabled': 'Active',
  'operator.team.name': 'Team',
  'operator.team.status': 'Status',
  'operator.team.title': 'Team',
} as const;

export type CustomerMessageKey = keyof typeof customer;

// AI contract: the disconnected route only needs the notice and mode banner.
export const operatorEnGB =
  import.meta.env?.MODE !== 'production' || import.meta.env.VITE_OPERATOR_LIVE === 'on'
    ? { ...notice, ...customer }
    : notice;
