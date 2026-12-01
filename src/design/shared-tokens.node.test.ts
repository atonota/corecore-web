// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import sharedFile from '../../design/shared/tokens.json';
import { darkVariables, rootVariables } from './css-variables';
import {
  PANEL_ONLY_NAMES,
  SHARED_NAMES,
  SHARED_SOURCE_FILE,
  buildSharedTokens,
} from './shared-tokens';

const sourceSha = createHash('sha256').update(readFileSync(resolve(__dirname, '../..', SHARED_SOURCE_FILE))).digest('hex');

describe('ortak token dosyası (design/shared/tokens.json)', () => {
  it('günceldir: dosya kaynaktan üretilen nesneye eşittir', () => {
    expect(sharedFile).toEqual(buildSharedTokens(sourceSha));
  });

  it('kaynak dosyanın özetini taşır', () => {
    expect(sharedFile.schema).toBe('shared-tokens/v1');
    expect(sharedFile.source).toEqual({ file: SHARED_SOURCE_FILE, sha256: sourceSha });
  });

  it('ortak listedeki her adı açık bölümde taşır, fazlasını taşımaz', () => {
    expect(Object.keys(sharedFile.light).sort()).toEqual([...SHARED_NAMES].sort());
  });

  it('yalnız panelde kalan adları hiçbir bölümde taşımaz', () => {
    const all = [
      ...Object.keys(sharedFile.light),
      ...Object.keys(sharedFile.dark),
      ...Object.keys(sharedFile.coarse),
      ...Object.keys(sharedFile.reducedMotion),
    ];
    for (const name of PANEL_ONLY_NAMES) expect(all).not.toContain(name);
  });

  it('koyu, dokunmatik ve azaltılmış hareket bölümleri yalnız ortak adları taşır', () => {
    for (const part of [sharedFile.dark, sharedFile.coarse, sharedFile.reducedMotion]) {
      for (const name of Object.keys(part)) expect(SHARED_NAMES).toContain(name);
    }
  });

  it('anahtarlar alfabe sırasıyla yazılır', () => {
    for (const part of [sharedFile.light, sharedFile.dark, sharedFile.coarse, sharedFile.reducedMotion]) {
      const keys = Object.keys(part);
      expect(keys).toEqual([...keys].sort());
    }
  });

  it('panelin CSS değişkeniyle aynı değeri taşır (açık tema)', () => {
    const panel = rootVariables();
    for (const [name, value] of Object.entries(sharedFile.light)) {
      const panelValue = panel[`--${name}`];
      if (panelValue !== undefined) expect([name, value]).toEqual([name, panelValue]);
    }
  });

  it('panelin CSS değişkeniyle aynı değeri taşır (koyu tema)', () => {
    const panel = { ...rootVariables(), ...darkVariables() };
    const dark: Record<string, string> = { ...sharedFile.light, ...sharedFile.dark };
    for (const [name, value] of Object.entries(dark)) {
      const panelValue = panel[`--${name}`];
      if (panelValue !== undefined) expect([name, value]).toEqual([name, panelValue]);
    }
  });

  it('bağlantı rengi iki temada da panelle aynıdır', () => {
    expect(sharedFile.light['color-link']).toBe(rootVariables()['--color-link']);
    expect(sharedFile.light['color-link']).toBe('#006f86');
    expect(sharedFile.dark['color-link']).toBe(darkVariables()['--color-link']);
  });

  it('vurgu rengi, odak kalınlığı ve yazı tipi bilinen değerdedir', () => {
    expect(sharedFile.light['color-primary']).toBe('#00aacc');
    expect(sharedFile.light['focus-indicator-size']).toBe('2px');
    expect(sharedFile.light['font-ui']).toMatch(/^'Outfit Variable', Outfit,/);
  });

  it('açık temada birincil düğme zemini birincil renktir, koyu temada düz zemindir', () => {
    expect(sharedFile.light['primary-bg']).toBe(sharedFile.light['color-primary']);
    expect(sharedFile.dark['primary-bg']).toBe(darkVariables()['--primary-bg']);
  });

  it('dokunmatik ekranda dokunma alanı 48 px olur', () => {
    expect(sharedFile.coarse).toEqual({ 'hit-target': '48px' });
  });

  it('azaltılmış harekette pozitif süreler 0 ms olur', () => {
    expect(sharedFile.reducedMotion).toEqual({
      'motion-duration-fast': '0ms',
      'motion-duration-mid': '0ms',
    });
  });

  it('koyu bölüm yalnız açık temadan farklı değerleri taşır', () => {
    for (const [name, value] of Object.entries(sharedFile.dark)) {
      expect([name, value]).not.toEqual([name, (sharedFile.light as Record<string, string>)[name]]);
    }
  });

  it('kaynak, üretilen dosya ve eski CSS çıktısı her platformda LF satır sonuyla alınır', () => {
    // The digest and the byte-for-byte CSS check read raw bytes. core.autocrlf must not change them.
    const files = [
      SHARED_SOURCE_FILE,
      'design/shared/tokens.json',
      'src/design/__fixtures__/design-css.before.css',
    ];
    const out = execFileSync('git', ['check-attr', 'eol', '--', ...files], {
      cwd: resolve(__dirname, '../..'),
      encoding: 'utf8',
    });
    for (const file of files) expect(out).toContain(`${file}: eol: lf`);
  });
});
