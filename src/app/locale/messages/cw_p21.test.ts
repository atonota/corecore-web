import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { List } from '@phosphor-icons/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { createElement, useEffect, useState } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useMessage } from '@/app/locale';
import { Root } from '@/app/Root';
import { createPlatformSession } from '@/auth';
import { Switch } from '@/components/controls/ChoiceControls';
import { Dropdown } from '@/components/controls/Dropdown';
import { countGraphemes } from '@/components/controls/text-count';
import { SAMPLE_CSRF_TOKEN, sampleBootstrap } from '@/mocks/fixtures';
import { resetMockState } from '@/mocks/handlers';
import { sampleTranslationMetadata } from '@/mocks/translation-metadata';
import { mockServer } from '@/mocks/node';
import { FlyoutItem } from '@/shell/sidebar/FlyoutItem';
import { Sidebar } from '@/shell/sidebar/Sidebar';
import { BottomSheet } from '@/components/controls';
import { MemoryRouter } from 'react-router-dom';
import { applyMockScenario } from '@/mocks/scenarios';

import { demoEnGB } from './demo-en-GB';
import { enGB, type MessageKey } from './en-GB';
import { clearServerBundles } from './remote-catalog';
import { loadTranslationSession } from './translation-client';
import { defaultMetadata } from './metadata';
import runtimeSource from './TranslateModeRuntime.tsx?raw';
import { tr } from './tr';

const SITE = 'https://kiraci.example.test';
const SESSION_URL = `${SITE}/api/method/platform_core.api.translation.get_session`;
const SAVE_DRAFT_URL = `${SITE}/api/method/platform_core.api.translation.save_draft`;

