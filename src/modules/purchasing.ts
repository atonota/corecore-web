import type { MessageKey } from '@/app/locale';

/**
 * Purchasing documents in the menu (CW-P58). They open in the shared list and record views.
 * The menu asks the server for read access to each type. An unreadable type stays hidden.
 */
export const PURCHASING_MODULE = 'buying';

export const PURCHASING_SECTION_LABEL: MessageKey = 'modules.buying.section';

/** Pairs of type name and catalogue key, in menu order. */
export const purchasingDocuments: readonly (readonly [doctype: string, labelKey: MessageKey])[] = [
  ['Supplier', 'modules.buying.supplier'],
  ['Request for Quotation', 'modules.buying.rfq'],
  ['Purchase Order', 'modules.buying.order'],
  ['Purchase Invoice', 'modules.buying.invoice'],
];

export const PURCHASING_DOCTYPES: readonly string[] = purchasingDocuments.map(
  ([doctype]) => doctype,
);
