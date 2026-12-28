import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { HelpContext } from '@/shell/help';

import { CatalogField } from '../catalog';
import type { DocField, DocTypeMeta, RecordDataAdapter } from '../types';
import { renderInTurkish as render } from '@/shell/testing/renderInTurkish';

/**
 * PR #40 review, minor note 7 (AJA-2668).
 * The checkbox draws its own label. This field also gets a help marker.
 * In a table cell the label is in the column header. No marker is drawn in the cell.
 */
const adapter: RecordDataAdapter = {
  getDocTypeMeta: vi.fn(),
  getRecord: vi.fn(),
  saveRecord: vi.fn(),
  searchLink: vi.fn(async () => []),
};

const meta = { schema: { name: 'Örnek', fields: [] } } as unknown as DocTypeMeta;

const check: DocField = {
  fieldname: 'is_active',
  label: 'Etkin',
  fieldtype: 'Check',
  component: 'check',
  read_only: false,
  sensitivity: 'standard',
  description: 'Kayıt kullanımda mı?',
};

function renderField(field: DocField, open = vi.fn(), compactCell = false) {
  render(
    <HelpContext.Provider value={{ selfHelp: true, open, refresh: () => undefined }}>
      <CatalogField
        field={field}
        value={0}
        doc={{}}
        doctype="Örnek"
        meta={meta}
        locale="tr"
        adapter={adapter}
        onChange={vi.fn()}
        compactCell={compactCell}
      />
    </HelpContext.Provider>,
  );
  return open;
}

describe('etiketi gizli alanın yardım işareti', () => {
  it('onay kutusunun yanında alan adıyla yardım işareti vardır', async () => {
    const open = renderField(check);
    const mark = screen.getByRole('button', { name: 'Etkin alanının yardımı' });
    await userEvent.click(mark);
    expect(open).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'field', fieldname: 'is_active', label: 'Etkin' }),
      mark,
    );
    // The marker does not change the checkbox's name.
    expect(screen.getByRole('checkbox', { name: 'Etkin' })).toBeInTheDocument();
  });

  it('tablo hücresinde yardım işareti çizilmez', () => {
    renderField({ ...check, fieldtype: 'Data', component: 'input' }, vi.fn(), true);
    expect(screen.queryByRole('button', { name: /alanının yardımı/ })).toBeNull();
  });

  // The child table's checkbox also hides its label. No marker is drawn in the cell either.
  // If drawn, the marker would ask about the child table field with the parent document's type.
  it('tablo hücresindeki onay kutusunda yardım işareti çizilmez', () => {
    renderField(check, vi.fn(), true);
    expect(screen.queryByRole('button', { name: /alanının yardımı/ })).toBeNull();
  });
});
