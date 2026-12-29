/**
 * Display names of record types and modules. The menu is the only source: the server sends its names
 * in the profile language, and `displayNamesFrom` (`nav.ts`) reads them after tenant terms are applied.
 * Every page takes the name from here. Addresses, requests and `data-*` attributes keep the raw name.
 */
import { createContext, useContext, useMemo } from 'react';

import { applyTenantTerms, localeBundle, useLanguage, useTenantTerms } from '@/app/locale';
import { codeSlug } from '@/app/locale/code';

export interface DisplayNames {
  /** DocType name to its menu link name. */
  doctypes: ReadonlyMap<string, string>;
  /** DocType name to the name of the menu group that holds its link. */
  groups: ReadonlyMap<string, string>;
  /** Module URL segment to its menu group name. */
  modules: ReadonlyMap<string, string>;
}

export const DisplayNamesContext = createContext<DisplayNames>({
  doctypes: new Map(),
  groups: new Map(),
  modules: new Map(),
});

export interface DisplayNameReader {
  /** Menu name of a record type. Outside the menu it is `fallback`, by default the raw name. */
  doctype: (name: string, fallback?: string) => string;
  /** Name of the menu group that holds the record type, else of the module, else the raw module name. */
  module: (module: string, doctype: string) => string;
}

export function useDisplayNames(): DisplayNameReader {
  const { doctypes, groups, modules } = useContext(DisplayNamesContext);
  const terms = useTenantTerms();
  const { intl } = localeBundle(useLanguage());
  return useMemo(() => {
    const own = (text: string) => applyTenantTerms(text, { terms, intl, context: 'shell' });
    return {
      doctype: (name, fallback = name) => doctypes.get(name) ?? own(fallback),
      module: (module, doctype) =>
        groups.get(doctype) ?? modules.get(codeSlug(module)) ?? own(module),
    };
  }, [doctypes, groups, modules, terms, intl]);
}
