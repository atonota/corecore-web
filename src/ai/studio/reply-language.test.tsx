import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { LanguageProvider } from '@/app/locale';
import { parseBlocks } from '@/genui';

import type { AgentTransport, AssistantMessage } from '../agent';
import { AiStudio } from './AiStudio';
import { AssistantBody } from './AssistantBody';
import { studioStrings } from './strings';

/**
 * Language of parts (WCAG 3.1.2). The UI is Turkish and the reply is German.
 * Every server text below starts with `DE`. All other visible text belongs to the UI
 * or is record data whose language the server does not report (`REC`).
 */
vi.setConfig({ testTimeout: 30_000 });

beforeAll(() => {
  Element.prototype.scrollTo ??= () => undefined;
  globalThis.ResizeObserver ??= class {
    observe = () => undefined;
    unobserve = () => undefined;
    disconnect = () => undefined;
  };
});

const BLOCKS = [
  {
    type: 'kpis',
    items: [{ label: 'DE Umsatz', value: 'DE 12 Tage', delta: 2, unit: ' DE Punkte' }],
  },
  {
    type: 'chart',
    title: 'DE Verkauf',
    bars: [
      { label: 'DE Montag', value: 1234.5 },
      { label: 'DE Dienstag', value: 8 },
    ],
  },
  {
    type: 'table',
    title: 'DE Aufträge',
    rowKey: 'id',
    columns: [
      { key: 'id', title: 'DE Auftrag' },
      { key: 'state', title: 'DE Zustand', kind: 'id' },
      { key: 'note', title: 'DE Hinweis' },
    ],
    rows: [{ id: 'REC-1', state: 'DE Offen', note: 'DE Ware fehlt' }],
  },
  {
    type: 'confirm',
    id: 'c1',
    title: 'DE Senden?',
    summary: 'DE Zwölf Kunden.',
    risk: 'R3',
    target: { label: 'DE Benutzer', name: 'REC-7' },
    changes: [{ field: 'DE Status', before: 'DE Entwurf', after: 'DE Gesendet' }],
  },
  {
    type: 'form',
    id: 'f1',
    title: 'DE Regel',
    fields: [
      { name: 'name', label: 'DE Name', kind: 'text', value: 'DE Alter Name' },
      {
        name: 'limit',
        label: 'DE Grenze',
        kind: 'select',
        value: 'a',
        options: [
          { value: 'a', label: 'DE Unter zehn' },
          { value: 'b', label: 'DE Unter zwanzig' },
        ],
      },
      {
        name: 'channel',
        label: 'DE Kanal',
        kind: 'checks',
        value: ['m'],
        options: [{ value: 'm', label: 'DE Post' }],
      },
    ],
  },
  { type: 'choices', items: ['DE Mit Vormonat vergleichen'] },
  { type: 'scope', tenant: 'REC GmbH', environment: 'DE Probe', mode: 'act', scope: 'DE Personal' },
  {
    type: 'events',
    items: [{ id: 'e1', tool: 'REC.read', summary: 'DE Gelesen.', status: 'done' }],
  },
  { type: 'source', items: [{ title: 'REC document', url: 'https://example.com/a' }] },
  {
    type: 'review',
    summary: 'DE Ein Tag weniger.',
    risk: 'R1',
    target: 'DE Antrag',
    reversible: 'DE Nein.',
    changes: [{ field: 'DE Ende', before: 'DE Freitag', after: '' }],
  },
  { type: 'queue', items: [{ id: 'q1', title: 'DE Urlaub', detail: 'DE Fünf Tage.', risk: 'R1' }] },
  { type: 'result', outcome: 'succeeded', summary: 'DE Fertig.' },
];

const TEXT = 'DE Hier ist der Code: https://example.com\n\n```sh\nDE echo\n```';