function createTestSession(path = '/?translate=on', site = SITE) {
  window.history.replaceState({}, '', path);
  return createPlatformSession({
    env: { VITE_SITE_URL: site },
    origin: site,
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
    createElement('h1', null, m('shell.languageDemo.title')),
    createElement('p', null, m('shell.languageDemo.intro')),
    createElement(
      'p',
      { className: 'tour-announce', role: 'status', 'data-testid': 'sr-only-announce' },
      m('shell.languageDemo.subject'),
    ),
    createElement(
      'section',
      { 'aria-label': m('shell.languageDemo.form'), 'data-testid': 'labeled-region' },
      createElement('span', { 'data-testid': 'non-catalog-copy' }, '1 / 3'),
    ),
    createElement(
      'button',
      {
        type: 'button',
        'data-testid': 'save-action',
        onClick: () => setClicks((n) => n + 1),
      },
      m('shell.header.filter'),
    ),
    createElement('label', { htmlFor: 'sample-switch' }, 'Sample switch'),
    createElement(Switch, { id: 'sample-switch', checked: false }),
    createElement(Dropdown, {
      label: 'Menu',
      style: 'searchable',
      items: [{ key: 'alpha', label: 'Alpha' }],
      onSelect: () => undefined,
    }),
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
  clearServerBundles();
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

    const button = await screen.findByRole('button', { name: 'Filtre' });
    await waitFor(() => expect(sessionChecks).toBeGreaterThan(0), { timeout: 5_000 });

    expect(document.querySelectorAll('[data-message-key]')).toHaveLength(0);
    expect(document.documentElement.getAttribute('data-translate-mode')).toBeNull();

    await user.click(button);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('normal-clicks')).toHaveTextContent('1');
  });

  it('requires explicit translator permission even for a successful response', async () => {
    mockServer.use(http.get(SESSION_URL, () => HttpResponse.json({ message: {} })));
    const result = await loadTranslationSession(createTestSession().api, 'tr-TR');
    expect(result.authorized).toBe(false);
  });

  it('clears drafts and the open editor while a second tenant checks the same user', async () => {
    const first = createTestSession();
    const second = createTestSession('/?translate=on', 'https://second.example.test');
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    const check = vi.fn(async () => {
      await pending;
      return HttpResponse.json({ message: { authorized: false } });
    });
    mockServer.use(
      http.get(SESSION_URL, () =>
        HttpResponse.json({
          message: { authorized: true, drafts: { 'shell.header.filter': 'Özel taslak' } },
        }),
      ),
      http.get(SESSION_URL.replace(SITE, second.config.siteUrl), check),
    );
    const page = (session: typeof first) =>
      createElement(Root, { session, engines: false }, createElement(SampleTranslatorSurface));
    const view = render(page(first));
    await userEvent.click(
      await screen.findByRole('button', { name: 'Özel taslak' }, { timeout: 5000 }),
    );
    expect(await screen.findByRole('dialog')).toBeVisible();
    try {
      view.rerender(page({ ...second, auth: first.auth }));
      await waitFor(() => expect(check).toHaveBeenCalled());
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.getByTestId('save-action')).not.toHaveTextContent('Özel taslak');
      expect(document.querySelector('[data-message-key]')).toBeNull();
    } finally {
      release();
    }
  });

  it.each([false, true])('opens the server label with tenant override %s', async (override) => {
    applyMockScenario('rol-translator');
    const key = 'shell.header.filter';
    const label = override ? 'Kiracı filtresi' : 'Sunucu filtresi';
    mockServer.use(
      http.get('*/api/method/platform_core.api.shell.get_bootstrap', () =>
        HttpResponse.json({
          message: {
            ...sampleBootstrap,
            user: { ...sampleBootstrap.user, language: 'tr' },
            message_catalog: true,
            terms: {
              language: 'tr',
              version: 'a'.repeat(64),
              overrides: override
                ? [{ source_text: key, context: null, translated_text: label }]
                : [],
            },
          },
        }),
      ),
      http.get('*/api/method/platform_core.api.shell.get_message_catalog', ({ request }) =>
        HttpResponse.json(
          {
            message: {
              locale: new URL(request.url).searchParams.get('locale'),
              version: '1',
              messages: { [key]: 'Sunucu filtresi' },
            },
          },
          { headers: { ETag: '"tr-v1"' } },
        ),
      ),
    );
    render(
      createElement(
        Root,
        { session: createTestSession(), engines: false },
        createElement(SampleTranslatorSurface),
      ),
    );
    const button = await screen.findByRole('button', { name: label }, { timeout: 5000 });
    await waitFor(() => expect(button).toHaveAttribute('data-message-key', key));
    await userEvent.click(button);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByTestId('translate-source')).toHaveTextContent('Filter');
    expect(within(dialog).getByRole('textbox')).toHaveValue(label);
  });

  it('CW-P21-B: translator edits a button message, sends a draft to the server and updates the screen immediately', async () => {
    const user = userEvent.setup();
    applyMockScenario('rol-translator');

    const sentDrafts: Record<string, unknown>[] = [];
    const sentCsrf: (string | null)[] = [];
    let releaseSave!: () => void;
    const saveGate = new Promise<void>((resolve) => {
      releaseSave = resolve;
    });

    mockServer.use(
      http.post(SAVE_DRAFT_URL, async ({ request }) => {
        sentCsrf.push(request.headers.get('X-Frappe-CSRF-Token'));
        const body = (await request.json()) as Record<string, unknown>;
        sentDrafts.push(body);
        await saveGate;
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

    await waitFor(
      () => {
        expect(document.querySelector('[data-message-key="shell.header.filter"]')).not.toBeNull();
      },
      { timeout: 5_000 },
    );

    // Visually hidden screen-reader announcement nodes are cleaned of Plane 14 markers without entering tab order.
    const srOnly = screen.getByTestId('sr-only-announce');
    expect(srOnly).toHaveTextContent('Konu');
    expect(srOnly).not.toHaveAttribute('data-message-key');
    expect(srOnly).not.toHaveAttribute('tabindex');

    const heading = screen.getByRole('heading', { level: 1, name: 'Dil denemesi' });
    expect(heading).toHaveAttribute('data-message-key', 'shell.languageDemo.title');
    expect(heading).toHaveAttribute('tabindex', '0');

    const saveButton = screen.getByRole('button', { name: 'Filtre' });
    expect(saveButton).toHaveAttribute('data-message-key', 'shell.header.filter');

    await user.click(saveButton);
    // Clicking in translate mode opens the editor sheet instead of triggering the underlying button action.
    expect(screen.getByTestId('normal-clicks')).toHaveTextContent('0');

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByTestId('translate-key')).toHaveTextContent('shell.header.filter');
    expect(within(dialog).getByTestId('translate-source')).toHaveTextContent('Filter');
    expect(
      within(dialog).getByTestId('translate-context').textContent?.trim().length,
    ).toBeGreaterThan(10);
    expect(within(dialog).getByTestId('translate-limit')).toHaveTextContent(/\/\s*20\b/);

    const textbox = within(dialog).getByRole('textbox');
    expect(textbox).toHaveValue('Filtre');

    // Programmatic guidance connects source text, context note and limit wrapper (with unit label) to the textarea.
    const describedByIds = (textbox.getAttribute('aria-describedby') ?? '').split(/\s+/);
    expect(describedByIds).toContain(within(dialog).getByTestId('translate-source').id);
    expect(describedByIds).toContain(within(dialog).getByTestId('translate-context').id);
    expect(describedByIds).toContain(
      within(dialog).getByTestId('translate-limit').parentElement?.id,
    );

    await user.clear(textbox);
    await user.type(textbox, 'Kaydı sakla');
    const submitBtn = within(dialog).getByRole('button', { name: 'Taslağı kaydet' });
    await user.click(submitBtn);

    // While the network request is in flight, both the primary button and textarea lock against concurrent edits.
    await waitFor(() => expect(submitBtn).toBeDisabled());
    expect(textbox).toBeDisabled();
    releaseSave();

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sentCsrf).toEqual([SAMPLE_CSRF_TOKEN]);
    expect(sentDrafts).toEqual([
      expect.objectContaining({
        key: 'shell.header.filter',
        language: 'tr-TR',
        source_text: 'Filter',
        translated_text: 'Kaydı sakla',
        status: 'draft',
      }),
    ]);

    expect(screen.getByRole('button', { name: 'Kaydı sakla' })).toHaveAttribute(
      'data-message-key',
      'shell.header.filter',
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

    const saveButton = await waitFor(
      () => {
        const el = document.querySelector<HTMLElement>('[data-message-key="shell.header.filter"]');
        expect(el).not.toBeNull();
        return el!;
      },
      { timeout: 5_000 },
    );

    await user.click(saveButton);
    const dialog = await screen.findByRole('dialog');
    const textbox = within(dialog).getByRole('textbox');

    await user.clear(textbox);
    await user.type(textbox, 'Bu düğme metni yirmi karakter sınırını aşıyor');

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toBeVisible();
    expect(textbox).toHaveAttribute('aria-invalid', 'true');
    const initialAlertText = alert.textContent;
    await user.type(textbox, '!');
    // Alert message stays stable across subsequent keystrokes so assertive live regions do not re-interrupt.
    expect(alert.textContent).toBe(initialAlertText);

    await user.click(within(dialog).getByRole('button', { name: 'Taslağı kaydet' }));

    expect(saveCalls).toBe(0);
    expect(screen.getByRole('dialog')).toBeVisible();
    expect(within(dialog).getByRole('alert')).toBeVisible();
    expect(saveButton).toHaveTextContent('Filtre');
  });

  it('supports keyboard editing, multi-state Switch sibling keys, IME Escape guard, container aria-labels and cancelled in-flight saves', async () => {
    const user = userEvent.setup();
    applyMockScenario('rol-translator');

    render(
      createElement(
        Root,
        { session: createTestSession('/?translate=on'), engines: true },
        createElement(SampleTranslatorSurface),
      ),
    );

    const heading = await waitFor(
      () => {
        const el = document.querySelector<HTMLElement>(
          '[data-message-key="shell.languageDemo.title"]',
        );
        expect(el).not.toBeNull();
        return el!;
      },
      { timeout: 5_000 },
    );

    // Clicking non-catalogue child text inside an `aria-label` container does not hijack into the container key,
    // while focusing the container via keyboard and pressing Enter opens its `aria-label` translation.
    await user.click(screen.getByTestId('non-catalog-copy'));
    expect(screen.queryByRole('dialog')).toBeNull();

    const labeledRegion = screen.getByTestId('labeled-region');
    labeledRegion.focus();
    await user.keyboard('{Enter}');
    let dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByTestId('translate-key')).toHaveTextContent(
      'shell.languageDemo.form',
    );
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(labeledRegion).toHaveFocus();

    // Keyboard activation on non-interactive heading (`<h1>`), IME composition Escape guard, and focus return.
    heading.focus();
    expect(heading).toHaveFocus();
    await user.keyboard('{Enter}');
    dialog = await screen.findByRole('dialog');
    const headingInput = within(dialog).getByRole('textbox');
    await user.type(headingInput, '!');

    // Escape during active IME composition (`isComposing` or Safari `keyCode: 229`) must not close the editor.
    fireEvent.keyDown(headingInput, { key: 'Escape', isComposing: true });
    fireEvent.keyDown(headingInput, { key: 'Escape', keyCode: 229 });
    expect(screen.getByRole('dialog')).toBeVisible();
    expect(headingInput).toHaveValue('Dil denemesi!');

    // Selecting static source text inside the sheet still preserves non-IME Escape dismissal and focus return.
    // The changed text asks first; the translator discards it.
    await user.click(within(dialog).getByTestId('translate-source'));
    await user.keyboard('{Escape}');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(heading).toHaveFocus();

    // Unchecked Switch opens `controls.switch.status.off` AND lets the translator switch to sibling `controls.switch.status.on`.
    const switchBtn = screen.getByRole('switch', { name: 'Sample switch' });
    await user.click(switchBtn);
    dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByTestId('translate-key')).toHaveTextContent(
      'controls.switch.status.off',
    );
    const siblingGroup = within(dialog).getByTestId('translate-related-keys');
    await user.click(
      within(siblingGroup).getByRole('button', { name: 'controls.switch.status.on' }),
    );
    dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByTestId('translate-key')).toHaveTextContent(
      'controls.switch.status.on',
    );
    const onInput = within(dialog).getByRole('textbox');
    expect(onInput).toHaveValue('Açık');
    await user.clear(onInput);
    await user.type(onInput, 'Etkin');
    await user.click(within(dialog).getByRole('button', { name: 'Taslağı kaydet' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(switchBtn).toHaveFocus();
    expect(
      document.querySelector('[data-message-key="controls.switch.status.on"]'),
    ).toHaveTextContent('Etkin');

    // Cancelling while a save request is in flight aborts the stale request and never closes a newly opened editor.
    let resolveDelayed!: () => void;
    mockServer.use(
      http.post(SAVE_DRAFT_URL, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        await new Promise<void>((resolve) => {
          resolveDelayed = resolve;
        });
        return HttpResponse.json({
          message: {
            key: body['key'],
            language: body['language'],
            source_text: body['source_text'],
            translated_text: body['translated_text'],
            status: 'draft',
          },
        });
      }),
    );

    const saveAction = screen.getByTestId('save-action');
    await user.click(saveAction);
    dialog = await screen.findByRole('dialog');
    const draftBox = within(dialog).getByRole('textbox');
    await user.clear(draftBox);
    await user.type(draftBox, 'İptal edilen');
    const cancelTestSubmitBtn = within(dialog).getByRole('button', { name: 'Taslağı kaydet' });
    await user.click(cancelTestSubmitBtn);
    await waitFor(() => expect(cancelTestSubmitBtn).toBeDisabled());
    await user.click(within(dialog).getByRole('button', { name: 'Vazgeç' }));
    await user.click(within(dialog).getByRole('button', { name: 'Vazgeç' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    // Open another message immediately before the first network call resolves.
    await user.click(heading);
    dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByTestId('translate-key')).toHaveTextContent(
      'shell.languageDemo.title',
    );
    resolveDelayed();
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.getByRole('dialog')).toBeVisible();
    expect(saveAction).toHaveTextContent('Filtre');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    // Searchable Dropdown input allows typing (with spaces) to reach `controls.dropdown.noResults`,
    // and pressing Enter on the search input opens `controls.dropdown.searchLabel`.
    await user.click(screen.getByRole('button', { name: 'Menu' }));
    const searchInput = await screen.findByRole('textbox', { name: 'Menüde ara' });
    await user.type(searchInput, 'olmayan terim');
    const noResults = await screen.findByText('Sonuç yok.');
    await waitFor(() =>
      expect(noResults).toHaveAttribute('data-message-key', 'controls.dropdown.noResults'),
    );

    await user.click(noResults);
    dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByTestId('translate-key')).toHaveTextContent(
      'controls.dropdown.noResults',
    );
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    searchInput.focus();
    await user.keyboard('{Enter}');
    dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByTestId('translate-key')).toHaveTextContent(
      'controls.dropdown.searchLabel',
    );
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

    const saveButton = await waitFor(
      () => {
        const el = document.querySelector<HTMLElement>('[data-message-key="shell.header.filter"]');
        expect(el).not.toBeNull();
        return el!;
      },
      { timeout: 5_000 },
    );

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

  it('gives every catalogue key a default context note and a character budget that fits the source', () => {
    const source = { ...enGB, ...demoEnGB } as Readonly<Record<MessageKey, string>>;
    for (const key of Object.keys(source) as MessageKey[]) {
      const entry = defaultMetadata(source[key]);
      expect(entry.context.trim().length, `${key} context`).toBeGreaterThan(10);
      expect(Number.isInteger(entry.maxLength), `${key} integer maxLength`).toBe(true);
      expect(entry.maxLength, `${key} fits source`).toBeGreaterThanOrEqual(
        countGraphemes(source[key], 'en-GB'),
      );
    }
  });

  it('mock server metadata names only catalogue keys and every budget fits the source', () => {
    const source = { ...enGB, ...demoEnGB } as Readonly<Record<string, string>>;
    for (const [key, entry] of Object.entries(sampleTranslationMetadata)) {
      const text = source[key];
      expect(text, `${key} is a catalogue key`).toBeDefined();
      expect(entry.max_length, `${key} fits source`).toBeGreaterThanOrEqual(
        countGraphemes(text ?? '', 'en-GB'),
      );
    }
  });

  it('keeps translator texts and code out of the shared language chunks', () => {
    // A value import of `./en-GB` makes the bundler emit a second en-GB chunk for every English user.
    expect(runtimeSource).not.toMatch(/import\s*\{[^}]*\benGB\b[^}]*\}\s*from\s*'\.\/en-GB'/);
    const shared = [...Object.keys(enGB), ...Object.keys(tr)];
    expect(shared.filter((key) => key.startsWith('translateMode.'))).toEqual([]);
  });
});

