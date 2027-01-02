import type { Page } from '@playwright/test';
import { expect, test } from '../../../../tests/setup/playwright-fixtures';

/**
 * CW-P191: the same record gets a newer form definition while a draft is open. A language change
 * reads the definition again. The test removes one field from that answer, as a lost right does.
 */
const RECORD = `/ornek/${encodeURIComponent('örnek-kayıt')}/ORNEK-0003?size=20`;
const FIRST_LOAD = { timeout: 20_000 };
const record = (page: Page) => page.locator('[data-record-part="record"]');
const title = (page: Page) => record(page).getByRole('textbox', { name: /Örnek başlık/ });
const note = (page: Page) => record(page).getByRole('textbox', { name: 'Açıklama' });
const compact = (page: Page) => {
  const v = page.viewportSize();
  return !!v && (v.width <= 767 || v.height <= 499);
};

/** While `window.__dropNote` is set, the form definition comes without the note field. */
async function dropNoteOnDemand(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const send = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      const response = await send(input, init);
      const flags = window as unknown as { __dropNote?: boolean };
      if (!flags.__dropNote || !url.includes('meta.get_doctype') || response.status !== 200)
        return response;
      const body = (await response.json()) as {
        message: { schema: { fields: { fieldname: string }[] } };
      };
      const fields = body.message.schema.fields.filter((f) => f.fieldname !== 'aciklama');
      body.message.schema.fields = fields;
      return new Response(JSON.stringify(body), { status: 200, headers: response.headers });
    };
  });
}

async function chooseLanguage(page: Page, name: string): Promise<void> {
  const drawer = page.getByRole('dialog', { name: /^(Menü|Menu)$/ });
  if (compact(page)) await page.getByRole('button', { name: /^(Menüyü aç|Open menu)$/ }).click();
  await page.locator('.shell-lang .ant-select-selector').click();
  await page.locator('.ant-select-item-option', { hasText: name }).click();
  if (compact(page) && (await drawer.isVisible())) {
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
  }
}

const overflowX = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const text of ['100%', '200%'] as const) {
  test(`CW-P191 yenilenen şema taslağı korur, yetkisi kalkan alanı çıkarır (metin ${text})`, async ({
    page,
  }) => {
    await dropNoteOnDemand(page);
    await page.goto(RECORD);
    if (text === '200%')
      await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await expect(title(page)).toHaveValue('Örnek veri 3', FIRST_LOAD);
    const layout = await page.locator('[data-record-layout]').getAttribute('data-record-layout');
    // A wide window opens the record beside its list. A phone and large text open the full page.
    const wide = !compact(page) && (page.viewportSize()?.width ?? 0) >= 1440;
    if (text === '100%') expect(layout).toBe(wide ? 'side' : 'page');
    const stored = await note(page).inputValue();
    await title(page).fill('Örnek taslak');
    await note(page).fill('Gizli taslak');

    await page.evaluate(() => ((window as unknown as { __dropNote: boolean }).__dropNote = true));
    await chooseLanguage(page, 'English');
    await expect(note(page)).toHaveCount(0);
    await expect(title(page)).toHaveValue('Örnek taslak');
    expect(await overflowX(page)).toBeLessThanOrEqual(0);

    // The right comes back: the field shows the stored value, not the old draft.
    await page.evaluate(() => ((window as unknown as { __dropNote: boolean }).__dropNote = false));
    await chooseLanguage(page, 'Türkçe');
    await expect(note(page)).toHaveValue(stored);
    await expect(title(page)).toHaveValue('Örnek taslak');
    await title(page).focus();
    await expect(title(page)).toBeFocused();
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
  });
}
