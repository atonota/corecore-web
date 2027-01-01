import type { CollectionDefinition, ViewType } from './types';

/**
 * Picks the views the readable schema can fill (CW-P190). The table is always first and is the default.
 * Kanban needs a readable select field with options, like Frappe's standard Kanban board.
 * The server leaves out fields the role may not read, so a revoked field never offers a view.
 * Gantt needs the start and end date fields set by the caller.
 */
export function withSchemaViews(definition: CollectionDefinition): CollectionDefinition {
  const group = definition.groupField
    ? definition.groupField
    : definition.columns.find((field) => field.fieldtype === 'Select' && field.choices.length > 0)
        ?.fieldname;
  const views: ViewType[] = ['table'];
  if (group) views.push('kanban');
  if (definition.startField && definition.endField) views.push('gantt');
  return { ...definition, ...(group ? { groupField: group } : {}), views };
}
