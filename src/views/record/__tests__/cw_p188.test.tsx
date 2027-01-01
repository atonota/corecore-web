import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import type { ApiClient } from '@/api';
import { ThemeModeProvider } from '@/app';
import RecordRoute from '@/app/RecordRoute';
import { LanguageProvider } from '@/app/locale';

// CW-P188: the record menu runs a permitted module action from the server notice.
const META = {
  schema: {
    name: 'Note',
    module: 'Demo',
    sensitivity: 'standard',
    title_field: null,
    search_fields: '',
    sort_field: null,
    fields: [
      {
        fieldname: 'title',
        fieldtype: 'Data',
        label: 'Başlık',
        read_only: false,
        component: 'input',
        sensitivity: 'standard',
      },
    ],
  },
  meta_hash: 'h',
  perm_version: 'p',
  child_tables: {},
  catalog_version: 1,
  mobile_cache_allowed: false,
};
const ACTION = { name: 'approve', title: 'Onay iste', doctype: 'Note', placement: 'record' };
const notice = (allowed: boolean, closed = false) => ({
  version: 1,
  apps: [
    { name: 'notes', screens: [], tools: [], help_topics: [], actions: [{ ...ACTION, allowed }] },
  ],
  closed_apps: closed ? [{ name: 'notes' }] : [],
});

type Answer = { ok: true; body: unknown } | { ok: false; status: number };

/** Opens the record route. `notices` answers each manifest read; the last answer repeats. */
function openRecord(notices: unknown[], call: () => Promise<Answer> = async () => ok('done')) {
  const calls: unknown[] = [];
  const reads = { manifest: 0 };
  const requestDocument = vi.fn<ApiClient['requestDocument']>(async (request) => {
    const reply = (answer: Answer) =>
      answer.ok
        ? { ok: true as const, status: 200, etag: undefined, body: answer.body }
        : ({ ok: false, error: { kind: 'forbidden', status: answer.status } } as never);
    if (request.path.includes('get_doctype')) return reply(ok({ message: META }));
    if (request.path.endsWith('app_modules.get_manifest')) {
      reads.manifest += 1;
      return reply(ok({ message: notices.length > 1 ? notices.shift() : notices[0] }));
    }
    if (request.path.endsWith('app_modules.call')) {
      calls.push(request.body);
      return reply(await call());
    }
    return reply(ok({ data: { name: 'N 1', title: 'Not', docstatus: 0, modified: 'v1' } }));
  });
  const router = createMemoryRouter(
    [
      {
        path: '*',
        element: (
          <RecordRoute api={{ requestDocument }} module="demo" doctype="note" name="N%201" />
        ),
      },
    ],
    { initialEntries: ['/'] },
  );
  render(
    <LanguageProvider initialLanguage="tr">
      <ThemeModeProvider initialChoice="light">
        <RouterProvider router={router} />
      </ThemeModeProvider>
    </LanguageProvider>,
  );
  return { calls, reads, user: userEvent.setup() };
}
function ok(body: unknown): Answer {
  return { ok: true, body };
}

async function chooseByKeyboard(user: ReturnType<typeof userEvent.setup>) {
  const trigger = await screen.findByRole('button', { name: 'Diğer eylemler' });
  trigger.focus();
  await user.keyboard('{Enter}');
  const item = await screen.findByRole('menuitem', { name: 'Onay iste' });
  // The first item takes focus when the menu opens. Enter picks it (the menu reads `which`).
  await waitFor(() => expect(item).toHaveFocus());
  fireEvent.keyDown(item, { key: 'Enter', keyCode: 13, which: 13 });
  return { trigger, dialog: await screen.findByRole('dialog') };
}

describe('record menu module action (CW-P188)', () => {
  it('confirms with the keyboard, calls the fixed endpoint once and returns focus', async () => {
    const { calls, user } = openRecord([notice(true)]);
    const { trigger, dialog } = await chooseByKeyboard(user);
    expect(dialog).toHaveTextContent('Diğer eylemler');
    within(dialog).getByRole('button', { name: 'Onay iste' }).focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(calls).toEqual([
      { module: 'notes', action: 'approve', params: { doctype: 'Note', name: 'N 1' } },
    ]);
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it('cancels with Escape: nothing runs and focus returns to the menu', async () => {
    const { calls, user } = openRecord([notice(true)]);
    const { trigger } = await chooseByKeyboard(user);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(calls).toEqual([]);
  });

  it('a double press while the call runs sends one call', async () => {
    let finish: (answer: Answer) => void = () => undefined;
    const { calls, user } = openRecord(
      [notice(true)],
      () => new Promise<Answer>((resolve) => (finish = resolve)),
    );
    const { dialog } = await chooseByKeyboard(user);
    await user.dblClick(within(dialog).getByRole('button', { name: 'Onay iste' }));
    await user.click(within(dialog).getByRole('button', { name: /Onay iste/ }));
    await waitFor(() => expect(calls).toHaveLength(1));
    finish(ok('done'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(calls).toHaveLength(1);
  });

  it('a lost permission shows the error, removes the action and focuses the message', async () => {
    // List: allowed. Check before the call: refused. Read after the failure: refused.
    const { calls, user } = openRecord([notice(true), notice(false)]);
    const { dialog } = await chooseByKeyboard(user);
    await user.click(within(dialog).getByRole('button', { name: 'Onay iste' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Eylem çalışmadı. Yeniden deneyin.');
    expect(calls).toEqual([]);
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Diğer eylemler' })).toBeNull(),
    );
    await waitFor(() => expect(alert).toHaveFocus());
  });

  it('a server error keeps the record and reads the notice again', async () => {
    const { calls, user } = openRecord([notice(true)], async () => ({ ok: false, status: 500 }));
    const { dialog } = await chooseByKeyboard(user);
    await user.click(within(dialog).getByRole('button', { name: 'Onay iste' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('çalışmadı');
    expect(calls).toHaveLength(1);
    // The action is still permitted, so it comes back after the new read.
    expect(await screen.findByRole('button', { name: 'Diğer eylemler' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('N 1');
  });

  it('a closed module offers no action', async () => {
    const { reads } = openRecord([notice(true, true)]);
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    await waitFor(() => expect(reads.manifest).toBe(1));
    expect(screen.queryByRole('button', { name: 'Diğer eylemler' })).toBeNull();
  });
});
