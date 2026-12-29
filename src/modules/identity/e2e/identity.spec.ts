// The "Identity" page in the browser, against the mock server (`src/mocks/identity.ts`).
// 320 px first, then the other sizes. The projects of `playwright.config.ts` give the sizes.
import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';

import { expect, test } from '../../../../tests/setup/playwright-fixtures';

const SHOP = /örnek mağaza/;
const FOREIGN_CLIENT_ID = `idpass-${'3'.repeat(32)}`;

async function open(page: Page, scenario?: string, scheme: 'light' | 'dark' = 'light') {
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
  if (scenario)
    await page.addInitScript(
      (name) => sessionStorage.setItem('atonota.mock-senaryo', name),
      scenario,
    );
  await page.goto('/identity');
  await expect(page.getByRole('heading', { level: 1, name: 'Kimlik' })).toBeVisible();
}

async function openShop(page: Page) {
  await page.getByRole('button', { name: SHOP }).click();
  await expect(page.getByRole('heading', { level: 2, name: SHOP })).toBeVisible();
  await expect(page.getByText('ayse@example.test')).toBeVisible();
  await addressesRead(page);
}

/** The form for a new application. The usage is the last answer of the list. */
async function openForm(page: Page) {
  await expect(page.getByText('1.240')).toBeVisible();
  await page.getByRole('button', { name: 'Uygulama ekle' }).click();
}

/**
 * `fill` moves the focus, writes the value and sends the event in one step. In WebKit a drawing
 * that waits at that moment writes the old value back first, and the new value is lost. A key press
 * cannot meet such a drawing: 0 of 225 typed runs lost a value, 8 of 174 filled runs did. So the
 * tests fill a field only when the answers of the page are on the screen.
 */
async function addressesRead(page: Page) {
  await expect(
    page.getByRole('listitem').getByText('https://magaza.example.test/giris/donus'),
  ).toBeVisible();
}

/** No sideways scroll, no text under 14 px and no text wider than its own box. */
async function expectReadable(page: Page) {
  const result = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    wide: Array.from(document.querySelectorAll('.identity-page *'))
      .filter((item) => item.getBoundingClientRect().right > document.documentElement.clientWidth)
      .map((item) => item.outerHTML.slice(0, 160)),
    small: Array.from(document.querySelectorAll('.identity-page *'))
      .filter((item) => item.getBoundingClientRect().width > 0)
      .filter((item) => Number.parseFloat(getComputedStyle(item).fontSize) < 14)
      .map((item) => item.outerHTML.slice(0, 80)),
    spills: Array.from(
      document.querySelectorAll('.identity-page :is(p, li, dd, h2, h3, label, .identity-row)'),
    )
      .filter((item) => item.scrollWidth > item.clientWidth + 1)
      .map((item) => item.outerHTML.slice(0, 80)),
  }));
  expect(result).toEqual({ overflow: 0, wide: [], small: [], spills: [] });
}

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).include('main').analyze();
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)).toEqual([]);
}

async function chooseOrganization(page: Page, name: string) {
  // antd draws the chosen value over the input, so the click goes to the visible control.
  await page.locator('.ant-select', { has: page.getByRole('combobox', { name: 'Kurum' }) }).click();
  await page.locator('.ant-select-item-option', { hasText: name }).click();
}

for (const scheme of ['light', 'dark'] as const) {
  test(`liste ve ayrıntı taşmaz, erişilebilirlik kurallarına uyar (${scheme})`, async ({
    page,
  }) => {
    await open(page, undefined, scheme);
    await expect(page.getByRole('button', { name: SHOP })).toBeVisible();
    await expect(page.getByText('1.240')).toBeVisible();
    await expect(page.getByText('10.000 kişi')).toBeVisible();
    await expect(page.getByText('Aralık 2026', { exact: true })).toBeVisible();
    await expectReadable(page);
    await expectAccessible(page);
    await page.getByRole('button', { name: 'Uygulama ekle' }).click();
    await expect(page.getByLabel('Uygulama adı')).toBeFocused();
    await expectReadable(page);
    await expectAccessible(page);
    await page.getByRole('button', { name: 'İptal' }).click();
    await openShop(page);
    await expectReadable(page);
    await expectAccessible(page);
  });
}

/**
 * Doubles every text on the page. The sizes are in px, so a larger root size changes nothing.
 * Returns the ratio of the new and the old size of every text in the page content.
 */
async function doubleText(page: Page) {
  return page.evaluate(() => {
    const items = Array.from(document.querySelectorAll<HTMLElement>('body *'));
    const sizes = items.map((item) => {
      const style = getComputedStyle(item);
      return [Number.parseFloat(style.fontSize), Number.parseFloat(style.lineHeight)] as const;
    });
    items.forEach((item, index) => {
      const [font, line] = sizes[index] ?? [0, 0];
      item.style.setProperty('font-size', `${font * 2}px`, 'important');
      if (line) item.style.setProperty('line-height', `${line * 2}px`, 'important');
    });
    return items
      .map((item, index) => ({ item, before: sizes[index]?.[0] ?? 0 }))
      .filter(({ item }) => item.closest('.identity-page') && item.textContent?.trim())
      .map(({ item, before }) => Number.parseFloat(getComputedStyle(item).fontSize) / before);
  });
}

