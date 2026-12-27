import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { createElement, useState } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useMessage } from '@/app/locale';
import { Root } from '@/app/Root';
import { createPlatformSession } from '@/auth';
import { countGraphemes } from '@/components/controls/text-count';
import { SAMPLE_CSRF_TOKEN } from '@/mocks/fixtures';
import { resetMockState } from '@/mocks/handlers';
import { mockServer } from '@/mocks/node';
import { applyMockScenario } from '@/mocks/scenarios';

import { enGB, type MessageKey } from './en-GB';
import { MESSAGE_METADATA } from './metadata';

const SITE = 'https://kiraci.example.test';
const SESSION_URL = `${SITE}/api/method/platform_core.api.translation.get_session`;
const SAVE_DRAFT_URL = `${SITE}/api/method/platform_core.api.translation.save_draft`;

function createTestSession(path = '/?translate=on') {
  window.history.replaceState({}, '', path);
  return createPlatformSession({
    env: { VITE_SITE_URL: SITE },
    origin: SITE,
    document,
    navigate: vi.fn(),
    currentPath: () => window.location.pathname + window.location.search,
    csrfToken: SAMPLE_CSRF_TOKEN,
  });
}

/** Product surface calling `useMessage()` directly inside the real `Root` tree. */
function SampleTranslatorSurface() {
  const m = useMessage();
  const [clicks, setClicks] = useState(0);
  return createElement(
    'main',
    null,
    createElement('h1', null, m('tourDemo.title')),
    createElement('p', null, m('tourDemo.step.intro.body')),
    createElement(
      'button',
      {
        type: 'button',
        'data-testid': 'save-action',
        onClick: () => setClicks((n) => n + 1),
      },
      m('tourDemo.form.save'),
    ),
    createElement('output', { 'data-testid': 'normal-clicks' }, String(clicks)),
  );
}

beforeAll(() => mockServer.listen({ onUnhandledFrame: 'error' }));

beforeEach(() => {
  window.sessionStorage.clear();
  window.history.replaceState({}, '', '/');
});

afterEach(() => {
  cleanup();
  mockServer.resetHandlers();
  resetMockState();
  window.sessionStorage.clear();
  window.history.replaceState({}, '', '/');
});

afterAll(() => mockServer.close());