/** Second surface for the review findings: menu rows, changing labels, hidden text and plural messages. */
let setRailLabel: (rail: boolean) => void = () => undefined;
function ReviewSurface() {
  const m = useMessage();
  const [rail, setRail] = useState(false);
  const [clicks, setClicks] = useState(0);
  useEffect(() => {
    setRailLabel = setRail;
  }, []);
  return createElement(
    'main',
    { id: 'main' },
    createElement('h1', null, m('shell.languageDemo.title')),
    createElement(
      'ul',
      { role: 'menu' },
      createElement(
        'li',
        { role: 'menuitem', tabIndex: -1, 'data-testid': 'menu-row' },
        createElement('svg', { 'aria-hidden': 'true' }),
        createElement('span', null, m('shell.nav.drawer')),
      ),
    ),
    createElement('button', {
      type: 'button',
      'data-testid': 'rail-toggle',
      'aria-label': rail ? m('shell.nav.toSolid') : m('shell.nav.toRail'),
      onClick: () => setClicks((n) => n + 1),
    }),
    createElement('span', { className: 'shell-vh', 'data-testid': 'vh' }, m('shell.nav.drawer')),
    createElement('p', { 'data-testid': 'plural' }, m('collection.bulk.deleted', { count: 2 })),
    createElement('output', { 'data-testid': 'review-clicks' }, String(clicks)),
  );
}

