// Ready-block catalogue of a Frappe Workspace (CW-P184).
//
// Frappe stays the only data owner. Each ready block is a record of a native DocType that the
// Workspace editor already offers. The list goes through the shared SDK (`listDocuments`, Frappe
// API v2), so Frappe's own role, record and permission-query checks decide what a user sees.
// A block type the user may not read gives no blocks. No other error is hidden.
import type { ApiClient, RequestOptions } from './client';
import { ApiError } from './errors';

export type ReadyBlockKind = 'chart' | 'number_card' | 'custom_block';

export interface ReadyBlock {
  kind: ReadyBlockKind;
  /** Frappe record name. A Workspace stores this name in its block list. */
  name: string;
  /** Display text. Falls back to the record name. */
  label: string;
}

interface BlockSource {
  kind: ReadyBlockKind;
  doctype: string;
  labelField: string | null;
}

/** Native DocTypes behind the Workspace block types, in the editor's order. */
export const READY_BLOCK_SOURCES: readonly BlockSource[] = [
  { kind: 'chart', doctype: 'Dashboard Chart', labelField: 'chart_name' },
  { kind: 'number_card', doctype: 'Number Card', labelField: 'label' },
  { kind: 'custom_block', doctype: 'Custom HTML Block', labelField: null },
];

const PAGE_SIZE = 100;
const MAX_PAGES = 10;

function toBlock(kind: ReadyBlockKind, row: unknown, labelField: string | null): ReadyBlock {
  const record = typeof row === 'object' && row !== null ? (row as Record<string, unknown>) : {};
  const name = record.name;
  if (typeof name !== 'string' || name.length === 0) {
    throw new ApiError({ kind: 'invalid_response', status: 200 });
  }
  const label = labelField === null ? undefined : record[labelField];
  return { kind, name, label: typeof label === 'string' && label.trim() ? label : name };
}

export function createWorkspaceBlockClient(api: Pick<ApiClient, 'listDocuments'>) {
  async function readSource(source: BlockSource, options: RequestOptions): Promise<ReadyBlock[]> {
    const fields = source.labelField === null ? ['name'] : ['name', source.labelField];
    const blocks: ReadyBlock[] = [];
    for (let page = 0; page < MAX_PAGES; page += 1) {
      let result;
      try {
        result = await api.listDocuments(
          source.doctype,
          { fields, orderBy: 'name asc', start: page * PAGE_SIZE, limit: PAGE_SIZE },
          options,
        );
      } catch (error) {
        // Only a definite denial means "not permitted". An unsure 403 may be an ended session.
        if (error instanceof ApiError && error.kind === 'forbidden' && !error.needsSessionCheck) {
          return [];
        }
        throw error;
      }
      for (const row of result.data) blocks.push(toBlock(source.kind, row, source.labelField));
      if (!result.hasNextPage) break;
    }
    return blocks;
  }

  return {
    /** Lists the ready blocks the current user of this tenant site may add to a Workspace. */
    async listPermitted(options: RequestOptions = {}): Promise<ReadyBlock[]> {
      const lists = await Promise.all(
        READY_BLOCK_SOURCES.map((source) => readSource(source, options)),
      );
      return lists.flat();
    },
  };
}

export type WorkspaceBlockClient = ReturnType<typeof createWorkspaceBlockClient>;