/**
 * Text that its own box cuts, and buttons whose label is larger than the button. The touch area
 * of a button is wider than the button on purpose, so its label is measured.
 */
async function cutText(page: Page) {
  return page.locator('.identity-page').evaluate((root) =>
    Array.from(root.querySelectorAll<HTMLElement>('p, li, dt, dd, h2, h3, label, div'))
      .filter((item) => item.innerText?.trim())
      // The touch area of a button also widens the boxes around it.
      .filter((item) => !item.querySelector('.ant-btn'))
      .filter(
        (item) =>
          item.scrollWidth > item.clientWidth + 1 &&
          getComputedStyle(item).display !== 'inline' &&
          item.clientWidth > 0,
      )
      .concat(
        Array.from(root.querySelectorAll<HTMLElement>('.ant-btn, .identity-row')).filter((item) => {
          const box = item.getBoundingClientRect();
          return Array.from(item.children).some((child) => {
            const label = child.getBoundingClientRect();
            return label.bottom > box.bottom + 1 || label.right > box.right + 1;
          });
        }),
      )
      .map((item) => item.outerHTML.slice(0, 120)),
  );
}

for (const [name, scenario, detail] of [
  ['liste', undefined, false],
  ['ayrıntı', undefined, true],
  ['hesap yok', 'kimlik-hesap-yok', false],
] as const) {
  test(`yazı iki kat büyüyünce metin kesilmez, sayfa yana kaymaz: ${name}`, async ({
    page,
  }, testInfo) => {
    await open(page, scenario);
    if (detail) await openShop(page);
    else if (!scenario) await expect(page.getByText('8.760')).toBeVisible();
    else await expect(page.getByRole('link', { name: /Kimlik hizmetini aç/ })).toBeVisible();
    const ratios = await doubleText(page);
    expect(ratios.length).toBeGreaterThan(3);
    expect(ratios.filter((ratio) => Math.abs(ratio - 2) > 0.01)).toEqual([]);
    await testInfo.attach('text-200', { body: await page.screenshot(), contentType: 'image/png' });
    expect(await cutText(page)).toEqual([]);
    const right = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.identity-page *'))
        .filter((item) => item.getBoundingClientRect().right > document.documentElement.clientWidth)
        .map((item) => item.outerHTML.slice(0, 120)),
    );
    expect(right).toEqual([]);
  });
}

test('uygulama ve dönüş adresi eklenir', async ({ page }) => {
  await open(page);
  await openForm(page);
  await page.getByLabel('Uygulama adı').fill('Yeni örnek uygulama');
  await page.getByRole('button', { name: 'Ekle', exact: true }).dblclick();
  await expect(page.getByText('Uygulama eklendi. Şimdi dönüş adresini ekleyin.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Uygulamalara dön' })).toBeFocused();
  // The answers are on the screen, so `fill` is safe. See `addressesRead`.
  await expect(page.getByText('Henüz dönüş adresi yok.')).toBeVisible();

  const address = page.getByLabel('Yeni adres');
  for (const [value, reason] of [
    ['http://localhost:5173/donus', /localhost adresi kullanılamaz/],
    ['https://yeni.example.test', /yol eksik/],
  ] as const) {
    await address.fill(value);
    await page.getByRole('button', { name: 'Adresi ekle' }).click();
    await expect(page.getByText(reason)).toBeVisible();
    await expect(address).toHaveValue(value);
    await expect(address).toBeFocused();
  }
  await expectReadable(page);
  await address.fill('https://yeni.example.test/donus');
  await address.press('Enter');
  await expect(page.getByText('Adres eklendi.')).toBeVisible();
  await expect(
    page.getByRole('listitem').getByText('https://yeni.example.test/donus'),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Uygulamalara dön' }).click();
  // The double click made one application, not two.
  await expect(page.getByRole('button', { name: /Yeni örnek uygulama/ })).toHaveCount(1);
});

test('ekleme sırasında liste araya girmez, ikinci dokunuş başka uygulama açmaz', async ({
  page,
}) => {
  await open(page);
  await openForm(page);
  await page.getByLabel('Uygulama adı').fill('Yeni örnek uygulama');
  // Every state of the page between the first tap and the new application.
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    new MutationObserver(() => {
      const form = !!document.querySelector('.identity-page form');
      seen.push(form ? 'form' : 'list');
    }).observe(document.body, { childList: true, subtree: true });
  });
  await page.getByRole('button', { name: 'Ekle', exact: true }).dblclick();
  await expect(page.getByRole('heading', { level: 2, name: 'Yeni örnek uygulama' })).toBeVisible();
  const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen);
  expect(new Set(seen)).toEqual(new Set(['form']));
});

