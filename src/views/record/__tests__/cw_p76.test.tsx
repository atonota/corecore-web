/**
 * CW-P76: a language change keeps the draft and the focus of the open record.
 * The form is opened where the product opens it: the record route of the shell, with the shared API client.
 * The fake client answers as the contract does (`get_doctype` with `_lang`, `/api/resource`).
 */
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import type { ApiClient, DocumentRequest, DocumentResponse } from '@/api';
import { LanguageProvider, useApplyLocale } from '@/app/locale';
import type { LocaleTag } from '@/app/locale/language';
import RecordRoute from '@/app/RecordRoute';

type Language = 'en' | 'tr';
type Company = 'a' | 'b';

const LABELS = {
  en: { title: 'Title', amount: 'Amount', salary: 'Salary' },
  tr: { title: 'Başlık', amount: 'Tutar', salary: 'Maaş' },
} as const;

const META_PATH = '/api/method/platform_core.api.meta.get_doctype';

/** Company B does not let this user read the salary, so its schema has no such field. */
function metaBody(language: Language, company: Company) {
  const text = LABELS[language];
  const field = (fieldname: string, fieldtype: string, label: string) => ({
    fieldname,
    fieldtype,
    label,
    read_only: false,
    component: fieldtype.toLowerCase(),
    sensitivity: 'standard',
  });
  return {
    message: {
      schema: {
        name: 'Visit',
        module: 'Demo',
        sensitivity: 'standard',
        title_field: null,
        search_fields: '',
        sort_field: null,
        fields: [
          field('title', 'Data', text.title),
          field('amount', 'Float', text.amount),
          ...(company === 'a' ? [field('salary', 'Data', text.salary)] : []),
        ],
      },
      child_tables: {},
      catalog_version: 2,
      meta_hash: `${company}-${language}`,
      perm_version: `perm-${company}`,
      mobile_cache_allowed: false,
    },
  };
}

