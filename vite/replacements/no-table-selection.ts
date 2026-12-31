import { unusedAntdPart } from './unused-antd-part';

/**
 * Stands in for row selection in the antd table. No table sets `rowSelection`.
 * The table calls this hook on every render, so it answers as antd does without `rowSelection`:
 * the columns without the selection column, and no selected row.
 */
export const SELECTION_COLUMN = {};
export const SELECTION_ALL = 'SELECT_ALL';
export const SELECTION_INVERT = 'SELECT_INVERT';
export const SELECTION_NONE = 'SELECT_NONE';

const NOTHING_SELECTED: ReadonlySet<unknown> = new Set();
const withoutSelection = (columns: readonly unknown[]) =>
  columns.filter((column) => column !== SELECTION_COLUMN);
const fail = unusedAntdPart('The table row selection');

export default function useSelection(_config: unknown, rowSelection: unknown) {
  if (rowSelection) fail();
  return [withoutSelection, NOTHING_SELECTED] as const;
}
