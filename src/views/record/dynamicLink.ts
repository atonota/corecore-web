import type { DocField } from './types';

export function normalizeDynamicLinkTarget(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function dynamicLinkDependents(
  fields: readonly Pick<DocField, 'fieldname' | 'fieldtype' | 'options'>[],
  changedFieldname: string,
): string[] {
  return fields
    .filter(
      (field) =>
        field.fieldtype === 'Dynamic Link' &&
        typeof field.options === 'string' &&
        field.options.trim().length > 0 &&
        field.options === changedFieldname,
    )
    .map((field) => field.fieldname);
}
