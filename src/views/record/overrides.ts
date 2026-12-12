import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';

import type { CollectionField, CollectionRow } from '../collection/types';
import type { LayoutSection } from './layout';
import type { FieldControlA11yProps } from './fields/FieldShell';
import type { DocField, RecordLocale } from './types';

/**
 * G-69 per-doctype override registry: the explicit escape hatch over the meta-driven catalog.
 * One file per doctype lives in `src/views/record/overrides/<doctype-slug>.tsx` and default-exports
 * a `RecordOverride`. The form still evaluates visibility, required and read-only rules; the
 * override only replaces the control inside the standard field shell (label, help and errors).
 */
export interface RecordFieldOverrideProps {
  a11y: FieldControlA11yProps;
  field: DocField;
  value: unknown;
  doc: Readonly<Record<string, unknown>>;
  readOnly: boolean;
  required: boolean;
  locale: RecordLocale;
  onChange: (nextValue: unknown) => void;
}

export type RecordFieldOverride = (props: RecordFieldOverrideProps) => ReactNode;

export interface RecordOverride {
  doctype: string;
  sections?: Readonly<
    Record<string, (props: { section: LayoutSection; children: ReactNode }) => ReactNode>
  >;
  actions?: Readonly<
    Record<string, (props: { field: DocField; disabled: boolean; run: () => void }) => ReactNode>
  >;
  columns?: Readonly<
    Record<
      string,
      (props: { field: CollectionField; row: CollectionRow; children: ReactNode }) => ReactNode
    >
  >;
  fields?: Readonly<Record<string, RecordFieldOverride>> | undefined;
}

export interface RecordOverrideRegistry {
  renderer<K extends 'sections' | 'actions' | 'columns'>(
    doctype: string,
    kind: K,
    name: string,
  ): NonNullable<RecordOverride[K]>[string] | undefined;
  fieldRenderer(doctype: string, fieldname: string): RecordFieldOverride | undefined;
}

export function createRecordOverrideRegistry(
  overrides: readonly RecordOverride[],
): RecordOverrideRegistry {
  const byDoctype = new Map<string, RecordOverride>();
  for (const override of overrides) {
    if (byDoctype.has(override.doctype)) {
      throw new Error(`Duplicate record override for doctype "${override.doctype}"`);
    }
    byDoctype.set(override.doctype, override);
  }
  return {
    renderer<K extends 'sections' | 'actions' | 'columns'>(doctype: string, kind: K, name: string) {
      const entries = byDoctype.get(doctype)?.[kind] as NonNullable<RecordOverride[K]> | undefined;
      return entries && Object.hasOwn(entries, name)
        ? (entries[name] as NonNullable<RecordOverride[K]>[string])
        : undefined;
    },
    fieldRenderer(doctype, fieldname) {
      const fields = byDoctype.get(doctype)?.fields;
      return fields && Object.hasOwn(fields, fieldname) ? fields[fieldname] : undefined;
    },
  };
}

/** Reads the default export of each module found by `import.meta.glob`. */
export function overridesFromModules(
  modules: Readonly<Record<string, { default?: RecordOverride | undefined }>>,
): RecordOverride[] {
  return Object.entries(modules).map(([path, mod]) => {
    if (!mod.default) {
      throw new Error(`Record override module ${path} has no default export`);
    }
    return mod.default;
  });
}

const DEFAULT_REGISTRY = createRecordOverrideRegistry(
  overridesFromModules(
    import.meta.glob<{ default?: RecordOverride }>('./overrides/*.tsx', { eager: true }),
  ),
);

const RecordOverrideContext = createContext<RecordOverrideRegistry>(DEFAULT_REGISTRY);

export const RecordOverrideProvider = RecordOverrideContext.Provider;

export function useRecordOverrides(): RecordOverrideRegistry {
  return useContext(RecordOverrideContext);
}