test('kayıt sırasında oturum biterse yazılan adres girişten sonra yerindedir', async ({ page }) => {
  const value = 'https://yeni.example.test/donus';
  // The sign-in page is on another server. The test answers for it.
  await page.route('**/realms/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<h1>sign-in page</h1>' }),
  );
  await open(page, 'kimlik-kayitta-oturum-bitti');
  await openShop(page);
  const place = page.url();
  await page.getByLabel('Yeni adres').fill(value);
  await page.getByRole('button', { name: 'Adresi ekle' }).click();
  await expect(page.getByRole('heading', { name: 'sign-in page' })).toBeVisible();
  expect(page.url()).not.toContain('yeni.example');
  // The panel gave its own address as the way back.
  await page.goto(place);
  await expect(page.getByLabel('Yeni adres')).toHaveValue(value);
  await page.reload();
  await expect(page.getByLabel('Yeni adres')).toHaveValue('');
});

test('eski girişte kayıt yapılmaz, bağlantı bu sitenin giriş adresini açar', async ({ page }) => {
  await open(page, 'kimlik-eski-giris');
  await openShop(page);
  await page.getByLabel('Yeni adres').fill('https://yeni.example.test/donus');
  await page.getByRole('button', { name: 'Adresi ekle' }).click();
  await expect(page.getByText(/Kayıt yapılmadı/)).toBeVisible();
  const link = page.getByRole('link', { name: 'Yeniden giriş yap' });
  const url = new URL((await link.getAttribute('href')) ?? '');
  expect(url.origin).toBe(new URL(page.url()).origin);
  expect(url.pathname).toBe('/api/method/sign_in.start');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    prompt: 'login',
    max_age: '0',
    acr_values: 'employee',
    redirect_to: `/identity?organization=org-0001&application=idpass-${'8'.repeat(32)}`,
  });
  await expect(page.getByRole('listitem').getByText('https://yeni.example.test')).toHaveCount(0);
  await expectReadable(page);
  await expectAccessible(page);
});

test('yeniden girişten sonra aynı uygulama açılır', async ({ page }) => {
  await page.goto(`/identity?organization=org-0002&application=idpass-${'2'.repeat(32)}`);
  await expect(
    page.getByRole('heading', { level: 2, name: 'Kitap okuma uygulaması' }),
  ).toBeVisible();
  // A number that the person may not see opens nothing.
  await page.goto(`/identity?organization=org-0001&application=${FOREIGN_CLIENT_ID}`);
  await expect(page.getByRole('button', { name: SHOP })).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/gizli/);
});

test('hatadan sonra panelde başka sayfaya giden kişi eski değeri görmez', async ({ page }) => {
  await open(page, 'kimlik-eski-giris');
  await openShop(page);
  await page.getByLabel('Yeni adres').fill('https://yeni.example.test/donus');
  await page.getByRole('button', { name: 'Adresi ekle' }).click();
  await expect(page.getByText(/Kayıt yapılmadı/)).toBeVisible();
  const kept = () => page.evaluate(() => sessionStorage.getItem('identity.draft'));
  expect(await kept()).toContain('yeni.example.test');
  await page.getByRole('link', { name: 'Bekleyenler' }).filter({ visible: true }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Kimlik' })).toHaveCount(0);
  expect(await kept()).toBeNull();
  await page.goBack();
  await expect(page.getByLabel('Yeni adres')).toHaveValue('');
});

const ACCEPT_ADDRESS = 'https://kimlik.example.test/invitations';

/** The browsers ask for the clipboard in different ways, so the test takes the copied text itself. */
async function watchCopies(page: Page) {
  await page.addInitScript(() => {
    const copies: string[] = [];
    Object.assign(window, { copies });
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: (text: string) => Promise.resolve(void copies.push(text)) },
    });
  });
  return () => page.evaluate(() => (window as unknown as { copies: string[] }).copies);
}

for (const scheme of ['light', 'dark'] as const) {
  test(`kurumun sahibi davet gönderir ve kabul adresini kopyalar (${scheme})`, async ({ page }) => {
    const copies = await watchCopies(page);
    await open(page, undefined, scheme);
    await openShop(page);
    await expect(page.getByText('Kabul edildi')).toBeVisible();
    const email = page.getByLabel('E-posta adresi');
    const invite = page.getByRole('button', { name: 'Davet et' });

    await email.fill('ad@example');
    await invite.click();
    await expect(page.getByText(/E-posta adresini tam yazın/)).toBeVisible();
    await expect(email).toBeFocused();
    await expectReadable(page);
    await expectAccessible(page);

    await email.fill('yeni@example.test');
    await invite.click();
    await expect(page.getByText(/Davet kaydedildi/)).toBeVisible();
    await expect(page.getByRole('listitem').getByText('yeni@example.test')).toBeVisible();
    await expect(email).toHaveValue('');

    // An earlier invitation keeps its own state.
    await email.fill('ayse@example.test');
    await invite.click();
    await expect(page.getByText(/zaten kabul etti/)).toBeVisible();
    await expect(page.getByRole('listitem').getByText('ayse@example.test')).toHaveCount(1);

    await expect(page.getByText(ACCEPT_ADDRESS, { exact: true })).toBeVisible();
    const copy = page.getByRole('button', { name: 'Kabul adresini kopyala' });
    await copy.click();
    await expect(page.getByText('Adres kopyalandı.')).toBeVisible();
    expect(await copies()).toEqual([ACCEPT_ADDRESS]);
    await expectReadable(page);
    await expectAccessible(page);
  });
}