describe('CW-P21 in-context translation editing mode', () => {
  it('CW-P21-A: server denies non-translator users on ?translate=on and mode stays closed', async () => {
    const user = userEvent.setup();
    let sessionChecks = 0;
    mockServer.use(
      http.get(SESSION_URL, () => {
        sessionChecks += 1;
        return HttpResponse.json({ exc_type: 'PermissionError' }, { status: 403 });
      }),
    );

    render(
      createElement(
        Root,
        { session: createTestSession('/?translate=on'), engines: false },
        createElement(SampleTranslatorSurface),
      ),
    );

    const button = await screen.findByRole('button', { name: 'Kaydet' });
    await waitFor(() => expect(sessionChecks).toBeGreaterThan(0));

    expect(document.querySelectorAll('[data-message-key]')).toHaveLength(0);
    expect(document.documentElement.getAttribute('data-translate-mode')).toBeNull();

    await user.click(button);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('normal-clicks')).toHaveTextContent('1');
  });

  it('CW-P21-B: translator edits a button message, sends a draft to the server and updates the screen immediately', async () => {
    const user = userEvent.setup();
    applyMockScenario('rol-translator');

    const sentDrafts: Record<string, unknown>[] = [];
    const sentCsrf: (string | null)[] = [];
    mockServer.use(
      http.post(SAVE_DRAFT_URL, async ({ request }) => {
        sentCsrf.push(request.headers.get('X-Frappe-CSRF-Token'));
        const body = (await request.json()) as Record<string, unknown>;
        sentDrafts.push(body);
        return HttpResponse.json({
          message: {
            key: body['key'],
            language: body['language'],
            source_text: body['source_text'],
            translated_text: body['translated_text'],
            status: 'draft',
            context: body['context'] ?? null,
          },
        });
      }),
    );

    render(
      createElement(
        Root,
        { session: createTestSession('/?translate=on'), engines: false },
        createElement(SampleTranslatorSurface),
      ),
    );

    await waitFor(() => {
      expect(document.querySelector('[data-message-key="tourDemo.form.save"]')).not.toBeNull();
    });

    const heading = screen.getByRole('heading', { level: 1, name: 'Tur denemesi' });
    expect(heading).toHaveAttribute('data-message-key', 'tourDemo.title');

    const saveButton = screen.getByRole('button', { name: 'Kaydet' });
    expect(saveButton).toHaveAttribute('data-message-key', 'tourDemo.form.save');

    await user.click(saveButton);
    // Clicking in translate mode opens the editor sheet instead of triggering the underlying button action.
    expect(screen.getByTestId('normal-clicks')).toHaveTextContent('0');

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByTestId('translate-key')).toHaveTextContent('tourDemo.form.save');
    expect(within(dialog).getByTestId('translate-source')).toHaveTextContent('Save');
    expect(
      within(dialog).getByTestId('translate-context').textContent?.trim().length,
    ).toBeGreaterThan(10);
    expect(within(dialog).getByTestId('translate-limit')).toHaveTextContent(/\/\s*20\b/);

    const textbox = within(dialog).getByRole('textbox');
    expect(textbox).toHaveValue('Kaydet');

    await user.clear(textbox);
    await user.type(textbox, 'Kaydı sakla');
    await user.click(within(dialog).getByRole('button', { name: 'Taslağı kaydet' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sentCsrf).toEqual([SAMPLE_CSRF_TOKEN]);
    expect(sentDrafts).toEqual([
      expect.objectContaining({
        key: 'tourDemo.form.save',
        language: 'tr-TR',
        source_text: 'Save',
        translated_text: 'Kaydı sakla',
        status: 'draft',
      }),
    ]);

    expect(screen.getByRole('button', { name: 'Kaydı sakla' })).toHaveAttribute(
      'data-message-key',
      'tourDemo.form.save',
    );
  });

  it('CW-P21-C: text exceeding the character limit shows a warning and does not save', async () => {
    const user = userEvent.setup();
    applyMockScenario('rol-translator');

    let saveCalls = 0;
    mockServer.use(
      http.post(SAVE_DRAFT_URL, () => {
        saveCalls += 1;
        return HttpResponse.json({ message: {} });
      }),
    );

    render(
      createElement(
        Root,
        { session: createTestSession('/?translate=on'), engines: false },
        createElement(SampleTranslatorSurface),
      ),
    );

    const saveButton = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('[data-message-key="tourDemo.form.save"]');
      expect(el).not.toBeNull();
      return el!;
    });

    await user.click(saveButton);
    const dialog = await screen.findByRole('dialog');
    const textbox = within(dialog).getByRole('textbox');

    await user.clear(textbox);
    await user.type(textbox, 'Bu düğme metni yirmi karakter sınırını aşıyor');

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toBeVisible();

    await user.click(within(dialog).getByRole('button', { name: 'Taslağı kaydet' }));

    expect(saveCalls).toBe(0);
    expect(screen.getByRole('dialog')).toBeVisible();
    expect(within(dialog).getByRole('alert')).toBeVisible();
    expect(saveButton).toHaveTextContent('Kaydet');
  });

  it('counts perceived characters (grapheme clusters) rather than UTF-16 code units', async () => {
    const user = userEvent.setup();
    applyMockScenario('rol-translator');

    render(
      createElement(
        Root,
        { session: createTestSession('/?translate=on'), engines: false },
        createElement(SampleTranslatorSurface),
      ),
    );

    const saveButton = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('[data-message-key="tourDemo.form.save"]');
      expect(el).not.toBeNull();
      return el!;
    });

    await user.click(saveButton);
    const dialog = await screen.findByRole('dialog');
    const textbox = within(dialog).getByRole('textbox');

    // Family emoji is 8 UTF-16 code units, 1 perceived character. 19 ASCII letters + 1 emoji = 20 characters (within limit 20).
    const twentyGraphemes = `${'a'.repeat(19)}👩‍👩‍👧`;
    expect(twentyGraphemes.length).toBeGreaterThan(20);

    await user.clear(textbox);
    await user.type(textbox, twentyGraphemes);

    expect(within(dialog).queryByRole('alert')).toBeNull();
    expect(within(dialog).getByTestId('translate-limit')).toHaveTextContent('20 / 20');
  });

  it('defines a context note and valid character budget for every catalogue key', () => {
    for (const key of Object.keys(enGB) as MessageKey[]) {
      const entry = MESSAGE_METADATA[key];
      expect(entry, key).toBeDefined();
      expect(entry.context.trim().length, `${key} context`).toBeGreaterThan(10);
      expect(Number.isInteger(entry.maxLength), `${key} integer maxLength`).toBe(true);
      expect(entry.maxLength, `${key} fits source`).toBeGreaterThanOrEqual(
        countGraphemes(enGB[key], 'en-GB'),
      );
    }
  });
});
