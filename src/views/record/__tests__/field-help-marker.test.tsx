import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { HelpContext } from '@/shell/help';

import { CatalogField } from '../catalog';
import type { DocField, DocTypeMeta, RecordDataAdapter } from '../types';

/**
 * PR #40 incelemesi, küçük not 7 (AJA-2668).
 * Onay kutusu etiketini kendi çizer. Bu alanın da yardım işareti olur.
 * Tablo hücresinde etiket sütun başlığındadır. Hücrede işaret çizilmez.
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
    <HelpContext.Provider value={{ selfHelp: true, open }}>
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
    // İşaret onay kutusunun adını değiştirmez.
    expect(screen.getByRole('checkbox', { name: 'Etkin' })).toBeInTheDocument();
  });

  it('tablo hücresinde yardım işareti çizilmez', () => {
    renderField({ ...check, fieldtype: 'Data', component: 'input' }, vi.fn(), true);
    expect(screen.queryByRole('button', { name: /alanının yardımı/ })).toBeNull();
  });

  // Alt tablonun onay kutusu da etiketini gizler. Hücrede yine işaret çizilmez.
  // Çizilseydi işaret üst belgenin türüyle alt tablo alanını sorardı.
  it('tablo hücresindeki onay kutusunda yardım işareti çizilmez', () => {
    renderField(check, vi.fn(), true);
    expect(screen.queryByRole('button', { name: /alanının yardımı/ })).toBeNull();
  });
});
