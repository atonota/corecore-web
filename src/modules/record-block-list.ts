import type { ComponentType } from 'react';

import type { MessageKey } from '@/app/locale';

/**
 * A module's own block on an open record screen (CW-P161).
 * Blocks are listed in code (`record-block-list.ts`). `load` imports a chunk of this bundle;
 * the server never sends code. The block's chunk downloads only when a matching record opens.
 */
export interface RecordBlockRegistration {
  /** A repeated id draws the block once. `label` names the block's region. */
  id: string;
  doctype: string;
  label: MessageKey;
  /** DocType names that must all be readable, as in the menu (G-94). The menu must ask for them. */
  requires?: readonly string[];
  load: () => Promise<{ default: ComponentType<RecordBlockProps> }>;
}

export interface RecordBlockProps {
  doctype: string;
  name: string;
}

/** Permitted blocks of a record type, each id once. Without shell access only open blocks pass. */
export function recordBlocksFor(
  doctype: string,
  readable: ReadonlySet<string> | null,
  registrations: readonly RecordBlockRegistration[],
): RecordBlockRegistration[] {
  const seen = new Set<string>();
  return registrations.filter((block) => {
    if (block.doctype !== doctype || seen.has(block.id)) return false;
    const allowed = (block.requires ?? []).every((d) => readable?.has(d) ?? false);
    if (allowed) seen.add(block.id);
    return allowed;
  });
}

/** Module blocks on open record screens (CW-P161). One line per block. */
export const recordBlockRegistrations: readonly RecordBlockRegistration[] = [
  {
    // Same gate as the customization page (`registry.ts`).
    id: 'customization.workspace',
    doctype: 'Workspace',
    label: 'modules.recordBlocks.customization.title',
    requires: ['Custom Field', 'Workspace'],
    load: () => import('./customization/WorkspaceBlock'),
  },
];
