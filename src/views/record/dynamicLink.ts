import type { DocField } from './types';

export function normalizeDynamicLinkTarget(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function dynamicLinkDependents(
  fields: readonly Pick<DocField, 'fieldname' | 'fieldtype' | 'options'>[],
  changedFieldname: string,
): string[] {
  const visited = new Set<string>([changedFieldname]);
  const pending: string[] = [changedFieldname];
  const dependents: string[] = [];

  for (const sourceFieldname of pending) {
    for (const field of fields) {
      if (
        field.fieldtype === 'Dynamic Link' &&
        typeof field.options === 'string' &&
        field.options.trim().length > 0 &&
        field.options === sourceFieldname &&
        !visited.has(field.fieldname)
      ) {
        visited.add(field.fieldname);
        dependents.push(field.fieldname);
        pending.push(field.fieldname);
      }
    }
  }

  return dependents;
}
