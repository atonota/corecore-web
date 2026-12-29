import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { DisplayNamesContext } from '@/shell/display-names';
import { displayNamesFrom } from '@/shell/nav';

import { TableMultiSelectField } from '../fields/ChildTableField';
import type { DocField } from '../types';

it('shows display names in a multi select of record types and keeps the raw values', async () => {
  const field: DocField = {
    fieldname: 'types',
    fieldtype: 'Table MultiSelect',
    label: 'Türler',
    options: 'Type Row',
    read_only: false,
    component: 'table-multi-select',
    sensitivity: 'standard',
  };
  const onChange = vi.fn();
  const names = { Lead: 'Potansiyel Müşteri', Prospect: 'Potansiyel Müşteri', Item: 'Ürün' };
  render(
    <DisplayNamesContext.Provider value={displayNamesFrom([], 'tr', null, names)}>
      <TableMultiSelectField
        field={field}
        linkChildField={{ ...field, fieldname: 'type', fieldtype: 'Link', options: 'DocType' }}
        filters={undefined}
        value={[{ type: 'Item' }]}
        referenceDoctype="Leave Application"
        readOnly={false}
        locale="tr"
        adapter={{
          getDocTypeMeta: vi.fn(),
          getRecord: vi.fn(),
          saveRecord: vi.fn(),
          searchLink: vi.fn(async () => [{ value: 'Lead', label: 'Lead' }, { value: 'Prospect' }]),
        }}
        a11y={{ controlId: 'types', labelId: 'types-label' } as never}
        onChange={onChange}
      />
    </DisplayNamesContext.Provider>,
  );
  expect(screen.getByText('Ürün')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('combobox'));
  const option = await waitFor(() => {
    const found = [...document.querySelectorAll('.ant-select-item-option')].find((el) =>
      el.textContent?.includes('Potansiyel Müşteri (Prospect)'),
    );
    expect(found).toBeDefined();
    return found!;
  });
  expect(document.querySelector('.ant-select-item-option')).toHaveTextContent('(Lead)');
  await userEvent.click(option);
  expect(onChange).toHaveBeenCalledWith([{ type: 'Item' }, { type: 'Prospect' }]);
});