function show(language?: string) {
  const blocks = parseBlocks(BLOCKS);
  expect(blocks.map((block) => block.type)).toEqual(BLOCKS.map((block) => block.type));
  const message: AssistantMessage = {
    role: 'assistant',
    text: TEXT,
    steps: [],
    ui: blocks,
    phase: 'done',
    ...(language ? { language } : {}),
  };
  const onAction = vi.fn(() => 'accepted' as const);
  const view = render(
    <LanguageProvider initialLanguage="tr">
      {/* The studio root carries the UI language (`AiStudio.tsx`). */}
      <div lang="tr" data-testid="studio">
        <AssistantBody
          message={message}
          onAction={onAction}
          onRetry={() => undefined}
          retryKind="retry"
          busy={false}
          decisions={{}}
          simulated={false}
        />
      </div>
    </LanguageProvider>,
  );
  return { ...view, onAction };
}

const langOf = (el: Element | null) => el?.closest('[lang]')?.getAttribute('lang');

/** Every text node with a letter, with its nearest `lang`. */
function textLanguages(root: Element) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const out: { text: string; lang: string | null | undefined }[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent?.trim() ?? '';
    if (/\p{L}/u.test(text) && !node.parentElement?.closest('style'))
      out.push({ text, lang: langOf(node.parentElement) });
  }
  return out;
}

const isReply = (text: string) => text.startsWith('DE');

describe('reply and UI texts carry their own language', () => {
  it('the code box name is in the UI language, its content and the prose in the reply language', () => {
    show('de');
    const box = screen.getByRole('region', { name: studioStrings('tr').codeBlock });
    expect(langOf(box)).toBe('tr');
    expect(langOf(within(box).getByText('DE echo'))).toBe('de');
    expect(langOf(screen.getByText(/^DE Hier ist der Code/))).toBe('de');
  });

  it('server texts of every block are German; UI texts and record data are not marked', () => {
    show('de');
    const texts = textLanguages(screen.getByTestId('studio'));
    // The link is part of the German sentence.
    const own = texts.filter(({ text }) => !text.startsWith('https:'));
    expect(own.filter(({ text, lang }) => isReply(text) && lang !== 'de')).toEqual([]);
    expect(own.filter(({ text, lang }) => !isReply(text) && lang !== 'tr')).toEqual([]);
    expect(own.filter(({ text }) => isReply(text)).length).toBeGreaterThan(35);
  });

  it('names of blocks and controls stay in the UI language', () => {
    show('de');
    const named = screen.getByTestId('studio').querySelectorAll('.genui [aria-label]');
    expect(named.length).toBeGreaterThan(5);
    for (const el of named) {
      // The arrow icon of antd's select has a name but is hidden from screen readers.
      if (el.closest('[aria-hidden="true"]')) continue;
      // The chart's name holds only server text; it has its own test below.
      if (el.matches('.genui-bars[role="img"]')) continue;
      expect(langOf(el), el.outerHTML).toBe('tr');
    }
  });

  it.each([
    ['de', 'DE Verkauf: DE Montag: 1.234,5 und DE Dienstag: 8'],
    ['en', 'DE Verkauf: DE Montag: 1,234.5 and DE Dienstag: 8'],
    // The UI's own language, or no reported language: the user's format stays.
    ['tr', 'DE Verkauf: DE Montag: 1.234,5 ve DE Dienstag: 8'],
    [undefined, 'DE Verkauf: DE Montag: 1.234,5 ve DE Dienstag: 8'],
  ])('the chart name is written and marked in the reply language: %s', (language, name) => {
    const { container } = show(language);
    const chart = screen.getByRole('img', { name });
    expect(chart.getAttribute('lang')).toBe(language ?? null);
    // The visible numbers keep the user's format.
    expect(container.querySelector('.genui-bar-v')).toHaveTextContent(/^1\.234,5$/);
  });

  it('the open list keeps option names and carries the reply language', async () => {
    const user = userEvent.setup();
    show('de');
    await user.click(screen.getByRole('combobox'));
    const option = await screen.findByRole('option', { name: 'DE Unter zehn' });
    expect(langOf(option)).toBe('de');
    expect(langOf(screen.getByTitle('DE Unter zwanzig'))).toBe('de');
  });

  it('the form diff marks server values, also a text value the user left as is', async () => {
    const user = userEvent.setup();
    const { container } = show('de');
    const form = container.querySelector<HTMLElement>('[data-genui="form"]')!;
    await user.click(form.querySelector<HTMLElement>('button[type="submit"]')!);
    const table = await within(form).findByRole('table');
    const names = within(table).getAllByText('DE Alter Name');
    expect(names).toHaveLength(2);
    for (const cell of names) expect(langOf(cell)).toBe('de');
    for (const cell of within(table).getAllByText('DE Post')) expect(langOf(cell)).toBe('de');
  });

  it('the form diff does not mark the words the user typed', async () => {
    const user = userEvent.setup();
    const { container } = show('de');
    const form = container.querySelector<HTMLElement>('[data-genui="form"]')!;
    const input = within(form).getByRole('textbox');
    await user.clear(input);
    await user.type(input, 'Yeni ad');
    await user.click(form.querySelector<HTMLElement>('button[type="submit"]')!);
    const table = await within(form).findByRole('table');
    expect(langOf(within(table).getByText('DE Alter Name'))).toBe('de');
    expect(langOf(within(table).getByText('Yeni ad'))).toBe('tr');
  });

  it('a suggestion still sends its text', async () => {
    const user = userEvent.setup();
    const { onAction } = show('de');
    await user.click(screen.getByText('DE Mit Vormonat vergleichen'));
    expect(onAction).toHaveBeenCalledWith({ kind: 'ask', text: 'DE Mit Vormonat vergleichen' });
  });

  it('without a reported language nothing is marked', () => {
    show();
    expect(screen.getByTestId('studio').querySelectorAll('[lang]')).toHaveLength(0);
  });

  it('the marks set no direction, so the layout direction does not change', () => {
    show('ar');
    const marks = screen.getByTestId('studio').querySelectorAll('[lang="ar"]');
    expect(marks.length).toBeGreaterThan(0);
    for (const mark of marks) expect(mark).not.toHaveAttribute('dir');
  });
});

