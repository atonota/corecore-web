import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { moduleMessages } from '@/modules/messages';
import { userMessages } from '@/modules/administration/users-messages';

import { ActionDialog, ConfirmPopover, isVagueActionLabel } from '.';

/** Waits two frames, so a focus step planned for the next frame has run. */
async function nextFrames() {
  await act(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

describe('confirm labels say the result', () => {
  it.each(['Tamam', 'OK', 'Ok', 'Evet', 'Yes', 'İptal', 'Cancel', 'Onayla', 'Confirm', ' tamam '])(
    '"%s" alone does not say the result',
    (label) => {
      expect(isVagueActionLabel(label)).toBe(true);
    },
  );

  it.each(['Taslağı sil', 'Delete permission', 'Değişiklikleri kaydet', 'Profili ata'])(
    '"%s" says the result',
    (label) => {
      expect(isVagueActionLabel(label)).toBe(false);
    },
  );

  it('a dialog with a vague confirm label fails in development', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() =>
      render(
        <ActionDialog
          open
          title="Taslak silinsin mi?"
          confirmLabel="Tamam"
          cancelLabel="Vazgeç"
          onConfirm={() => undefined}
          onCancel={() => undefined}
        />,
      ),
    ).toThrow(/does not say the result/);
    error.mockRestore();
  });

  it('a popconfirm with a vague confirm label fails in development', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() =>
      render(
        <ConfirmPopover
          title="Bağlantı kaldırılsın mı?"
          confirmLabel="OK"
          cancelLabel="Vazgeç"
          onConfirm={() => undefined}
        >
          <button type="button">Bağlantıyı kaldır</button>
        </ConfirmPopover>,
      ),
    ).toThrow(/does not say the result/);
    error.mockRestore();
  });

  it.each(['en', 'tr'] as const)('module confirm labels say the result (%s)', (lang) => {
    const copy = moduleMessages[lang];
    const users = userMessages[lang];
    for (const label of [copy.removePermission, copy.saveChanges, users.roleProfileAssign]) {
      expect(isVagueActionLabel(label), label).toBe(false);
    }
  });

  it('the review dialog cancel says it keeps editing in both catalogues', () => {
    // Closing the review keeps the changes, so "Discard" would mislead. Texts already exist in
    // the record view catalogue and are reused word for word.
    expect(moduleMessages.en.keepEditing).toBe('Keep editing');
    expect(moduleMessages.tr.keepEditing).toBe('Düzenlemeye devam et');
  });
});

describe('focus after closing', () => {
  it('a click outside the popconfirm keeps focus on the field the user clicked', async () => {
    render(
      <>
        <ConfirmPopover
          title="Bağlantı kaldırılsın mı?"
          confirmLabel="Bağlantıyı kaldır"
          cancelLabel="Vazgeç"
          onConfirm={() => undefined}
        >
          <button type="button">Bağlantıyı kaldır</button>
        </ConfirmPopover>
        <input aria-label="Not" />
      </>,
    );
    const trigger = screen.getByRole('button', { name: 'Bağlantıyı kaldır' });
    trigger.focus();
    fireEvent.click(trigger);
    expect(await screen.findByRole('button', { name: 'Vazgeç' })).toBeInTheDocument();
    const field = screen.getByRole('textbox', { name: 'Not' });
    fireEvent.mouseDown(field);
    field.focus();
    fireEvent.click(field);
    await nextFrames();
    expect(field).toHaveFocus();
  });

  it('a dialog removed from the page while open returns focus to its opener', async () => {
    function Screen() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Profili değiştir
          </button>
          {open && (
            <ActionDialog open title="Profil" onCancel={() => setOpen(false)}>
              <button type="button" onClick={() => setOpen(false)}>
                İçeriden kapat
              </button>
            </ActionDialog>
          )}
        </>
      );
    }
    render(<Screen />);
    const opener = screen.getByRole('button', { name: 'Profili değiştir' });
    opener.focus();
    fireEvent.click(opener);
    const inside = await screen.findByRole('button', { name: 'İçeriden kapat' });
    inside.focus();
    fireEvent.click(inside);
    await waitFor(() => expect(opener).toHaveFocus());
  });
});
