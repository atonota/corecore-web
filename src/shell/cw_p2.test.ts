/**
 * CW-P2: the shell, tour, favourite and theme texts come from the message catalogue.
 * A: in `en-GB` every shell and tour text is English.
 * B: in `tr-TR` the Turkish text is the same as before, letter by letter.
 * D: a new embedded text in a shell file stops the text gate (`npm run build`).
 * C (pseudo locale) is tested in the browser: `src/app/locale/e2e/pseudo-locale.spec.ts`.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { render, screen, within } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';

import { LanguageProvider } from '@/app/locale';
import { demoEnGB } from '@/app/locale/messages/demo-en-GB';
import { demoTr } from '@/app/locale/messages/demo-tr';
import { enGB } from '@/app/locale/messages/en-GB';
import { tr } from '@/app/locale/messages/tr';

import baseline from './cw_p2.tr-baseline.json';
import { WorkspaceIdentity } from './header/WorkspaceIdentity';
import type { TourDefinition } from './tour/model';
import { createMemoryTourStore } from './tour/store';
import { TourPanel } from './tour/TourPanel';
import { useTour } from './tour/useTour';
import NotFoundPage from './pages/NotFoundPage';

const ROOT = join(import.meta.dirname, '..', '..');
const GATE = join(ROOT, 'scripts', 'ui-text-gate.mjs');
const SPAWN_TIMEOUT = 30_000;

/** The files of this task that had embedded text (`scripts/ui-text-gate.allow.json`). */
const MOVED_FILES = [
  'src/app/FoundationPage.tsx',
  'src/components/controls/demo/ControlsDemoPage.tsx',
  'src/shell/pages/DemoPage.tsx',
];

const source: Readonly<Record<string, string>> = { ...enGB, ...demoEnGB };
const turkish: Readonly<Record<string, string | undefined>> = { ...tr, ...demoTr };
const shellKeys = Object.keys(source).filter((key) => key.startsWith('shell.'));

/** Turkish letters. An English source text does not contain them. */
const TURKISH_LETTERS = /[çğıöşüÇĞİÖŞÜ]/;

const temps: string[] = [];
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function inLanguage(language: string, children: ReactNode) {
  return createElement(LanguageProvider, {
    initialLanguage: language,
    allowPseudo: false,
    children: createElement(MemoryRouter, null, children),
  });
}

const tourDefinition: TourDefinition = {
  id: 'cw-p2',
  version: 1,
  label: 'Leave',
  steps: [
    { id: 'one', title: 'One', body: 'First step.' },
    { id: 'two', title: 'Two', body: 'Second step.' },
  ],
};

function TourPage() {
  const tour = useTour({ definition: tourDefinition, store: createMemoryTourStore() });
  return createElement(TourPanel, { tour });
}

function renderShellParts(language: string) {
  return render(
    inLanguage(
      language,
      createElement(
        'div',
        null,
        createElement(WorkspaceIdentity, { tenant: '', environment: 'live', mode: 'ask' }),
        createElement(NotFoundPage),
        createElement(TourPage),
      ),
    ),
  );
}

describe('CW-P2 catalogue', () => {
  it('every old shell, tour and favourite text has a catalogue key', () => {
    expect(Object.keys(baseline).length).toBeGreaterThan(150);
    for (const key of Object.keys(baseline)) expect(key in source, key).toBe(true);
  });

  it('CW-P2-B: the Turkish catalogue keeps the old text letter by letter', () => {
    for (const [key, text] of Object.entries(baseline)) expect(turkish[key], key).toBe(text);
  });

  it('CW-P2-A: every shell source text is English', () => {
    expect(shellKeys.length).toBeGreaterThan(150);
    // Sample leave record codes are data, not Turkish words.
    for (const key of shellKeys)
      expect(source[key]?.replace(/İZN-\d+/g, ''), key).not.toMatch(TURKISH_LETTERS);
  });

  it('a text that needs values is written in ICU form', () => {
    expect(source['shell.tour.progress']).toBe('Step {current} of {total}');
    expect(turkish['shell.tour.progress']).toBe('Adım {current} / {total}');
  });

  it('the old text objects are deleted', () => {
    const old = import.meta.glob([
      './messages.ts',
      './tour/messages.ts',
      './workspaceMessages.ts',
      './status/statusMessages.ts',
      './assist/sampleMessages.ts',
      './pages/demo-messages.ts',
      '../app/themeModeMessages.ts',
      '../components/favourite/messages.ts',
    ]);
    expect(Object.keys(old)).toEqual([]);
  });
});

