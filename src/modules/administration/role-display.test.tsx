// The role profile dialog and the rule summary show the role name that the server sends.
// The raw name stays in the request.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';

import { LanguageProvider } from '@/app/locale';
import { DisplayNamesContext } from '@/shell/display-names';
import { displayNamesFrom } from '@/shell/nav';

import { RoleList } from './role-profile-dialog';

afterEach(cleanup);

it('shows the display name of a role in the user record and in the profile dialog', () => {
  render(
    <LanguageProvider initialLanguage="en">
      <DisplayNamesContext.Provider
        value={displayNamesFrom([], 'en', null, {}, { 'PLT AI Manager': 'AI Manager' })}
      >
        <RoleList roles={['PLT AI Manager']} />
      </DisplayNamesContext.Provider>
    </LanguageProvider>,
  );
  expect(screen.getByRole('listitem').textContent).toBe('AI Manager');
});