describe('tool events in the workspace panel', () => {
  afterEach(() => vi.restoreAllMocks());

  const lines = [
    { type: 'meta', language: 'de' },
    {
      type: 'tool',
      key: 's1',
      tool: 'orders.read',
      title: 'DE Aufträge gelesen',
      status: 'success',
    },
    { type: 'text', delta: 'DE Fertig.' },
    { type: 'done' },
  ];
  const transport: AgentTransport = () =>
    Promise.resolve(
      new ReadableStream<Uint8Array>({
        start(controller) {
          for (const line of lines)
            controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(line)}\n\n`));
          controller.close();
        },
      }),
    );

  it.each([
    ['right column', true],
    ['drawer', false],
  ])('the event summary carries the language of its reply: %s', async (_place, wide) => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query) =>
        ({
          matches: wide && query.includes('min-width'),
          media: query,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
          addListener: () => undefined,
          removeListener: () => undefined,
        }) as unknown as MediaQueryList,
    );
    const t = studioStrings('tr');
    const user = userEvent.setup({ delay: null });
    render(
      <LanguageProvider initialLanguage="tr">
        <AiStudio transport={transport} source={{ label: 'Gateway', simulated: false }} />
      </LanguageProvider>,
    );
    await user.type(screen.getByRole('textbox', { name: t.messageBox }), 'Aufträge?');
    await user.click(screen.getByRole('button', { name: t.send }));
    await screen.findByText('DE Fertig.');
    if (!wide) await user.click(screen.getByRole('button', { name: t.openWorkspace }));
    const panel = await screen.findByRole('complementary', { name: t.workspace });
    expect(panel.closest('.ant-drawer') !== null).toBe(!wide);
    expect(langOf(within(panel).getByText('DE Aufträge gelesen'))).toBe('de');
    // The rest of the panel stays in the UI language.
    expect(langOf(panel)).toMatch(/^tr/);
    expect(langOf(within(panel).getByText('orders.read'))).toMatch(/^tr/);
  });
});
