import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

import { readAllowList, scanProject } from '../../scripts/direction-gate.mjs';
import { PageHeader } from '../shell/header/PageHeader';
import { RecordNavigator } from '../views/record/RecordNavigator';
import { DESIGN_STYLE_ID, buildDesignCss, ensureDesignStyles, rootVariables } from './css-variables';
import { scanDirectionalIcons } from './icon-direction-scan';
import * as design from './index';

interface DirectionalScanViolation {
  file: string;
  icon: string;
  line: number;
  reason: string;
}

interface IconDirectionApi {
  ICON_DIRECTION_REGISTRY_FILE?: string;
  MIRRORED_ICONS?: readonly string[];
  NON_MIRRORED_ICONS?: readonly string[];
  RTL_ICON_ATTR?: string;
  RTL_ICON_MIRROR_VALUE?: string;
  shouldMirrorIcon?: (name: string) => boolean;
  findUnlistedDirectionalIcons?: (source: string, file: string) => DirectionalScanViolation[];
  findUnwiredMirroredIcons?: (source: string, file: string) => DirectionalScanViolation[];
  scanDirectionalIcons?: (root?: string) => {
    unlisted: DirectionalScanViolation[];
    unwired: DirectionalScanViolation[];
  };
  iconDirection?: {
    rtlMirrorScale: string;
  };
}

const api = design as unknown as IconDirectionApi;

describe('CW-P12: right-to-left icon mirroring and logical direction rules', () => {
  afterEach(() => {
    document.getElementById(DESIGN_STYLE_ID)?.remove();
  });

  it('keeps mirrored and non-mirrored icon lists in one registry file without overlap', () => {
    expect(api.ICON_DIRECTION_REGISTRY_FILE).toBe('src/design/icon-direction.ts');
    const registryPath = resolve(process.cwd(), 'src/design/icon-direction.ts');
    const registrySource = readFileSync(registryPath, 'utf8');
    expect(registrySource).toContain('MIRRORED_ICONS');
    expect(registrySource).toContain('NON_MIRRORED_ICONS');

    const mirrored = api.MIRRORED_ICONS ?? [];
    const nonMirrored = api.NON_MIRRORED_ICONS ?? [];
    expect(mirrored).toEqual(expect.arrayContaining(['CaretLeft', 'ArrowRight', 'ChatCircle']));
    expect(nonMirrored).toEqual(
      expect.arrayContaining(['Clock', 'Play', 'Check', 'Question', 'BrandLogo']),
    );

    const overlap = mirrored.filter((icon) => nonMirrored.includes(icon));
    expect(overlap).toEqual([]);

    expect(api.shouldMirrorIcon?.('CaretLeft')).toBe(true);
    expect(api.shouldMirrorIcon?.('ArrowRight')).toBe(true);
    expect(api.shouldMirrorIcon?.('ChatCircle')).toBe(true);
    expect(api.shouldMirrorIcon?.('Clock')).toBe(false);
    expect(api.shouldMirrorIcon?.('Play')).toBe(false);
    expect(api.shouldMirrorIcon?.('Check')).toBe(false);
    expect(api.shouldMirrorIcon?.('Question')).toBe(false);
    expect(api.shouldMirrorIcon?.('BrandLogo')).toBe(false);
  });

  it('defines the [dir="rtl"] scale: -1 1 rule from a central semantic token', () => {
    expect(api.iconDirection?.rtlMirrorScale).toBe('-1 1');
    const vars = rootVariables();
    expect(vars['--icon-rtl-scale']).toBe('-1 1');

    const css = buildDesignCss();
    expect(css).toContain('[dir="rtl"] [data-rtl-icon="mirror"] { scale: var(--icon-rtl-scale); }');
  });

  it('marks directional navigation icons for RTL mirroring while keeping checkmarks unmirrored in product views', () => {
    ensureDesignStyles();
    const { container } = render(
      createElement(
        MemoryRouter,
        null,
        createElement(
          'div',
          { dir: 'rtl' },
          createElement(PageHeader, {
            title: 'Sample',
            crumbs: [{ label: 'Records', to: '/a/b' }, { label: 'Sample' }],
            view: 'form',
            onViewChange: () => undefined,
            state: { kind: 'normal', syncedAt: '10:42' },
            record: { index: 2, total: 5, onPrev: () => undefined, onNext: () => undefined },
          }),
          createElement(RecordNavigator, { currentIndex: 2, totalCount: 5, locale: 'en' }),
        ),
      ),
    );

    const pagerButtons = container.querySelectorAll('.shell-hd-pager button');
    expect(pagerButtons).toHaveLength(2);
    expect(pagerButtons[0]?.querySelector('svg')).toHaveAttribute('data-rtl-icon', 'mirror');
    expect(pagerButtons[1]?.querySelector('svg')).toHaveAttribute('data-rtl-icon', 'mirror');

    const navigatorButtons = container.querySelectorAll('.rv-navigator button');
    expect(navigatorButtons).toHaveLength(2);
    expect(navigatorButtons[0]?.querySelector('svg')).toHaveAttribute('data-rtl-icon', 'mirror');
    expect(navigatorButtons[1]?.querySelector('svg')).toHaveAttribute('data-rtl-icon', 'mirror');

    const statusIcon = container.querySelector('.shell-hd-sync svg');
    expect(statusIcon).not.toBeNull();
    expect(statusIcon).not.toHaveAttribute('data-rtl-icon');
  });

  it('CW-P12-B: detects an unlisted directional icon and fails when one is used', () => {
    expect(api.findUnlistedDirectionalIcons).toBeTypeOf('function');
    expect(api.findUnwiredMirroredIcons).toBeTypeOf('function');
    expect(scanDirectionalIcons).toBeTypeOf('function');

    const unlistedSample = [
      "import { ArrowBendUpLeft, Check } from '@phosphor-icons/react';",
      'export function Sample() {',
      '  return <span><ArrowBendUpLeft /><Check /></span>;',
      '}',
    ].join('\n');
    const unlistedHits = api.findUnlistedDirectionalIcons?.(unlistedSample, 'src/sample/Sample.tsx') ?? [];
    expect(unlistedHits.map((hit) => hit.icon)).toEqual(['ArrowBendUpLeft']);

    const unwiredSample = [
      "import { CaretLeft } from '@phosphor-icons/react';",
      'export function BackBtn() {',
      '  return <button type="button"><CaretLeft /></button>;',
      '}',
    ].join('\n');
    const unwiredHits = api.findUnwiredMirroredIcons?.(unwiredSample, 'src/sample/BackBtn.tsx') ?? [];
    expect(unwiredHits.map((hit) => hit.icon)).toEqual(['CaretLeft']);

    const projectScan = scanDirectionalIcons(process.cwd());
    expect(projectScan).toEqual({ unlisted: [], unwired: [] });
  });

  it('CW-P12-C: empties the direction gate allow list and passes across the project', () => {
    const rawAllowFile = JSON.parse(
      readFileSync(resolve(process.cwd(), 'scripts/direction-gate.allow.json'), 'utf8'),
    ) as { entries?: unknown[] };
    expect(rawAllowFile.entries).toEqual([]);
    expect(readAllowList().size).toBe(0);

    const { violations, allowed } = scanProject(process.cwd());
    expect(allowed).toEqual([]);
    expect(violations).toEqual([]);
  });
});
