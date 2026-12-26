import type { MessageKey } from './en-GB';
import { enAU } from './en-AU';
import { enCA } from './en-CA';
import { enUS } from './en-US';
import type { VariantCatalog } from './variant';

/**
 * Regional variant catalogues (CW-P49). The key is the locale tag.
 * This file is the only place that names a variant's tag. The hard-coded locale gate allows it.
 * A variant holds only the rows that differ from its root catalogue (CW-P5).
 */
export const VARIANT_CATALOGS: Readonly<Record<string, VariantCatalog<MessageKey>>> = {
  'en-US': enUS,
  'en-CA': enCA,
  'en-AU': enAU,
};
