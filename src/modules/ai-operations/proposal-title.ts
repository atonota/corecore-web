import type { MessageKey } from '@/app/locale';
import type { DisplayNameReader } from '@/shell/display-names';

import type { Proposal } from '../contracts';

/** The fixed English sentences of the server's record tools, and the label of each action. */
const TEMPLATES: Partial<
  Record<Proposal['preview']['action'], { verb: string; label: MessageKey }>
> = {
  create: { verb: 'Create a new', label: 'modules.common.create' },
  update: { verb: 'Update', label: 'modules.common.write' },
  submit: { verb: 'Submit', label: 'modules.common.submit' },
  cancel: { verb: 'Cancel', label: 'modules.common.cancel' },
  delete: { verb: 'Delete', label: 'modules.common.delete' },
};

/**
 * Title of a proposal in the open language, for example `Quota X: Edit`.
 * People approve what they read here. So the server's summary is replaced only if it says exactly
 * what the action and the target of the proposal say. Every other summary stays as sent.
 */
export function proposalTitle(
  { target_doctype: type, target_name: name, preview }: Proposal,
  names: Pick<DisplayNameReader, 'doctype' | 'record'>,
  m: (key: MessageKey) => string,
): string {
  const template = TEMPLATES[preview.action];
  // A new record has no name yet, and the server does not write one.
  const target = preview.action === 'create' ? undefined : name;
  if (!template || !type || (preview.action !== 'create' && !target)) return preview.summary;
  if (preview.summary !== [template.verb, type, target].filter(Boolean).join(' '))
    return preview.summary;
  const shown = [names.doctype(type), target && names.record(type, target)];
  return `${shown.filter(Boolean).join(' ')}: ${m(template.label)}`;
}
