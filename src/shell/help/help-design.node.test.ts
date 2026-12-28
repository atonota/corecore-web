// AJA-6226: G-137 tasarımı ile kod arasındaki farklar (AJA-6225, 13. bölüm).
// Vitest `css: false` ile çalışır. Stil dosyaları Node ile okunur.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import shared from '../../../design/shared/tokens.json';

const read = (path: string) =>
  readFileSync(`${process.cwd()}/${path}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const shellCss = read('src/shell/shell.css');
const panelCss = read('src/shell/help/help-panel.css');

/** Seçicinin ilk kural gövdesini döner. Seçici satır başında ya da virgül listesinde olabilir. */
function rule(source: string, selector: string): string {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|\\n)${esc}\\s*\\{([^}]*)\\}`).exec(source)?.[1] ?? '';
}

describe('F1: odak çizgisinin rengi ortak odak tokenıdır', () => {
  it('kabuğun ortak alt çizgisi focus-indicator-color kullanır', () => {
    // Bu kural kulakçık, işaretler ve kabuğun bütün simge düğmeleri için ortaktır.
    const shared = /\.shell-item::after,[\s\S]*?\.shell-help-page::after\s*\{([^}]*)\}/.exec(
      shellCss,
    )?.[1];
    expect(shared).toBeDefined();
    expect(shared).toMatch(/background:\s*var\(--shell-focus, var\(--focus-indicator-color\)\);/);
  });

  it('kabukta odak göstergesi birincil rengi kullanmaz', () => {
    // Birincil renk açık temada beyaz zeminde 3:1 karşıtlığı sağlamaz.
    expect(rule(shellCss, '.shell-hd-chip-x::after')).toMatch(
      /background:\s*var\(--shell-focus, var\(--focus-indicator-color\)\);/,
    );
    expect(shellCss).not.toMatch(/focus-line\)\)\s*0\s*var\(--shell-pri\)/);
  });
});

describe('F2: kulakçığın dokunma alanı içeriğe binmez', () => {
  it('içerik sağda dokunma alanı tokenı kadar yer bırakır', () => {
    expect(rule(shellCss, '.shell-main')).toMatch(/padding-inline-end:\s*var\(--hit-target\);/);
  });

  it('kulakçığın görünen genişliği ortak boşluk tokenıdır', () => {
    expect(shellCss).toMatch(/--shell-help-tab-w:\s*var\(--space-xl\);/);
  });
});

describe('F5: panel geçişi orta süre tokenını kullanır', () => {
  it('panel solması rail süresini kullanmaz', () => {
    const panel = rule(shellCss, '.shell-help');
    expect(panel).toMatch(/opacity var\(--motion-duration-mid\) var\(--motion-easing-standard\)/);
    expect(panel).toMatch(/display var\(--motion-duration-mid\) allow-discrete/);
    expect(panel).not.toMatch(/--shell-rail-dur/);
  });
});

describe('F6: boşluklar ortak tokenlardan gelir', () => {
  it('liste satırları arası space-xxs olur', () => {
    expect(rule(panelCss, '.shell-help-tasks')).toMatch(/gap:\s*var\(--space-xxs\);/);
  });

  it('sayfa işaretinde simge ile yazı arası space-xs, yatay iç boşluk space-sm olur', () => {
    const page = rule(shellCss, '.shell-help-page');
    expect(page).toMatch(/gap:\s*var\(--space-xs\);/);
    expect(page).toMatch(/padding:\s*0 var\(--space-sm\);/);
  });

  it('panel başlığı, gövdesi ve bölümleri ortak boşluk tokenlarını kullanır', () => {
    expect(rule(panelCss, '.shell-help-head')).toMatch(
      /padding:\s*var\(--space-sm\) var\(--space-md\);/,
    );
    const body = rule(panelCss, '.shell-help-body');
    expect(body).toMatch(/gap:\s*var\(--space-lg\);/);
    expect(body).toMatch(/padding:\s*var\(--space-md\);/);
    expect(rule(panelCss, '.shell-help-sec')).toMatch(/gap:\s*var\(--space-xs\);/);
  });

  it('yardım stillerinde 2, 6 ve 10 px boşluk değişkeni yoktur', () => {
    const help = `${panelCss}\n${rule(shellCss, '.shell-help-page')}\n${rule(shellCss, '.shell-help-page::after')}`;
    expect(help).not.toMatch(/--shell-space-(?:2xs|sm|ml)\b/);
  });
});

describe('F7: panel genişliği ve içerik eşiği ortak tokendır', () => {
  it('iki token ortak token dosyasındadır', () => {
    expect(shared.light['help-panel-width']).toBe('280px');
    expect(shared.light['content-min-width']).toBe('600px');
  });

  it('kabuk panel genişliğini ortak tokendan okur', () => {
    const dock = rule(shellCss, ".shell[data-layout='wide'][data-help='dock']");
    expect(dock).toMatch(/var\(--help-panel-width\)/);
    expect(shellCss).not.toMatch(/--shell-help-w\b/);
  });
});

describe('F10: kulakçığın üzerine gelme rengi', () => {
  it('üzerine gelince zemin color-bg-button-hover olur', () => {
    expect(rule(shellCss, '.shell-help-tab:hover')).toMatch(
      /background:\s*var\(--color-bg-button-hover\);/,
    );
  });
});