describe('CW-P2 screen text', () => {
  it('CW-P2-A: in en-GB the shell parts and the tour are English', async () => {
    renderShellParts('en-GB');
    expect(screen.getByText('Tenant')).toBeInTheDocument();
    expect(screen.getByText('Not available')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Go to the home page' })).toBeInTheDocument();
    const dialog = await screen.findByRole('dialog', { name: 'Tour: Leave' });
    expect(within(dialog).getByText('Step 1 of 2')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Next' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Skip tour' })).toBeInTheDocument();
    expect(document.body.textContent ?? '').not.toMatch(TURKISH_LETTERS);
  });

  it('CW-P2-B: in tr-TR the shell parts and the tour show the old Turkish text', async () => {
    renderShellParts('tr-TR');
    expect(screen.getByText('Kiracı')).toBeInTheDocument();
    expect(screen.getByText('Bilgi yok')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Sayfa bulunamadı' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ana sayfaya dön' })).toBeInTheDocument();
    const dialog = await screen.findByRole('dialog', { name: 'Tur: Leave' });
    expect(within(dialog).getByText('Adım 1 / 2')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'İleri' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Turu atla' })).toBeInTheDocument();
  });
});

describe('CW-P2 text gate', () => {
  it('the moved files are not in the allow list', () => {
    const allow = JSON.parse(
      readFileSync(join(ROOT, 'scripts', 'ui-text-gate.allow.json'), 'utf8'),
    ) as { izinler: { dosya: string }[] };
    const files = allow.izinler.map((entry) => entry.dosya);
    for (const file of MOVED_FILES) expect(files).not.toContain(file);
    expect(files.filter((file) => file.startsWith('src/shell/'))).toEqual([]);
  });

  function gate(extra: Record<string, string>): { code: number; output: string } {
    const dir = mkdtempSync(join(tmpdir(), 'cw-p2-gate-'));
    temps.push(dir);
    cpSync(join(ROOT, 'src', 'shell'), join(dir, 'src', 'shell'), { recursive: true });
    for (const [path, text] of Object.entries(extra)) writeFileSync(join(dir, path), text);
    mkdirSync(join(dir, 'scripts'));
    writeFileSync(
      join(dir, 'scripts', 'ui-text-gate.allow.json'),
      JSON.stringify({ izinler: [], kapsamDisi: [] }),
    );
    try {
      const output = execFileSync(process.execPath, [GATE, dir], {
        encoding: 'utf8',
        stdio: 'pipe',
      });
      return { code: 0, output };
    } catch (error) {
      const e = error as { status: number; stdout: string; stderr: string };
      return { code: e.status, output: e.stdout + e.stderr };
    }
  }

  it(
    'the shell has no embedded text without an allow entry',
    () => {
      const result = gate({});
      expect(result.output).toContain('Gömülü metin kapısı geçti.');
      expect(result.code).toBe(0);
    },
    SPAWN_TIMEOUT,
  );

  it(
    'CW-P2-D: a new embedded text in a shell file stops the gate',
    () => {
      const result = gate({
        'src/shell/pages/NewPage.tsx':
          'export function NewPage() {\n  return <p>Yeni metin</p>;\n}\n',
      });
      expect(result.code).toBe(1);
      expect(result.output).toContain('src/shell/pages/NewPage.tsx:2: gömülü metin "Yeni metin"');
    },
    SPAWN_TIMEOUT,
  );
});