async function renderReview(surface: () => ReturnType<typeof createElement> = ReviewSurface) {
  applyMockScenario('rol-translator');
  render(
    createElement(
      Root,
      { session: createTestSession('/?translate=on'), engines: false },
      createElement(surface),
    ),
  );
  return waitFor(
    () => {
      const el = document.querySelector<HTMLElement>(
        '[data-message-key="shell.languageDemo.title"]',
      );
      expect(el).not.toBeNull();
      return el!;
    },
    { timeout: 5_000 },
  );
}

describe('CW-P21 review findings', () => {
  it('shows the mode, runs the original action from the sheet and turns the mode off', async () => {
    const user = userEvent.setup();
    await renderReview();
    expect(screen.getByText('Çeviri kipi açık')).toBeVisible();

    await user.click(screen.getByTestId('rail-toggle'));
    let dialog = await screen.findByRole('dialog');
    expect(screen.getByTestId('review-clicks')).toHaveTextContent('0');
    await user.click(within(dialog).getByRole('button', { name: 'Asıl eylemi yap' }));
    await waitFor(() => expect(screen.getByTestId('review-clicks')).toHaveTextContent('1'));
    expect(screen.queryByRole('dialog')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Kipi kapat' }));
    await waitFor(() => expect(document.querySelector('[data-message-key]')).toBeNull());
    expect(document.documentElement).not.toHaveAttribute('data-translate-mode');
    expect(window.sessionStorage.getItem('atonota.translate-mode')).toBeNull();
    expect(window.location.search).not.toContain('translate');
    await user.click(screen.getByTestId('rail-toggle'));
    expect(screen.getByTestId('review-clicks')).toHaveTextContent('2');
    dialog = screen.queryByRole('dialog') as HTMLElement;
    expect(dialog).toBeNull();
  });

  it('opens a menu row on Enter, Space and a click on the row padding', async () => {
    const user = userEvent.setup();
    await renderReview();
    const row = screen.getByTestId('menu-row');
    for (const open of [
      () => user.click(row),
      () => user.keyboard('{Enter}'),
      () => user.keyboard(' '),
    ]) {
      row.focus();
      await open();
      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByTestId('translate-key')).toHaveTextContent('shell.nav.drawer');
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    }
  });

  it('updates the key when the aria-label changes and keeps visually hidden text out of the tab order', async () => {
    await renderReview();
    const toggle = screen.getByTestId('rail-toggle');
    expect(toggle).toHaveAttribute('data-message-key', 'shell.nav.toRail');
    act(() => setRailLabel(true));
    await waitFor(() => expect(toggle).toHaveAttribute('data-message-key', 'shell.nav.toSolid'));

    const hidden = screen.getByTestId('vh');
    expect(hidden).toHaveTextContent(/^Menü$/);
    expect(hidden).not.toHaveAttribute('tabindex');
    expect(hidden).not.toHaveAttribute('data-message-key');
  });

  it('warns before Escape, the backdrop or Cancel discards a changed text', async () => {
    const user = userEvent.setup();
    const heading = await renderReview();
    await user.click(heading);
    const dialog = await screen.findByRole('dialog');
    const textbox = within(dialog).getByRole('textbox');
    await user.type(textbox, '!');

    for (const close of [
      () => user.keyboard('{Escape}'),
      () => user.click(document.querySelector<HTMLElement>('dialog[data-translate-editor]')!),
      () => user.click(within(dialog).getByRole('button', { name: 'Vazgeç' })),
    ]) {
      await close();
      expect(screen.getByRole('dialog')).toBeVisible();
      expect(within(dialog).getByRole('alert')).toHaveTextContent('Kaydedilmemiş değişiklik var');
      expect((textbox as HTMLTextAreaElement).value).toMatch(/^Dil denemesi!+$/);
      // Typing goes on editing and clears the warning.
      await user.type(textbox, '!');
      expect(within(dialog).queryByRole('alert')).toBeNull();
    }

    // The second try after the warning discards the text.
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeVisible();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(heading).toHaveTextContent('Dil denemesi');
  });

  it('keeps the plural form and returns the focus to the field after a failed save', async () => {
    const user = userEvent.setup();
    let saveCalls = 0;
    mockServer.use(
      http.post(SAVE_DRAFT_URL, () => {
        saveCalls += 1;
        return HttpResponse.json({ exc_type: 'ServerError' }, { status: 500 });
      }),
    );
    await renderReview();
    await user.click(screen.getByTestId('plural'));
    const dialog = await screen.findByRole('dialog');
    const textbox = within(dialog).getByRole('textbox');
    await user.clear(textbox);
    await user.type(textbox, '{{count} kayıt silindi.');
    await user.click(within(dialog).getByRole('button', { name: 'Taslağı kaydet' }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent('yer tutucu');
    expect(saveCalls).toBe(0);

    await user.clear(textbox);
    await user.type(textbox, '{{count, plural, other {{# kayıt silindi.}}');
    await user.click(within(dialog).getByRole('button', { name: 'Taslağı kaydet' }));
    await waitFor(() =>
      expect(within(dialog).getByRole('alert')).toHaveTextContent('kaydedilemedi'),
    );
    expect(saveCalls).toBe(1);
    await waitFor(() => expect(textbox).toHaveFocus());
  });
});

/** A product surface with its own modal `<dialog>`, like `PushSettings` and `RecordSheet`. */
function ModalSurface() {
  const m = useMessage();
  const [panel, setPanel] = useState(false);
  useEffect(
    () => document.querySelector<HTMLDialogElement>('[data-testid="outer"]')?.showModal(),
    [],
  );
  return createElement(
    'main',
    { id: 'main' },
    createElement('h1', null, m('shell.languageDemo.title')),
    // The real menu item: focus opens its panel, a keyboard click (detail 0) toggles it.
    createElement(
      'ul',
      null,
      createElement(FlyoutItem, {
        id: 'fly',
        flyId: 'fly-panel',
        open: panel,
        openedBy: panel ? 'focus' : null,
        rail: false,
        compact: true,
        kit: null,
        onOpen: () => setPanel(true),
        onClose: () => setPanel(false),
        onHoverOpen: () => undefined,
        onHoverClose: () => undefined,
        onHoverKeep: () => undefined,
        label: m('shell.nav.drawer'),
        icon: List,
        active: false,
        content: { title: 'Panel', items: [] },
      }),
    ),
    createElement('output', { 'data-testid': 'panel' }, panel ? 'open' : 'closed'),
    createElement(
      'dialog',
      { 'data-testid': 'outer' },
      createElement('p', null, m('shell.languageDemo.intro')),
      createElement('button', {
        type: 'button',
        'aria-label': m('shell.status.close'),
        onClick: (e: { currentTarget: HTMLElement }) => e.currentTarget.closest('dialog')?.close(),
      }),
    ),
  );
}

describe('CW-P21 independent review', () => {
  const shown: HTMLDialogElement[] = [];
  beforeEach(() => {
    shown.length = 0;
    // jsdom has no top layer; the stub records which dialogs open as modal.
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      shown.push(this);
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
      if (!this.open) return;
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };
  });
  afterEach(() => {
    delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).showModal;
    delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).close;
  });

  it('opens the editor as a native modal dialog above a page dialog and moves the mode bar into it', async () => {
    const user = userEvent.setup();
    await renderReview(ModalSurface);
    const outer = screen.getByTestId('outer');
    const bar = () => screen.getByText('Çeviri kipi açık').parentElement!;
    await waitFor(() => expect(outer).toContainElement(bar()));

    await user.click(within(outer).getByText(/^Formu doldurun/));
    const editor = document.querySelector('dialog[data-translate-editor]');
    expect(editor).not.toBeNull();
    expect(shown.at(-1)).toBe(editor);
    const textbox = within(editor as HTMLElement).getByRole('textbox');
    await user.clear(textbox);
    await user.type(textbox, 'Yeni giriş');
    await user.click(within(editor as HTMLElement).getByRole('button', { name: 'Taslağı kaydet' }));
    await waitFor(() => expect(document.querySelector('dialog[data-translate-editor]')).toBeNull());
    expect(within(outer).getByText('Yeni giriş')).toBeInTheDocument();

    await user.click(within(outer).getByRole('button', { name: 'Kapat' }));
    await user.click(screen.getByRole('button', { name: 'Asıl eylemi yap' }));
    await waitFor(() => expect(outer).not.toHaveAttribute('open'));
    await waitFor(() => expect(bar().parentElement).toBe(document.body));
  });

  it('runs the original action once, unaffected by the focus going back', async () => {
    const user = userEvent.setup();
    await renderReview(ModalSurface);
    act(() => screen.getByTestId('outer').removeAttribute('open'));
    const fly = document.querySelector<HTMLElement>('.shell-fly-host > button')!;
    await user.click(fly);
    expect(await screen.findByTestId('translate-key')).toHaveTextContent('shell.nav.drawer');
    await user.click(screen.getByRole('button', { name: 'Asıl eylemi yap' }));
    await waitFor(() => expect(screen.queryByTestId('translate-key')).toBeNull());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.getByTestId('panel')).toHaveTextContent('open');
    expect(fly).toHaveAttribute('aria-expanded', 'true');
  });

  it('keeps Tab and Escape in the editor above a BottomSheet and moves the mode bar into it', async () => {
    const user = userEvent.setup();
    let closes = 0;
    await renderReview(function SheetSurface() {
      const m = useMessage();
      return createElement(
        'main',
        { id: 'main' },
        createElement('h1', null, m('shell.languageDemo.title')),
        createElement(BottomSheet, {
          open: true,
          title: m('shell.languageDemo.intro'),
          onClose: () => (closes += 1),
          children: createElement('button', { type: 'button' }, 'Sheet action'),
        }),
      );
    });
    const layer = document.querySelector<HTMLElement>('.atonota-sheet-layer')!;
    await waitFor(() => expect(layer).toContainElement(screen.getByText('Çeviri kipi açık')));
    await user.click(within(layer).getByRole('heading'));
    const editor = document.querySelector<HTMLElement>('dialog[data-translate-editor]')!;
    const textbox = within(editor).getByRole('textbox');
    await user.type(textbox, '!');
    await user.keyboard('{Escape}');
    expect(closes).toBe(0);
    expect(within(editor).getByRole('alert')).toHaveTextContent('Kaydedilmemiş değişiklik var');
    const save = within(editor).getByRole('button', { name: 'Taslağı kaydet' });
    for (let i = 0; i < 6 && document.activeElement !== save; i += 1) await user.tab();
    expect(save).toHaveFocus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(document.querySelector('dialog[data-translate-editor]')).toBeNull());
    expect(closes).toBe(0);

    await user.click(within(layer).getByRole('button', { name: 'Kipi kapat' }));
    await waitFor(() => expect(document.querySelector('[data-message-key]')).toBeNull());
    expect(layer).toContainElement(document.activeElement as HTMLElement);
    expect(document.getElementById('main')).not.toHaveAttribute('tabindex');
  });

  it('keeps the focus in the page dialog after the mode turns off there', async () => {
    const user = userEvent.setup();
    await renderReview(ModalSurface);
    const outer = screen.getByTestId('outer');
    await user.click(await within(outer).findByRole('button', { name: 'Kipi kapat' }));
    await waitFor(() => expect(document.querySelector('[data-message-key]')).toBeNull());
    expect(outer).toContainElement(document.activeElement as HTMLElement);
    expect(document.getElementById('main')).not.toHaveAttribute('tabindex');
  });

  it('toggles the real Sidebar panel with the original action, unaffected by the focus going back', async () => {
    const user = userEvent.setup();
    await renderReview(function SidebarSurface() {
      const m = useMessage();
      const nav = [
        { kind: 'group' as const, id: 'g', label: m('shell.nav.drawer'), icon: List, children: [] },
      ];
      return createElement(
        MemoryRouter,
        null,
        createElement('h1', null, m('shell.languageDemo.title')),
        createElement(Sidebar, {
          variant: 'solid',
          onVariantChange: vi.fn(),
          nav,
          agents: [],
          compact: true,
        }),
      );
    });
    const fly = document.querySelector<HTMLElement>('.shell-fly-host > button')!;
    for (const expanded of ['true', 'false']) {
      await user.click(fly.querySelector('.shell-lb')!);
      expect(await screen.findByTestId('translate-key')).toHaveTextContent('shell.nav.drawer');
      await user.click(screen.getByRole('button', { name: 'Asıl eylemi yap' }));
      await waitFor(() => expect(screen.queryByTestId('translate-key')).toBeNull());
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(fly).toHaveAttribute('aria-expanded', expanded);
      expect(fly).toHaveFocus();
    }
  });

  it('shows the save error after an Escape warning', async () => {
    const user = userEvent.setup();
    mockServer.use(
      http.post(SAVE_DRAFT_URL, () =>
        HttpResponse.json({ exc_type: 'ServerError' }, { status: 500 }),
      ),
    );
    await user.click(await renderReview());
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('textbox'), '!');
    await user.keyboard('{Escape}');
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Kaydedilmemiş değişiklik var');
    await user.click(within(dialog).getByRole('button', { name: 'Taslağı kaydet' }));
    await waitFor(() =>
      expect(within(dialog).getByRole('alert')).toHaveTextContent('kaydedilemedi'),
    );
  });

  it('gives the focus to the main content after the mode turns off', async () => {
    const user = userEvent.setup();
    await renderReview();
    await user.click(screen.getByRole('button', { name: 'Kipi kapat' }));
    await waitFor(() => expect(document.querySelector('[data-message-key]')).toBeNull());
    expect(document.activeElement).toBe(document.getElementById('main'));
  });
});