function storedIn(company: Company, name: string) {
  return {
    name,
    modified: 'v1',
    docstatus: 0,
    title: `Stored ${company.toUpperCase()}`,
    amount: 5,
    ...(company === 'a' ? { salary: 'A-100' } : {}),
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((ok) => {
    resolve = ok;
  });
  return { promise, resolve };
}

/** One company's API client. `hold` keeps the next schema answer for a language until it is let go. */
function companyApi(company: Company) {
  const held = new Map<Language, ReturnType<typeof deferred<undefined>>>();
  const requestDocument = vi.fn(async (request: DocumentRequest): Promise<DocumentResponse> => {
    const ok = (body: unknown): DocumentResponse => ({
      ok: true,
      status: 200,
      etag: undefined,
      body,
    });
    if (request.path === META_PATH) {
      const language = (request.query?.['_lang'] ?? 'en') as Language;
      const wait = held.get(language);
      if (wait) {
        held.delete(language);
        await wait.promise;
      }
      return ok(metaBody(language, company));
    }
    const name = decodeURIComponent(request.path.split('/').pop() ?? '');
    if (request.method === 'PUT') {
      const { modified: _modified, ...data } = request.body as Record<string, unknown>;
      return ok({ data: { ...storedIn(company, name), ...data, modified: 'v2' } });
    }
    return ok({ data: storedIn(company, name) });
  });
  return {
    api: { requestDocument } as Pick<ApiClient, 'requestDocument'>,
    requestDocument,
    hold(language: Language) {
      const wait = deferred<undefined>();
      held.set(language, wait);
      return () => act(async () => wait.resolve(undefined));
    },
    saves: () => requestDocument.mock.calls.filter(([r]) => r.method === 'PUT').map(([r]) => r),
    schemaReads: () => requestDocument.mock.calls.filter(([r]) => r.path === META_PATH).length,
    recordReads: () =>
      requestDocument.mock.calls.filter(([r]) => r.method === 'GET' && r.path !== META_PATH).length,
  };
}

let applyLocale: ((locale: LocaleTag) => void) | undefined;
function LocaleSwitch() {
  const apply = useApplyLocale();
  useEffect(() => {
    applyLocale = apply;
  }, [apply]);
  return null;
}
const switchTo = (language: Language) =>
  act(() => applyLocale?.(language === 'tr' ? 'tr-TR' : 'en-GB'));

/** Opens the record route in Turkish, as the shell does. `move` gives it another company or record. */
async function open() {
  const companies = { a: companyApi('a'), b: companyApi('b') };
  const page = (company: Company, name: string): ReactNode => (
    <MemoryRouter>
      <LanguageProvider initialLanguage="tr">
        <LocaleSwitch />
        <RecordRoute
          api={companies[company].api}
          tenant={`${company}.example.test`}
          module="demo"
          doctype="visit"
          name={name}
        />
      </LanguageProvider>
    </MemoryRouter>
  );
  const { rerender } = render(page('a', 'K-1'));
  const title = await screen.findByRole<HTMLInputElement>('textbox', { name: /^Başlık/ });
  return {
    ...companies,
    title,
    user: userEvent.setup(),
    move: (company: Company, name: string) => rerender(page(company, name)),
  };
}

const english = () => screen.findByRole<HTMLInputElement>('textbox', { name: /^Title/ });

describe('CW-P76 language change on the record route', () => {
  it('CW-P76-A: text and number edits, their count and the focus stay; only the words change', async () => {
    const { a, title, user } = await open();
    const amount = screen.getByRole('spinbutton', { name: /^Tutar/ });
    await user.clear(amount);
    await user.type(amount, '12');
    await user.clear(title);
    await user.type(title, 'Taslak');
    title.setSelectionRange(3, 3);
    expect(screen.getByText('2 kaydedilmemiş değişiklik')).toBeInTheDocument();
    const reads = a.recordReads();

    switchTo('en');
    expect(await english()).toBe(title);
    expect(title).toHaveValue('Taslak');
    expect(title).toHaveFocus();
    expect(title.selectionStart).toBe(3);
    expect(screen.getByRole('spinbutton', { name: /^Amount/ })).toBe(amount);
    expect(screen.getByText('2 unsaved changes')).toBeInTheDocument();
    // The same record stays open: it is not read again, so no newer version hides a conflict.
    expect(a.recordReads()).toBe(reads);

    await user.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(a.saves()).toHaveLength(1));
    expect(a.saves()[0]?.body).toEqual({ title: 'Taslak', amount: 12, modified: 'v1' });
  });

  it('CW-P76-B: a late schema answer does not overwrite the draft, and the save runs once', async () => {
    const { a, title, user } = await open();
    await user.type(title, '!');
    const letGo = a.hold('en');
    switchTo('en');
    await waitFor(() => expect(a.schemaReads()).toBe(2));
    // Back to Turkish before the English answer comes.
    switchTo('tr');
    await user.type(title, '?');
    await letGo();
    expect(screen.getByRole('textbox', { name: /^Başlık/ })).toBe(title);
    expect(title).toHaveValue('Stored A!?');
    expect(screen.queryByRole('textbox', { name: /^Title/ })).not.toBeInTheDocument();

    const save = screen.getByRole('button', { name: /^Kaydet/ });
    await user.click(save);
    await user.type(title, '{Enter}');
    await waitFor(() => expect(screen.queryByText(/kaydedilmemiş/)).not.toBeInTheDocument());
    expect(a.saves()).toHaveLength(1);
    expect(a.saves()[0]?.body).toEqual({ title: 'Stored A!?', modified: 'v1' });
  });

  it.each([
    ['another company with the same record name', 'b' as const, 'K-1'],
    ['another record of the same company', 'a' as const, 'K-2'],
  ])('CW-P76-C: %s starts without the draft', async (_, company, name) => {
    const { a, b, title, user, move } = await open();
    await user.type(title, ' draft');
    const salary = screen.getByRole('textbox', { name: /^Maaş/ });
    await user.clear(salary);
    await user.type(salary, 'A-999');

    move(company, name);
    await waitFor(() => expect(title).not.toBeInTheDocument());
    const fresh = await screen.findByRole('textbox', { name: /^Başlık/ });
    expect(fresh).toHaveValue(`Stored ${company.toUpperCase()}`);
    expect(screen.queryByText(/kaydedilmemiş/)).not.toBeInTheDocument();
    if (company === 'b') {
      // A field the new company does not grant is not shown, and the old value is not sent there.
      expect(screen.queryByRole('textbox', { name: /^Maaş/ })).not.toBeInTheDocument();
      await user.type(fresh, '!');
      await user.click(screen.getByRole('button', { name: /^Kaydet/ }));
      await waitFor(() => expect(b.saves()).toHaveLength(1));
      expect(b.saves()[0]?.body).toEqual({ title: 'Stored B!', modified: 'v1' });
      expect(a.saves()).toHaveLength(0);
    }
  });
});