test('yazı alanları ve seçim kutuları en az 44 piksel yüksektir', async ({ page }) => {
  await open(page);
  const heights = () =>
    page
      .locator('.identity-page :is(.ant-input, .ant-select-selector)')
      .evaluateAll((fields) => fields.map((field) => field.getBoundingClientRect().height));
  await openForm(page);
  const [, name = 0, environment = 0, ...rest] = await heights();
  expect(rest).toEqual([]);
  expect(Math.min(...(await heights()))).toBeGreaterThanOrEqual(44);
  expect(environment).toBeCloseTo(name, 0);
  await page.getByRole('button', { name: 'İptal' }).click();
  await openShop(page);
  expect(Math.min(...(await heights()))).toBeGreaterThanOrEqual(44);
});

test('davet düğmelerinin dokunma alanı en az 44 pikseldir', async ({ page }) => {
  await open(page);
  await openShop(page);
  for (const name of ['Davet et', 'Kabul adresini kopyala']) {
    const button = page.getByRole('button', { name });
    // The touch layer can be larger than the drawn button, so the layer itself is measured.
    const layer = await button.evaluate((item) => {
      const { width, height } = getComputedStyle(item, '::after');
      return [Number.parseFloat(width), Number.parseFloat(height)];
    });
    expect(Math.min(...layer), name).toBeGreaterThanOrEqual(44);
    const hit = await button.evaluate((item) => {
      // The bar at the bottom of a phone must not cover the button.
      item.scrollIntoView({ block: 'center' });
      const box = item.getBoundingClientRect();
      const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
      return [-21.5, 21.5].every((step) => {
        const target = document.elementFromPoint(x, y + step);
        return !!target && item.contains(target);
      });
    });
    expect(hit, name).toBe(true);
  }
});

test('davet yalnız klavyeyle gönderilir, adres klavyeyle kopyalanır', async ({
  page,
  browserName,
}) => {
  const copies = await watchCopies(page);
  await open(page);
  const look = (target: Locator) =>
    target.evaluate((element) => {
      const style = getComputedStyle(element);
      return { outline: style.outlineStyle, mark: style.boxShadow + style.backgroundImage };
    });
  /** Goes on with Tab until the target has the focus. */
  const tabTo = async (target: Locator) => {
    await expect(target).toBeVisible();
    for (let step = 0; step < 60; step += 1) {
      await page.keyboard.press('Tab');
      if (await target.evaluate((element) => element === document.activeElement)) return;
      // Safari's default setting skips buttons on Tab. There Tab only turns on the visible focus.
      if (browserName === 'webkit' && (await target.evaluate((x) => x.tagName === 'BUTTON'))) {
        await target.focus();
        return;
      }
    }
    await expect(target).toBeFocused();
  };
  const row = page.getByRole('button', { name: SHOP });
  await tabTo(row);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Uygulamalara dön' })).toBeFocused();
  await addressesRead(page);
  await expect(page.getByText('ayse@example.test')).toBeVisible();

  const invite = page.getByRole('button', { name: 'Davet et' });
  const copy = page.getByRole('button', { name: 'Kabul adresini kopyala' });
  const rest = { invite: await look(invite), copy: await look(copy) };
  await tabTo(page.getByLabel('E-posta adresi'));
  await page.keyboard.type('yeni@example.test');
  await tabTo(invite);
  await expect.poll(async () => (await look(invite)).mark).not.toBe(rest.invite.mark);
  expect((await look(invite)).outline).toBe('none');
  await page.keyboard.press('Enter');
  await expect(page.getByText(/Davet kaydedildi/)).toBeVisible();
  await expect(invite).toBeFocused();
  await tabTo(copy);
  await expect.poll(async () => (await look(copy)).mark).not.toBe(rest.copy.mark);
  expect((await look(copy)).outline).toBe('none');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Adres kopyalandı.')).toBeVisible();
  await expect(copy).toBeFocused();
  expect(await copies()).toEqual([ACCEPT_ADDRESS]);
});

