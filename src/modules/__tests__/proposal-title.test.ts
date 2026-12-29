import { expect, it } from 'vitest';

import { proposalTitle } from '../ai-operations/proposal-title';
import type { Proposal } from '../contracts';

const names = {
  doctype: (name: string) => (name === 'PLT Quota' ? 'Kota' : name),
  record: (type: string, name: string) =>
    type === 'DocType' && name === 'PLT Quota' ? 'Kota' : name,
};
const m = (key: string) => key.replace('modules.common.', '');

function title(
  action: Proposal['preview']['action'],
  summary: string,
  type: string | undefined = 'PLT Quota',
  name: string | undefined = 'X',
) {
  return proposalTitle(
    { target_doctype: type, target_name: name, preview: { action, summary, changes: [] } } as never,
    names,
    m,
  );
}

it.each([
  ['update', 'Update PLT Quota X', 'Kota X: write'],
  ['submit', 'Submit PLT Quota X', 'Kota X: submit'],
  ['cancel', 'Cancel PLT Quota X', 'Kota X: cancel'],
  ['delete', 'Delete PLT Quota X', 'Kota X: delete'],
  ['create', 'Create a new PLT Quota', 'Kota: create'],
] as const)('names the type and the action of the %s summary', (action, summary, expected) => {
  expect(title(action, summary)).toBe(expected);
});

it('names a record that is a record type itself', () => {
  expect(title('delete', 'Delete DocType PLT Quota', 'DocType', 'PLT Quota')).toBe(
    'DocType Kota: delete',
  );
});

it.each([
  // The action, the type, the name or the wording differs from the target of the proposal.
  ['delete', 'Update PLT Quota X'],
  ['update', 'Update PLT Quota Y'],
  ['update', 'Update PLT Plan X'],
  ['update', 'Update PLT Quota X and more'],
  ['update', 'update PLT Quota X'],
  ['create', 'Create a new PLT Quota X'],
  ['admin', 'Give role X to PLT Quota'],
  ['app_tool', 'Update PLT Quota X'],
] as const)('keeps every other summary as sent: %s, %s', (action, summary) => {
  expect(title(action, summary)).toBe(summary);
});

it('keeps the summary when the proposal has no target', () => {
  const proposal = {
    target_doctype: undefined,
    target_name: undefined,
    preview: { action: 'update', summary: 'Update undefined undefined', changes: [] },
  };
  expect(proposalTitle(proposal as never, names, m)).toBe('Update undefined undefined');
});
