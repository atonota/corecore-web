import type { Icon } from '@phosphor-icons/react';
import {
  CalendarBlank,
  EnvelopeSimple,
  FileText,
  Folder,
  PresentationChart,
  ScribbleLoop,
  Table,
  VideoCamera,
} from '@phosphor-icons/react';

import type { MessageKey } from '@/app/locale';

import type { ProductId, ShellProduct } from './products';
import type { NavLeaf } from './sampleData';

const PRODUCTS: Readonly<Record<ProductId, { label: MessageKey; icon: Icon }>> = {
  mail: { label: 'shell.products.mail', icon: EnvelopeSimple },
  calendar: { label: 'shell.products.calendar', icon: CalendarBlank },
  drive: { label: 'shell.products.drive', icon: Folder },
  writer: { label: 'shell.products.writer', icon: FileText },
  sheets: { label: 'shell.products.sheets', icon: Table },
  slides: { label: 'shell.products.slides', icon: PresentationChart },
  draw: { label: 'shell.products.draw', icon: ScribbleLoop },
  meet: { label: 'shell.products.meet', icon: VideoCamera },
};

/** Menu links of the products. The names come from the message catalogue, not from the server. */
export function productLeaves(
  products: readonly ShellProduct[],
  m: (key: MessageKey) => string,
): NavLeaf[] {
  return products.map(({ id, path }) => ({
    kind: 'link',
    id: `product-${id}`,
    label: m(PRODUCTS[id].label),
    to: path,
    icon: PRODUCTS[id].icon,
    external: true,
  }));
}