test('yazı iki kat büyüyünce davet iletileri taşmaz', async ({ page }) => {
  await watchCopies(page);
  const invite = async (value: string) => {
    await page.getByLabel('E-posta adresi').fill(value);
    await page.getByRole('button', { name: 'Davet et' }).click();
  };
  const expectWhole = async () => {
    const ratios = await doubleText(page);
    expect(ratios.filter((ratio) => Math.abs(ratio - 2) > 0.01)).toEqual([]);
    expect(await cutText(page)).toEqual([]);
    // Only the page content is measured. The frame of the panel has its own tests.
    const wide = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.identity-page *'))
        .filter((item) => item.getBoundingClientRect().right > document.documentElement.clientWidth)
        .map((item) => item.outerHTML.slice(0, 120)),
    );
    expect(wide).toEqual([]);
  };
  await open(page);
  await openShop(page);
  await invite('yeni@example.test');
  await expect(page.getByText(/Davet kaydedildi/)).toBeVisible();
  // The second invitation of the same person has the longest text.
  await invite('yeni@example.test');
  await expect(page.getByText(/Yeni e-posta göndermedik/)).toBeVisible();
  await page.getByRole('button', { name: 'Kabul adresini kopyala' }).click();
  await expect(page.getByText('Adres kopyalandı.')).toBeVisible();
  await expectWhole();
  // A refused e-mail, with a fresh page in the usual size.
  await open(page, 'kimlik-eposta-siniri');
  await openShop(page);
  await expect(page.getByText('E-posta gönderilemedi. Kişiyi yeniden davet edin.')).toBeVisible();
  await invite('yeni@example.test');
  await expect(page.getByText(/24 saatlik e-posta sınırınız doldu/)).toBeVisible();
  await expect(page.getByText(/sonucu bilinmiyor/)).toHaveCount(0);
  await expectReadable(page);
  await expectAccessible(page);
  await expectWhole();
  // The unknown result, with a fresh page in the usual size.
  await open(page, 'kimlik-gec-kayit');
  await openShop(page);
  await invite('yeni@example.test');
  await expect(page.getByText(/Liste birazdan yeniden okunacak/)).toBeVisible();
  await expectWhole();
});

test('yeniden girişten sonra yazılan e-posta kendi alanındadır', async ({ page }) => {
  await open(page, 'kimlik-eski-giris');
  await openShop(page);
  await page.getByLabel('E-posta adresi').fill('yeni@example.test');
  await page.getByRole('button', { name: 'Davet et' }).click();
  await expect(page.getByText(/Kayıt yapılmadı/)).toBeVisible();
  await expect(page.getByRole('listitem').getByText('yeni@example.test')).toHaveCount(0);
  await page.evaluate(() =>
    document.addEventListener('click', (event) => event.preventDefault(), { once: true }),
  );
  const link = page.getByRole('link', { name: 'Yeniden giriş yap' });
  const back = new URL((await link.getAttribute('href')) ?? '').searchParams.get('redirect_to');
  expect(back).not.toContain('yeni@');
  await link.click();
  await page.goto(back ?? '');
  await expect(page.getByLabel('E-posta adresi')).toHaveValue('yeni@example.test');
  await expect(page.getByLabel('E-posta adresi')).toBeFocused();
  await expect(page.getByLabel('Yeni adres')).toHaveValue('');
});

for (const [name, label, action, value, done] of [
  ['adres', 'Yeni adres', 'Adresi ekle', 'https://yeni.example.test/donus', 'Adres eklendi.'],
  ['davet', 'E-posta adresi', 'Davet et', 'yeni@example.test', /Davet listede var/],
] as const) {
  test(`geç kaydedilen ${name} sonradan okunur, yazma yinelenmez`, async ({ page }) => {
    // The clock of the page is moved by hand. The mock server runs on the same clock.
    await page.clock.install();
    let writes = 0;
    page.on('request', (request) => {
      if (/add_return_address|invite_member/.test(request.url())) writes += 1;
    });
    await open(page, 'kimlik-gec-kayit');
    await openShop(page);
    const field = page.getByLabel(label);
    await field.fill(value);
    await page.getByRole('button', { name: action }).click();
    await expect(page.getByText(/Liste birazdan yeniden okunacak/)).toBeVisible();
    await expect(field).toHaveValue(value);
    await expect(page.getByRole('listitem').getByText(value)).toHaveCount(0);
    await expectReadable(page);
    await expectAccessible(page);
    await page.clock.runFor(13_000);
    await expect(page.getByText(done)).toBeVisible();
    await expect(page.getByRole('listitem').getByText(value)).toHaveCount(1);
    await expect(field).toHaveValue('');
    await expect(page.getByText(/Liste birazdan yeniden okunacak/)).toHaveCount(0);
    expect(writes).toBe(1);
  });
}

test('geç kaydedilen uygulama sonradan listede görünür, yazma yinelenmez', async ({ page }) => {
  await page.clock.install();
  let writes = 0;
  page.on('request', (request) => {
    if (request.url().includes('register_application')) writes += 1;
  });
  await open(page, 'kimlik-gec-kayit');
  await openForm(page);
  const field = page.getByLabel('Uygulama adı');
  await field.fill('Geç gelen');
  await page.getByRole('button', { name: 'Ekle', exact: true }).click();
  await expect(page.getByText(/Liste birazdan yeniden okunacak/)).toBeVisible();
  await field.press('Enter');
  await expectReadable(page);
  await expectAccessible(page);
  await page.clock.runFor(13_000);
  await expect(page.getByText(/Uygulama listede var/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Geç gelen/ })).toHaveCount(1);
  await expect(field).toHaveValue('');
  await expectReadable(page);
  expect(writes).toBe(1);
});

