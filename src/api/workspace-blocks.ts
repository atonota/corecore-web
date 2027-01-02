// Frappe applies tenant and record permissions to each native Workspace source.
import type { ApiClient, DocumentRequest, RequestOptions } from './client';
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

/** One editor.js block of a Workspace page. `data` is kept as is, so other block types survive a save. */
export interface LayoutBlock {
  id: string;
  type: string;
  /** Record name of a ready block; the block type for other blocks. */
  label: string;
  data: Record<string, unknown>;
  /** Set on a block added in this session. Frappe needs its widget row on save. */
  added?: ReadyBlock;
}

export interface WorkspaceLayout {
  public: boolean;
  blocks: LayoutBlock[];
}

/** Frappe's own Workspace editor endpoint. It checks the Workspace Manager role on the server. */
const SAVE_PAGE = '/api/method/frappe.desk.doctype.workspace.workspace.save_page';

const invalid = (): never => {
  throw new ApiError({ kind: 'invalid_response', status: 200 });
};
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const key = (block: Pick<ReadyBlock, 'kind' | 'name'>) => `${block.kind}\n${block.name}`;

function parseContent(content: unknown): LayoutBlock[] {
  if (typeof content !== 'string' || !content.trim()) return [];
  const rows: unknown = JSON.parse(content);
  if (!Array.isArray(rows)) return invalid();
  return rows.map((row) => {
    if (!isRecord(row) || typeof row.type !== 'string' || typeof row.id !== 'string') invalid();
    const data = isRecord(row.data) ? row.data : {};
    // A ready block shows its record name; a text block shows its plain text.
    const name = data[`${row.type}_name`] ?? data.text;
    const label = typeof name === 'string' ? name.replace(/<[^>]*>/g, '').trim() : '';
    return { id: row.id, type: row.type, data, label: label || row.type };
  });
}

/** A new ready block in Frappe's block format. The widget label is the record name. */
export function newLayoutBlock(block: ReadyBlock): LayoutBlock {
  const id = Math.random().toString(36).slice(2, 12);
  return {
    id,
    type: block.kind,
    label: block.name,
    data: { [`${block.kind}_name`]: block.name, col: 12 },
    added: block,
  };
}

function toBlock(kind: ReadyBlockKind, row: unknown, labelField: string | null): ReadyBlock {
  const record = typeof row === 'object' && row !== null ? (row as Record<string, unknown>) : {};
  const name = record.name;
  if (typeof name !== 'string' || name.length === 0) {
    throw new ApiError({ kind: 'invalid_response', status: 200 });
  }
  const label = labelField === null ? undefined : record[labelField];
  return { kind, name, label: typeof label === 'string' && label.trim() ? label : name };
}

export function createWorkspaceBlockClient(
  api: Pick<ApiClient, 'listDocuments'> & Partial<Pick<ApiClient, 'requestDocument'>>,
) {
  async function request(req: DocumentRequest): Promise<unknown> {
    if (!api.requestDocument) throw new ApiError({ kind: 'invalid_request', status: 0 });
    const response = await api.requestDocument(req);
    if (!response.ok) throw response.error;
    return response.body;
  }

  /** Reads one document; a missing record (or a missing DocType on older Frappe) returns `null`. */
  async function readDoc(doctype: string, name: string, options: RequestOptions) {
    const path = `/api/v2/document/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}`;
    try {
      const body = await request({ method: 'GET', path, signal: options.signal });
      return isRecord(body) && isRecord(body.data) ? body.data : invalid();
    } catch (error) {
      if (error instanceof ApiError && error.kind === 'not_found') return null;
      throw error;
    }
  }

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

  /** Lists the ready blocks the current user of this tenant site may add to a Workspace. */
  async function listPermitted(options: RequestOptions = {}): Promise<ReadyBlock[]> {
    const lists = await Promise.all(
      READY_BLOCK_SOURCES.map((source) => readSource(source, options)),
    );
    return lists.flat();
  }

  return {
    listPermitted,

    /** Reads the block order. A standard Workspace keeps the site's order in `Custom Workspace`. */
    async readLayout(workspace: string, options: RequestOptions = {}): Promise<WorkspaceLayout> {
      const base = await readDoc('Workspace', workspace, options);
      if (!base) throw new ApiError({ kind: 'not_found', status: 404 });
      const custom = await readDoc('Custom Workspace', workspace, options);
      const content =
        typeof custom?.content === 'string' && custom.content ? custom.content : base.content;
      return { public: base.public === 1 || base.public === true, blocks: parseContent(content) };
    },

    /** Saves the order with `save_page`. An added block must still be permitted for this user. */
    async saveLayout(workspace: string, layout: WorkspaceLayout, options: RequestOptions = {}) {
      const added = layout.blocks.flatMap((block) => (block.added ? [block.added] : []));
      if (added.length) {
        const permitted = new Set((await listPermitted(options)).map(key));
        if (added.some((block) => !permitted.has(key(block)))) {
          throw new ApiError({ kind: 'forbidden', status: 403 });
        }
      }
      const widgets: Record<string, Record<string, string>[]> = {};
      for (const block of added) {
        (widgets[block.kind] ??= []).push({
          [`${block.kind}_name`]: block.name,
          label: block.name,
        });
      }
      const blocks = layout.blocks.map(({ id, type, data }) => ({ id, type, data }));
      await request({
        method: 'POST',
        path: SAVE_PAGE,
        body: {
          name: workspace,
          public: layout.public ? 1 : 0,
          new_widgets: JSON.stringify(widgets),
          blocks: JSON.stringify(blocks),
        },
        signal: options.signal,
      });
    },
  };
}

export type WorkspaceBlockClient = ReturnType<typeof createWorkspaceBlockClient>;
