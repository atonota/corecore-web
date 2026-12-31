import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ApiClient } from '@/api';
import { LanguageProvider } from '@/app/locale';
import type * as BlockList from '@/modules/record-block-list';
import { recordBlockRegistrations } from '@/modules/record-block-list';
import { ShellAccessContext } from '@/shell/access';
import { requiredDocTypes } from '@/shell/nav';
import type * as RecordModule from '@/views/record';
import type { RecordViewProps } from '@/views/record';

// CW-P161: a module adds its own block to the open record screen.
const list = vi.hoisted(() => ({ extra: [] as BlockList.RecordBlockRegistration[] }));
vi.mock('@/modules/record-block-list', async (importOriginal) => {
  const real = await importOriginal<typeof BlockList>();
  return {
    ...real,
    get recordBlockRegistrations() {
      return [...real.recordBlockRegistrations, ...list.extra];
    },
  };
});
vi.mock('@/views/record', async (importOriginal) => ({
  ...(await importOriginal<typeof RecordModule>()),
  RecordView: (props: RecordViewProps) => (
    <div>
      <p>{`form:${props.doctype}`}</p>
      {props.blocks}
    </div>
  ),
}));
const { default: RecordRoute } = await import('@/app/RecordRoute');

const api = { requestDocument: vi.fn() } as unknown as Pick<ApiClient, 'requestDocument'>;
const block = (id: string, load: BlockList.RecordBlockRegistration['load']) => ({
  id,
  doctype: 'Workspace',
  label: 'modules.recordBlocks.failed' as const,
  load,
});
const LINK = { name: 'Özelleştirme sayfasını açın' };

function open(readable: readonly string[], doctype = 'workspace') {
  return render(
    <MemoryRouter>
      <LanguageProvider initialLanguage="tr">
        <ShellAccessContext.Provider value={{ ready: true, readable: new Set(readable) }}>
          <RecordRoute api={api} module="desk" doctype={doctype} name="Satis" />
        </ShellAccessContext.Provider>
      </LanguageProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  list.extra = [];
});

describe('CW-P161 record blocks', () => {
  it('shows the permitted module block once on the open record', async () => {
    list.extra = [block('customization.workspace', async () => ({ default: () => <p>copy</p> }))];
    open(['Workspace', 'Custom Field']);
    expect(await screen.findByRole('link', LINK)).toHaveAttribute(
      'href',
      '/administration/customization',
    );
    expect(screen.getByText('form:Workspace')).toBeInTheDocument();
    expect(screen.getAllByRole('region', { name: 'Özelleştirme' })).toHaveLength(1);
    expect(screen.queryByText('copy')).toBeNull();
  });

  it('asks the server about every type a block requires, as the menu does', () => {
    const types = recordBlockRegistrations.flatMap((b) => b.requires ?? []);
    expect(types.length).toBeGreaterThan(0);
    expect(types.filter((d) => !requiredDocTypes.includes(d))).toEqual([]);
  });

  it('hides the block without permission and on other record types', async () => {
    open(['Workspace']);
    expect(await screen.findByText('form:Workspace')).toBeInTheDocument();
    expect(screen.queryByRole('region')).toBeNull();
    open(['Workspace', 'Custom Field'], 'user');
    expect(await screen.findByText('form:User')).toBeInTheDocument();
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('keeps the record page working when a block provider is down', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const broken = () => {
      throw new Error('render failed');
    };
    list.extra = [
      block('broken.load', () => Promise.reject(new Error('provider down'))),
      block('broken.render', async () => ({ default: broken })),
    ];
    open(['Workspace', 'Custom Field']);
    expect(await screen.findByRole('link', LINK)).toBeInTheDocument();
    expect(await screen.findAllByText('Bu bölüm şu an yüklenemedi.')).toHaveLength(2);
    expect(screen.getByText('form:Workspace')).toBeInTheDocument();
  });
});