test('yeniden girişte yazılan adres korunur ve bir kez kullanılır', async ({ page }) => {
  const value = 'https://yeni.example.test/donus';
  await open(page, 'kimlik-eski-giris');
  await openShop(page);
  await page.getByLabel('Yeni adres').fill(value);
  await page.getByRole('button', { name: 'Adresi ekle' }).click();
  // The sign-in itself is outside this test. The browser goes straight to the way back.
  await page.evaluate(() =>
    document.addEventListener('click', (event) => event.preventDefault(), { once: true }),
  );
  const link = page.getByRole('link', { name: 'Yeniden giriş yap' });
  const back = new URL((await link.getAttribute('href')) ?? '').searchParams.get('redirect_to');
  await link.click();
  await page.goto(back ?? '');
  await expect(page.getByLabel('Yeni adres')).toHaveValue(value);
  await expect(page.getByLabel('Yeni adres')).toBeFocused();
  expect(page.url()).not.toMatch(/yeni\.example/);
  await page.reload();
  await expect(page.getByLabel('Yeni adres')).toHaveValue('');
});

test('geri tuşu listeye döner, yenileme açık uygulamayı korur', async ({ page }) => {
  await open(page);
  await openShop(page);
  await page.reload();
  await expect(page.getByRole('heading', { level: 2, name: SHOP })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('button', { name: SHOP })).toBeFocused();
  await page.goForward();
  await expect(page.getByRole('heading', { level: 2, name: SHOP })).toBeVisible();
  await chooseOrganization(page, 'Örnek Kitabevi');
  await page.reload();
  await expect(page.getByRole('button', { name: /Kitap okuma/ })).toBeVisible();
});

/** Contrast of a text and the surface of its row, from the colours that the browser computed. */
async function rowContrast(page: Page) {
  return page.getByRole('button', { name: SHOP }).evaluate((row) => {
    const read = (color: string) => (color.match(/[\d.]+/g) ?? []).map(Number);
    const light = ([r = 0, g = 0, b = 0]: number[]) => {
      const [x = 0, y = 0, z = 0] = [r, g, b].map((part) => {
        const share = part / 255;
        return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * x + 0.7152 * y + 0.0722 * z;
    };
    const surface = read(getComputedStyle(row).backgroundColor);
    return {
      surface: surface.join(),
      ratios: Array.from(row.querySelectorAll('span')).map((item) => {
        const color = read(getComputedStyle(item).color);
        const alpha = color[3] ?? 1;
        const mixed = [0, 1, 2].map(
          (i) => (color[i] ?? 0) * alpha + (surface[i] ?? 0) * (1 - alpha),
        );
        const [low = 0, high = 0] = [light(mixed), light(surface)].sort((a, b) => a - b);
        return (high + 0.05) / (low + 0.05);
      }),
    };
  });
}

for (const scheme of ['light', 'dark'] as const) {
  test(`satırın üzerine gelince ve basınca yazılar okunur (${scheme})`, async ({ page }) => {
    await open(page, undefined, scheme);
    const row = page.getByRole('button', { name: SHOP });
    await expect(row).toBeVisible();
    const rest = await rowContrast(page);
    await row.hover();
    await expect.poll(async () => (await rowContrast(page)).surface).not.toBe(rest.surface);
    const hover = await rowContrast(page);
    expect(await row.evaluate((item) => getComputedStyle(item).transitionDuration)).toBe('0s');
    await page.mouse.down();
    const pressed = await rowContrast(page);
    await page.mouse.move(0, 0);
    await page.mouse.up();
    for (const { ratios } of [rest, hover, pressed]) {
      expect(ratios).toHaveLength(3);
      expect(Math.min(...ratios)).toBeGreaterThanOrEqual(4.5);
    }
  });
}

test('satırın renk geçişi ortak hareket değerlerini kullanır, az hareket isteyende durur', async ({
  page,
}) => {
  await open(page);
  const motion = () =>
    page.getByRole('button', { name: SHOP }).evaluate((row) => {
      const style = getComputedStyle(row);
      return [style.transitionDuration, style.transitionTimingFunction];
    });
  expect((await motion())[0]).toBe('0s');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  expect(await motion()).toEqual(['0.1s', 'cubic-bezier(0.65, 0, 0.35, 1)']);
});

test('yan yana duran bilgi adları aynı hizada başlar', async ({ page }) => {
  await open(page);
  await openShop(page);
  const [first, second] = await page
    .locator('.identity-page .module-context > div')
    .evaluateAll((items) =>
      items.map((item) => ({
        box: item.getBoundingClientRect().top,
        name: item.querySelector('dt')?.getBoundingClientRect().top ?? -1,
        end: item.getBoundingClientRect().bottom,
      })),
    );
  if (!first || !second) throw new Error('two items are expected');
  // On a narrow screen the second item stands under the first one.
  if (second.box < first.end) expect(second.name).toBeCloseTo(first.name, 0);
  else expect(second.name).toBeGreaterThan(first.name);
});

test('140 harflik boşluksuz ad satırdan ve ayrıntıdan taşmaz', async ({ page }) => {
  await open(page);
  await chooseOrganization(page, 'Örnek Kitabevi');
  const row = page.getByRole('button', { name: /BoşluksuzUzun/ });
  await expect(row).toBeVisible();
  const inside = await row.evaluate((item) => {
    const box = item.getBoundingClientRect();
    return Array.from(item.children).every((part) => {
      const { left, right } = part.getBoundingClientRect();
      return left >= box.left && right <= box.right && part.scrollWidth <= part.clientWidth + 1;
    });
  });
  expect(inside).toBe(true);
  await expectReadable(page);
  await row.click();
  await expect(page.getByRole('heading', { level: 2, name: /BoşluksuzUzun/ })).toBeVisible();
  await expectReadable(page);
});

test('uzun kurum adı kapalı kutuda bütün okunur', async ({ page }) => {
  await open(page);
  const name = page.locator('.identity-page .ant-select-selection-item');
  await expect(name).toHaveText(/Anonim Şirketi$/);
  const box = await name.evaluate((item) => {
    const control = item.closest('.ant-select')?.getBoundingClientRect();
    const text = item.getBoundingClientRect();
    return {
      cut: item.scrollWidth > item.clientWidth + 1 || item.scrollHeight > item.clientHeight + 1,
      inside: !!control && text.top >= control.top - 1 && text.bottom <= control.bottom + 1,
    };
  });
  expect(box).toEqual({ cut: false, inside: true });
  await expectReadable(page);
});

test('oturum bitince panel kendisi girişe götürür', async ({ page }) => {
  // The sign-in page is on another server. The test answers for it.
  await page.route('**/realms/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<h1>sign-in page</h1>' }),
  );
  await page.addInitScript(() =>
    sessionStorage.setItem('atonota.mock-senaryo', 'kimlik-oturum-bitti'),
  );
  await page.goto('/identity');
  await expect(page.getByRole('heading', { name: 'sign-in page' })).toBeVisible();
});

