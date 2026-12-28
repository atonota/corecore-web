import { render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { GenUI } from '../GenUI';
import type { GenUIBlock } from '../types';

import {
  createFormatter,
  LanguageProvider,
  readBootLocale,
  type Formatter,
  type SiteFormatting,
} from '@/app/locale';
import type * as LocaleModuleNs from '@/app/locale';
import { loadUserLocale } from '@/app/view-data';
import { danger } from '@/design';

type LocaleModule = typeof LocaleModuleNs;

/**
 * CW-P11: chart and indicator numbers follow the language. The rise colour follows the boot data.
 * The French formatter stands in for a language the panel does not offer yet.
 */
const formatOverride = vi.hoisted(() => ({ current: undefined as Formatter | undefined }));

vi.mock('@/app/locale', async (importOriginal) => {
  const actual = await importOriginal<LocaleModule>();
  return {
    ...actual,
    useFormat: () => {
      const real = actual.useFormat();
      return formatOverride.current ?? real;
    },
  };
});

afterEach(() => {
  formatOverride.current = undefined;
});

const chart: GenUIBlock = {
  type: 'chart',
  title: 'Satış',
  bars: [
    { label: 'Ocak', value: 1234.5 },
    { label: 'Şubat', value: 800 },
  ],
};

const kpis: GenUIBlock = {
  type: 'kpis',
  items: [
    { label: 'Gelir', value: '482', delta: 3.2, unit: '%' },
    { label: 'İade', value: '12', delta: -1.4, unit: '%', goodWhen: 'down' },
  ],
};

function ui(locale: string, formatting?: SiteFormatting) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <LanguageProvider initialLanguage={locale} initialFormatting={formatting}>
        {children}
      </LanguageProvider>
    );
  };
}

const ignore = () => 'accepted' as const;

describe('CW-P11-A grafik sayısı dile göre yazılır', () => {
  it('tr-TR dilinde 1234.5 değeri 1.234,5 yazılır', () => {
    const { container } = render(<GenUI blocks={[chart]} onAction={ignore} />, {
      wrapper: ui('tr-TR'),
    });
    const values = [...container.querySelectorAll('.genui-bar-v')].map((el) => el.textContent);
    expect(values).toEqual(['1.234,5', '800']);
  });

  it('ekran okuyucu metni katalogdan gelir ve biçimli sayıyı taşır', () => {
    render(<GenUI blocks={[chart]} onAction={ignore} />, { wrapper: ui('en-GB') });
    expect(screen.getByRole('img')).toHaveAccessibleName('Satış: Ocak: 1,234.5 and Şubat: 800');
  });

  it('Türkçe ekran okuyucu metni Türkçe katalogdan gelir', () => {
    render(<GenUI blocks={[chart]} onAction={ignore} />, { wrapper: ui('tr') });
    expect(screen.getByRole('img')).toHaveAccessibleName('Satış: Ocak: 1.234,5 ve Şubat: 800');
  });
});

describe('CW-P11-B göstergedeki değişim dile göre yazılır', () => {
  it('fr-FR dilinde 3.2 değişimi +3,2 yazılır', () => {
    const base = createFormatter({ language: 'en' });
    formatOverride.current = {
      ...base,
      intl: 'fr-FR',
      number: (value, options) => new Intl.NumberFormat('fr-FR', options).format(value),
    };
    const { container } = render(<GenUI blocks={[kpis]} onAction={ignore} />, {
      wrapper: ui('en-GB'),
    });
    const deltas = [...container.querySelectorAll('.genui-delta')].map((el) => el.textContent);
    expect(deltas).toEqual(['+3,2%', '-1,4%']);
  });

  it('tr-TR dilinde işaret korunur ve ok ikonu kalır', () => {
    const { container } = render(<GenUI blocks={[kpis]} onAction={ignore} />, {
      wrapper: ui('tr-TR'),
    });
    const deltas = [...container.querySelectorAll('.genui-delta')];
    expect(deltas.map((el) => el.textContent)).toEqual(['+3,2%', '-1,4%']);
    for (const delta of deltas) expect(delta.querySelector('svg')).not.toBeNull();
  });
});

describe('CW-P11-C artış rengi açılış verisinden gelir', () => {
  const red = { increase: 'red', decrease: 'green' } as const;

  it('açılış verisi artışı kırmızı isterse artış --color-rise ile çizilir ve ok kalır', () => {
    const { container } = render(<GenUI blocks={[kpis]} onAction={ignore} />, {
      wrapper: ui('en-GB', { trend_colors: red }),
    });
    const root = container.querySelector<HTMLElement>('.genui')!;
    expect(root).toHaveAttribute('data-rise', 'red');
    expect(root.style.getPropertyValue('--ai-trend-red-light')).toBe(danger.light.color);
    expect(root.style.getPropertyValue('--ai-trend-red-dark')).toBe(danger.dark.color);
    const [up, down] = [...container.querySelectorAll('.genui-delta')];
    expect(up).toHaveClass('is-rise');
    expect(down).toHaveClass('is-fall');
    expect(up!.querySelector('svg')).not.toBeNull();
    expect(within(up as HTMLElement).getByText('+3.2%')).toBeInTheDocument();
  });

  it('alan yoksa bugünkü iyi ve kötü rengi kalır', () => {
    const { container } = render(<GenUI blocks={[kpis]} onAction={ignore} />, {
      wrapper: ui('en-GB'),
    });
    const [up, down] = [...container.querySelectorAll('.genui-delta')];
    expect(up).toHaveClass('is-good');
    expect(down).toHaveClass('is-good');
    expect(up).not.toHaveClass('is-rise');
    expect(container.querySelector('.genui')).not.toHaveAttribute('data-rise');
  });

  it('sıfır değişim işaretsiz yazılır, yön oku yerine düz çizgi görünür', () => {
    const flat: GenUIBlock = { type: 'kpis', items: [{ label: 'Stok', value: '5', delta: 0 }] };
    const { container } = render(<GenUI blocks={[flat]} onAction={ignore} />, {
      wrapper: ui('en-GB', { trend_colors: red }),
    });
    const delta = container.querySelector('.genui-delta')!;
    expect(delta).toHaveTextContent(/^0$/);
    expect(delta).not.toHaveClass('is-rise');
    expect(delta).not.toHaveClass('is-fall');
    expect(delta.querySelector('svg')).not.toBeNull();
  });

  it('açılış verisindeki trend_colors alanı okunur, bozuk değer atılır', () => {
    expect(readBootLocale({ trend_colors: red }).trend_colors).toEqual(red);
    expect(readBootLocale({ trend_colors: { increase: 'red' } }).trend_colors).toBeUndefined();
    expect(
      readBootLocale({ trend_colors: { increase: 'red', decrease: 'blue' } }).trend_colors,
    ).toBeUndefined();
    expect(
      readBootLocale({ trend_colors: { increase: 'red', decrease: 'red' } }).trend_colors,
    ).toBeUndefined();
  });

  it('loadUserLocale artış rengini açılış verisinden taşır', async () => {
    const api = {
      getBootstrap: () =>
        Promise.resolve({
          user: { name: 'u@example.test', language: 'en' },
          formatting: { time_zone: 'Asia/Tokyo', currency: null },
          languages: [],
          locale: { region: 'JP', trend_colors: red },
        }),
    } as unknown as Parameters<typeof loadUserLocale>[0];
    const locale = await loadUserLocale(api, 'u@example.test');
    expect(locale?.trend_colors).toEqual(red);
  });
});
