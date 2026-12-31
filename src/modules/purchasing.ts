import type { MessageKey } from '@/app/locale';

/**
 * Purchasing documents in the menu (CW-P58). They open in the shared list and record views.
 * The menu asks the server for read access to each type. An unreadable type stays hidden.
 */
export const PURCHASING_MODULE = 'buying';

export const PURCHASING_SECTION_LABEL: MessageKey = 'modules.purchasing.section';

export const purchasingDocuments: readonly { doctype: string; labelKey: MessageKey }[] = [
  { doctype: 'Supplier', labelKey: 'modules.purchasing.supplier' },
  { doctype: 'Request for Quotation', labelKey: 'modules.purchasing.requestForQuotation' },
  { doctype: 'Purchase Order', labelKey: 'modules.purchasing.purchaseOrder' },
  { doctype: 'Purchase Invoice', labelKey: 'modules.purchasing.purchaseInvoice' },
];

export const PURCHASING_DOCTYPES: readonly string[] = purchasingDocuments.map((d) => d.doctype);
