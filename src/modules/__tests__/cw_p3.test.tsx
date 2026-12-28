import { cleanup, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LanguageProvider } from '@/app/locale';
import { translate } from '@/app/locale/messages';

import AdministrationPage from '../administration/Page';
import { ModuleProvider, type ModuleClient, type UserAdminClient } from '../runtime';

/**
 * CW-P3: module texts come from the shared message catalogue.
 * The language comes from the language context. The module environment does not pick the language.
 */
const SELF = 'yonetici@example.test';

const users: UserAdminClient = {
  listUsers: vi.fn().mockResolvedValue({
    users: [{ name: SELF, fullName: 'Örnek Yönetici', enabled: false, lastLogin: null }],
    hasNext: false,
  }),
  getUser: vi.fn(),
  listRoleProfiles: vi.fn().mockResolvedValue([]),
  getRoleProfile: vi.fn(),
  previewInvite: vi.fn(),
  sendInvite: vi.fn(),
  setRoleProfiles: vi.fn(),
};

const client: ModuleClient = {
  userAdmin: () => Promise.resolve(users),
};

/** The environment has no `locale`. So only the language context can pick the text. */
function open(language: string, page: ReactNode) {
  return render(
    <LanguageProvider initialLanguage={language} allowPseudo={false}>
      <MemoryRouter>
        <ModuleProvider value={{ tenant: 'example-site', user: SELF, mode: 'example', client }}>
          {page}
        </ModuleProvider>
      </MemoryRouter>
    </LanguageProvider>,
  );
}

afterEach(cleanup);

describe('CW-P3 module texts follow the language chain', () => {
  it.each([
    ['en-GB', 'CW-P3-A'],
    ['de-DE', 'CW-P3-B'],
  ])('%s shows permissions and users in English (%s)', async (language) => {
    open(language, <AdministrationPage />);
    const list = await screen.findByRole('list', { name: 'User list' });
    expect(screen.getByRole('heading', { name: 'User permissions and rules' })).toBeVisible();
    expect(within(list).getByText('Disabled')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Invite' })).toBeVisible();
    expect(screen.queryByText('Kullanıcı listesi')).toBeNull();
  });

  it('Turkish shows the same Turkish text as before (CW-P3-C)', async () => {
    open('tr-TR', <AdministrationPage />);
    const list = await screen.findByRole('list', { name: 'Kullanıcı listesi' });
    expect(screen.getByRole('heading', { name: 'Kullanıcı izinleri ve kurallar' })).toBeVisible();
    expect(within(list).getByText('Kapalı')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Davet et' })).toBeVisible();
  });
});

describe('CW-P3-C Turkish catalogue keeps the old text letter for letter', () => {
  it.each([
    ['modules.common.forbidden', {}, 'Bu işlem için yetkiniz yok.'],
    [
      'modules.common.unsavedChanges',
      { n: 2 },
      'Kaydedilmemiş 2 değişiklik var. Çıkarsanız değişiklikler kaybolur.',
    ],
    ['modules.matrix.doctypeLevel', { doctype: 'ToDo', level: 1 }, 'ToDo (Alan düzeyi 1)'],
    ['modules.users.removed', { role: 'Sales User' }, 'Sales User kalkar.'],
    ['modules.users.statusDisabled', {}, 'Kapalı'],
    ['modules.settings.save', {}, 'Ayarları kaydet'],
  ] as const)('%s', (key, values, text) => {
    expect(translate('tr', key, values)).toBe(text);
  });

  it('English counts are plural aware', () => {
    expect(translate('en', 'modules.common.changesCount', { n: 1 })).toBe('1 change');
    expect(translate('en', 'modules.common.changesCount', { n: 3 })).toBe('3 changes');
  });
});
