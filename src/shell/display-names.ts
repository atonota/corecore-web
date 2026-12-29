/**
 * Display names of record types and modules. The server sends them in the profile language: the menu
 * names its own types, and `doctype_names` names the readable types outside the menu.
 * `displayNamesFrom` (`nav.ts`) reads both after tenant terms are applied.
 * Every page takes the name from here. Addresses, requests and `data-*` attributes keep the raw name.
 */
import { createContext, useContext, useMemo } from 'react';

import {
  applyTenantTerms,
  compareText,
  foldText,
  localeBundle,
  textMatches,
  useLanguage,
  useMessage,
  useTenantTerms,
} from '@/app/locale';
import { codeSlug } from '@/app/locale/code';

export interface DisplayNames {
  /** False while the menu data is on its way, and after its request failed. */
  known: boolean;
  /** DocType name to its display name. */
  doctypes: ReadonlyMap<string, string>;
  /** Name in the form `Name (raw name)`, only for the types whose display name is not unique. */
  distinct: ReadonlyMap<string, string>;
  /** DocType name to the menu group that holds its link. */
  groups: ReadonlyMap<string, { label: string; module: string | undefined }>;
  /** Module URL segment to its menu group name. */
  modules: ReadonlyMap<string, string>;
  /** Role name to its display name. Only users who manage permissions get these names. */
  roles?: ReadonlyMap<string, string>;
}

// Without a shell there is no menu to wait for, so the raw name is the final name.
export const DisplayNamesContext = createContext<DisplayNames>({
  known: true,
  doctypes: new Map(),
  distinct: new Map(),
  groups: new Map(),
  modules: new Map(),
});

export interface TypeOption {
  value: string;
  label: string;
}

export interface DisplayNameReader {
  /** False while the names are on their way, and after their request failed. */
  known: boolean;
  /**
   * Display name of a record type, by default the raw name.
   * Types with the same display name also carry the raw name, so nobody grants access to the wrong one.
   */
  doctype: (name: string) => string;
  /**
   * Plain name for page titles, equal to the menu link. Without a name it is `fallback`.
   * While the names are not known it is the generic "Records" title.
   */
  title: (name: string, fallback?: string) => string;
  /** Name of the record's own module, else of the menu group that holds the type, else the raw module name. */
  module: (module: string, doctype: string) => string;
  /**
   * Display name of a role, by default the raw name. Roles with the same display name also carry the
   * raw name, so nobody grants access to the wrong one.
   */
  role: (name: string) => string;
  /** Name of a record. A record of the `DocType` type is itself a record type, and one of `Role` a role. */
  record: (doctype: string, name: string) => string;
  /** Options of a type select, sorted by display name. */
  options: (names: readonly string[]) => TypeOption[];
  /** Options of a role select, sorted by display name. */
  roleOptions: (names: readonly string[]) => TypeOption[];
  /** Raw name of a typed raw or display name. A text that fits several types stays as typed. */
  find: (text: string) => string;
}

export function useDisplayNames(): DisplayNameReader {
  const { known, doctypes, distinct, groups, modules, roles } = useContext(DisplayNamesContext);
  const terms = useTenantTerms();
  const m = useMessage();
  const { intl } = localeBundle(useLanguage());
  return useMemo(() => {
    const own = (text: string) => applyTenantTerms(text, { terms, intl, context: 'shell' });
    const sentRole = (name: string) => roles?.get(name) ?? name;
    const roleLabels = new Set([...(roles?.values() ?? [])].map((label) => foldText(label, intl)));
    // A role without a sent name can have the display name of another role. Then it carries its raw name.
    const role = (name: string) =>
      roles?.get(name) ?? (roleLabels.has(foldText(name, intl)) ? `${name} (${name})` : name);
    const options = (names: readonly string[], label: (name: string) => string) => {
      const compare = compareText(intl);
      return names
        .map((value) => ({ value, label: label(value) }))
        .sort((a, b) => compare(a.label, b.label));
    };
    const doctype = (name: string) => distinct.get(name) ?? doctypes.get(name) ?? own(name);
    return {
      known,
      doctype,
      title: (name, fallback = name) =>
        known ? (doctypes.get(name) ?? own(fallback)) : m('collection.header.eyebrow'),
      module: (module, type) => {
        const slug = codeSlug(module);
        const group = groups.get(type);
        // Several groups can share a module. The one that holds the type names it best.
        if (group?.module === slug) return group.label;
        return modules.get(slug) ?? group?.label ?? own(module);
      },
      role,
      record: (type, name) =>
        type === 'DocType' ? doctype(name) : type === 'Role' ? role(name) : name,
      options: (names) => options(names, doctype),
      roleOptions: (names) => {
        // A role made after the menu was read has no sent name. So the listed names are compared again.
        const labels = new Map(names.map((name) => [name, sentRole(name)]));
        const shared = sharedNames(labels, intl);
        return options(names, (name) => shared.get(name) ?? sentRole(name));
      },
      find: (text) => {
        const typed = text.trim();
        if (!known || doctypes.has(typed)) return typed;
        const folded = foldText(typed, intl);
        const found = [...doctypes].filter(([name, label]) =>
          [name, label, `${label} (${name})`].some((text) => foldText(text, intl) === folded),
        );
        return found.length === 1 && found[0] ? found[0][0] : typed;
      },
    };
  }, [known, doctypes, distinct, groups, modules, roles, terms, m, intl]);
}

/** Select filter: a type is found by its display name and by its raw name. */
export function typeMatches(
  input: string,
  option: { value?: unknown; label?: unknown } | undefined,
  intl: string,
): boolean {
  return [option?.label, option?.value].some((name) =>
    textMatches(String(name ?? ''), input, intl),
  );
}

/** Names in the form `Name (raw name)` for the entries whose display name is not unique. */
export function sharedNames(names: ReadonlyMap<string, string>, intl: string): Map<string, string> {
  const uses = new Map<string, Set<string>>();
  for (const [raw, name] of names)
    for (const text of [raw, name]) {
      const key = foldText(text, intl);
      uses.set(key, (uses.get(key) ?? new Set()).add(raw));
    }
  return new Map(
    [...names].flatMap(([raw, name]) =>
      name !== raw && (uses.get(foldText(name, intl))?.size ?? 0) > 1
        ? [[raw, `${name} (${raw})`] as const]
        : [],
    ),
  );
}