test('sonucu bilinmeyen kayıt yinelenmez, liste yeniden okunur', async ({ page }) => {
  await open(page, 'kimlik-sonuc-bilinmiyor');
  await openForm(page);
  await page.getByLabel('Uygulama adı').fill('Yanıtı kaybolan');
  await page.getByRole('button', { name: 'Ekle', exact: true }).click();
  await expect(page.getByText(/Uygulama listede var/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Yanıtı kaybolan/ })).toHaveCount(1);
  await expect(page.getByLabel('Uygulama adı')).toHaveValue('');
});

test('başka kurumun hiçbir verisi görünmez', async ({ page }) => {
  await open(page);
  await openShop(page);
  await chooseOrganization(page, 'Örnek Atölye');
  await expect(page.getByText('Bu işlem için yetkiniz yok. Yöneticinize başvurun.')).toBeVisible();
  // The data of the old organization is gone too.
  await expect(page.locator('main')).not.toContainText(/mağaza|gizli|ayse@/);
  const replies = await page.evaluate(async (client) => {
    const root = '/api/method/platform_core.api.identity_console.';
    return Promise.all(
      [`get_application?client_id=${client}`, `list_invitations?client_id=${client}`].map(
        async (path) => {
          const response = await fetch(root + path);
          return [response.status, await response.text()];
        },
      ),
    );
  }, FOREIGN_CLIENT_ID);
  for (const [status, text] of replies) {
    expect(status).toBe(403);
    expect(text).not.toMatch(/gizli/);
  }
});

test('kurumun sahibi olmayan kişi yalnız okur', async ({ page }) => {
  await open(page);
  await chooseOrganization(page, 'Örnek Kitabevi');
  await page.getByRole('button', { name: /Kitap okuma/ }).click();
  await expect(page.getByText('https://kitap.example.test/donus')).toBeVisible();
  await expect(page.getByText(/kurumun sahibi değilsiniz/)).toBeVisible();
  await expect(page.locator('main').getByRole('textbox')).toHaveCount(0);
  await expectReadable(page);
});

test('klavyeyle uygulama açılır, odak görünür ve geri döner', async ({ page, browserName }) => {
  await open(page);
  const row = page.getByRole('button', { name: SHOP });
  await expect(row).toBeVisible();
  await page.getByRole('button', { name: 'Uygulama ekle' }).focus();
  await page.keyboard.press('Tab');
  // Safari's default setting skips buttons on Tab. There Tab only turns on the visible focus.
  if (browserName === 'webkit') await row.focus();
  await expect(row).toBeFocused();
  const look = await row.evaluate((element) => {
    const style = getComputedStyle(element);
    return { outline: style.outlineStyle, mark: style.boxShadow + style.backgroundImage };
  });
  expect(look.outline).toBe('none');
  expect(look.mark).not.toBe('nonenone');
  await page.keyboard.press('Enter');
  const back = page.getByRole('button', { name: 'Uygulamalara dön' });
  await expect(back).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(row).toBeFocused();
});

for (const [scenario, text] of [
  ['kimlik-kurulmamis', /henüz kurulmadı/],
  ['kimlik-hesap-yok', /henüz hesabınız yok/],
  ['kimlik-yeniden-giris', /yeniden giriş yapmanız gerekiyor/],
  ['kimlik-kurum-yok', /Henüz kurumunuz yok/],
] as const) {
  test(`durum okunur: ${scenario}`, async ({ page }) => {
    await open(page, scenario);
    await expect(page.getByText(text)).toBeVisible();
    await expectReadable(page);
    await expectAccessible(page);
  });
}

