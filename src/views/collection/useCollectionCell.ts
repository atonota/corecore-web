import { useFormat } from '@/app/locale';
import { useRecordOverrides } from '../record/overrides';
import { displayCell } from './presentation';
import type { CollectionField, CollectionRow } from './types';

export function useCollectionCell(doctype: string) {
  const format = useFormat();
  const overrides = useRecordOverrides();
  return (row: CollectionRow, field: CollectionField) => {
    const renderer = overrides.renderer(doctype, 'columns', field.fieldname);
    const children = displayCell(row, field, format);
    return renderer ? renderer({ row, field, children }) : children;
  };
}
