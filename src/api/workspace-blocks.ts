// Frappe applies tenant and record permissions to each native Workspace source.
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
    const names = new Set<string>();
    for (;;) {
      let result;
      try {
        result = await api.listDocuments(
          source.doctype,
          { fields, orderBy: 'name asc', start: blocks.length, limit: PAGE_SIZE },
          options,
        );
      } catch (error) {
        // Only a definite denial means "not permitted". An unsure 403 may be an ended session.
        if (error instanceof ApiError && error.kind === 'forbidden' && !error.needsSessionCheck) {
          return [];
        }
        throw error;
      }
      if (result.hasNextPage && !result.data.length) {
        throw new ApiError({ kind: 'invalid_response', status: 200 });
      }
      for (const row of result.data) {
        const block = toBlock(source.kind, row, source.labelField);
        if (names.has(block.name)) throw new ApiError({ kind: 'invalid_response', status: 200 });
        names.add(block.name);
        blocks.push(block);
      }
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