test('hesabı olmayan kişi hizmeti yeni sekmede açar', async ({ page }) => {
  await open(page, 'kimlik-hesap-yok');
  const link = page.getByRole('link', { name: /Kimlik hizmetini aç/ });
  await expect(link).toHaveAttribute('href', 'https://kimlik.example.test/');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', /noopener/);
});

test('ilk kurum oluşturulur', async ({ page }) => {
  await open(page, 'kimlik-kurum-yok');
  await page.getByLabel('Kurum adı').fill('Örnek Yeni Kurum');
  await page.getByRole('button', { name: 'Kurum oluştur' }).click();
  await expect(page.getByText('Örnek Yeni Kurum')).toBeVisible();
  await expect(page.getByText('Henüz uygulama yok.')).toBeVisible();
});

/** Everything a person can see or hear in the page content, without the sample names. */
async function contentWords(page: Page) {
  const text = await page.locator('main').evaluate((main) => {
    const parts = [(main as HTMLElement).innerText];
    for (const item of main.querySelectorAll('.identity-page *, .shell-status *'))
      for (const name of ['aria-label', 'title', 'placeholder', 'alt'])
        parts.push(item.getAttribute(name) ?? '');
    return parts.join('\n');
  });
  return text
    .replace(/Örnek Uluslararası.*?Anonim Şirketi/g, '')
    .replace(/Müşteri siparişleri.*?örnek mağaza/g, '');
}
const TURKISH =
  /[çğıöşüÇĞİÖŞÜ]|\b(Kimlik|Kurum|Uygulama|Adres|Davet|Ekle|Test ortam|Bekliyor|Kabul|Yeniden|Deneyin|Sayfa|Hesap|Mod)\b/;

for (const [name, scenario, text] of [
  ['liste', undefined, '10,000 people'],
  ['hesap yok', 'kimlik-hesap-yok', /You have no account/],
  ['kurulmamış', 'kimlik-kurulmamis', /not set up/],
  ['yeniden giriş', 'kimlik-yeniden-giris', /sign in again/],
  ['kurum yok', 'kimlik-kurum-yok', /You have no organization/],
  ['ayrıntı ve hata', 'kimlik-eski-giris', 'December 2026'],
] as const) {
  test(`İngilizce arayüzde Türkçe metin kalmaz: ${name}`, async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem('atonota.mock-dil', 'en'));
    if (scenario)
      await page.addInitScript(
        (value) => sessionStorage.setItem('atonota.mock-senaryo', value),
        scenario,
      );
    await page.goto('/identity');
    await expect(page.getByRole('heading', { level: 1, name: 'Identity' })).toBeVisible();
    // The assistant panel has dates too, so the text is looked for in this section only.
    await expect(page.locator('.identity-page').getByText(text)).toBeVisible();
    if (!scenario) await expect(page.getByText('1,240', { exact: true })).toBeVisible();
    expect(await contentWords(page)).not.toMatch(TURKISH);
    await expectReadable(page);
    if (scenario !== 'kimlik-eski-giris') return;
    await page.getByRole('button', { name: SHOP }).click();
    await expect(page.getByText('Waiting', { exact: true })).toBeVisible();
    await addressesRead(page);
    const address = page.getByLabel('New address');
    await address.fill('https://example.com');
    await address.press('Enter');
    await expect(page.getByText(/The path is missing/)).toBeVisible();
    expect(await contentWords(page)).not.toMatch(TURKISH);
    await address.fill('https://new.example.test/x');
    await address.press('Enter');
    await expect(page.getByRole('link', { name: 'Sign in again' })).toBeVisible();
    // The busy icon has gone from the page and from the name of the button.
    await expect(page.locator('.identity-page .ant-btn svg')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Add address', exact: true })).toBeVisible();
    expect(await contentWords(page)).not.toMatch(TURKISH);
    await expectReadable(page);
    await expectAccessible(page);
  });
}

test('İngilizce arayüzde Türkçe metin kalmaz: davet', async ({ page }) => {
  await watchCopies(page);
  await page.addInitScript(() => sessionStorage.setItem('atonota.mock-dil', 'en'));
  await page.goto('/identity');
  await page.getByRole('button', { name: SHOP }).click();
  await expect(page.getByText('Waiting', { exact: true })).toBeVisible();
  await addressesRead(page);
  const email = page.getByLabel('E-mail address');
  await email.fill('name@example');
  await email.press('Enter');
  await expect(page.getByText(/Type the full e-mail address/)).toBeVisible();
  expect(await contentWords(page)).not.toMatch(TURKISH);
  await email.fill('new@example.test');
  await email.press('Enter');
  await expect(page.getByText(/The invitation is saved/)).toBeVisible();
  await page.getByRole('button', { name: 'Copy invitation page address' }).click();
  await expect(page.getByText('The address was copied.')).toBeVisible();
  expect(await contentWords(page)).not.toMatch(TURKISH);
  await expectReadable(page);
  await expectAccessible(page);
});

test('İngilizce arayüzde "sayfa bulunamadı" ekranı İngilizcedir', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('atonota.mock-dil', 'en'));
  await page.goto('/olmayan/adres/x/y');
  await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
  expect(await page.locator('.shell-status').innerText()).not.toMatch(TURKISH);
});
