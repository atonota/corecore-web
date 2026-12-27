import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { act, cleanup, render, screen } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';

import { LanguageProvider } from '@/app/locale';
import { enGB } from '@/app/locale/messages/en-GB';
import { tr } from '@/app/locale/messages/tr';

import { CollectionView } from './CollectionView';
import { formatCollectionMessage } from './messages';
import { createDefinition } from './model';
import { sampleMeta } from './sample';
import type { CollectionRow, CollectionSource } from './types';
import GanttView from './views/GanttView';
import KanbanView from './views/KanbanView';
import ReportView from './views/ReportView';

/**
 * CW-P5: list view text comes from the shared catalogue (`src/app/locale/messages/`).
 * The source text is English. Plural text uses the shared ICU format.
 */
const ROOT = join(import.meta.dirname, '..', '..', '..');

const definition = createDefinition(
  {
    ...sampleMeta,
    schema: {
      ...sampleMeta.schema,
      fields: [
        ...sampleMeta.schema.fields,
        {
          fieldname: 'starts_on',
          fieldtype: 'Date',
          label: 'Start',
          component: 'DatePicker',
          in_list_view: true,
          read_only: true,
          sensitivity: 'standard',
        },
        {
          fieldname: 'ends_on',
          fieldtype: 'Date',
          label: 'End',
          component: 'DatePicker',
          in_list_view: true,
          read_only: true,
          sensitivity: 'standard',
        },
      ],
    },
  },
  { label: 'Sample', groupField: 'status', startField: 'starts_on', endField: 'ends_on' },
);

function row(index: number, status: string): CollectionRow {
  return {
    name: `ROW-${index}`,
    title: `Task ${index}`,
    status,
    amount: index,
    starts_on: '2026-12-01',
    ends_on: '2026-12-03',
  };
}

/** One open record and five closed records. */
const rows: CollectionRow[] = [
  row(1, 'Açık'),
  ...[2, 3, 4, 5, 6].map((index) => row(index, 'Kapalı')),
];

function inLanguage(language: string, child: ReactNode) {
  return createElement(LanguageProvider, {
    initialLanguage: language,
    children: createElement(MemoryRouter, null, child),
  });
}

afterEach(cleanup);

describe('CW-P5-A: the en-GB language shows the list views in English', () => {
  it('collection screen', async () => {
    const source: CollectionSource = {
      list: () => Promise.resolve({ data: rows, hasNextPage: true }),
    };
    render(inLanguage('en-GB', createElement(CollectionView, { definition, source })));
    expect(await screen.findByText('Task 1')).toBeInTheDocument();
    expect(screen.getByText('Records')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Record pages' })).toBeInTheDocument();
    expect(screen.getByText('Page 1.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next page' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Record table horizontal scroll' })).toBeVisible();
    expect(screen.getByText('Sample records')).toBeInTheDocument();
    // Record data and field labels stay as they are. The Turkish catalogue text must not appear.
    for (const turkish of ['Kayıtlar', 'Önceki sayfa', 'Sonraki sayfa', '1. sayfa.', 'Seç'])
      expect(screen.queryByText(turkish)).toBeNull();
  });

  it('empty and error states', async () => {
    const empty: CollectionSource = {
      list: () => Promise.resolve({ data: [], hasNextPage: false }),
    };
    render(inLanguage('en-GB', createElement(CollectionView, { definition, source: empty })));
    expect(await screen.findByText('No records found.')).toBeInTheDocument();
    cleanup();
    const failing: CollectionSource = { list: () => Promise.reject(new Error('down')) };
    render(inLanguage('en-GB', createElement(CollectionView, { definition, source: failing })));
    expect(await screen.findByText('Records could not be loaded.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('Kanban view', async () => {
    await act(async () => {
      render(inLanguage('en-GB', createElement(KanbanView, { definition, rows })));
    });
    expect(screen.getByText('Records on this page are grouped by status.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Açık (1)' })).toBeInTheDocument();
  });

  it('Gantt view', async () => {
    await act(async () => {
      render(inLanguage('en-GB', createElement(GanttView, { definition, rows })));
    });
    expect(
      screen.getByText('The timeline covers only the records on this page.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Task' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Date range' })).toBeInTheDocument();
    expect(
      screen.getAllByText('From Tuesday, 1 December 2026 to Thursday, 3 December 2026.'),
    ).toHaveLength(6);
  });
});

describe('CW-P5-B: counted text uses the shared ICU plural format', () => {
  it('1 record and 5 records in en-GB', () => {
    expect(formatCollectionMessage('en', 'collection.bulk.selectedCount', { count: 1 })).toBe(
      '1 record selected',
    );
    expect(formatCollectionMessage('en', 'collection.bulk.selectedCount', { count: 5 })).toBe(
      '5 records selected',
    );
  });

  it('the report view writes 1 record and 5 records', async () => {
    await act(async () => {
      render(inLanguage('en-GB', createElement(ReportView, { definition, rows })));
    });
    expect(screen.getByText('Açık: 1 record')).toBeInTheDocument();
    expect(screen.getByText('Kapalı: 5 records')).toBeInTheDocument();
  });

  it('Turkish text stays the same', async () => {
    await act(async () => {
      render(inLanguage('tr', createElement(ReportView, { definition, rows })));
    });
    expect(screen.getByText('Açık: 1 kayıt')).toBeInTheDocument();
    expect(screen.getByText('Kapalı: 5 kayıt')).toBeInTheDocument();
  });
});

describe('CW-P5: the list catalogue lives in the shared catalogue', () => {
  it('every collection key is in the en-GB source and the Turkish catalogue', () => {
    const keys = Object.keys(enGB).filter((key) => key.startsWith('collection.'));
    expect(keys.length).toBeGreaterThan(80);
    for (const key of keys) expect(tr, key).toHaveProperty([key]);
  });

  it('the list catalogue has no own plural or replace resolver', () => {
    const source = readFileSync(join(import.meta.dirname, 'messages.ts'), 'utf8');
    expect(source).not.toMatch(/PluralRules|\.replace\(/);
  });

  it('the eight list files are no longer in the embedded text allow list', () => {
    const allow = JSON.parse(
      readFileSync(join(ROOT, 'scripts', 'ui-text-gate.allow.json'), 'utf8'),
    ) as { izinler: { dosya: string }[] };
    expect(allow.izinler.map((entry) => entry.dosya)).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/^src\/views\/collection\//)]),
    );
  });
});
