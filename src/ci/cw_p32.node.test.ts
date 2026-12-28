// @vitest-environment node
import { expect, test } from 'vitest';
import config, { webkitFocusMatch } from '../../playwright.config';
import { rows } from '../../scripts/journey-report';

test('WebKit covers every Chromium viewport', () => {
  const projects = config.projects ?? [];
  const widths = (browser: string) =>
    projects.filter((p) => p.name?.startsWith(browser + '-')).map((p) => p.use?.viewport);
  expect(widths('webkit')).toHaveLength(7);
  expect(widths('webkit')).toEqual(widths('chromium'));
  expect(projects.find((p) => p.name === 'webkit-375')?.use?.viewport).toEqual({
    width: 375,
    height: 667,
  });
});

test('every WebKit project runs the journey matrix', () => {
  const webkit = (config.projects ?? []).filter((p) => p.name?.startsWith('webkit-'));
  for (const project of webkit) {
    const match = project.testMatch ?? config.testMatch;
    expect([match].flat(), project.name).toEqual(
      expect.arrayContaining([expect.stringMatching(/cw_p32\.spec\.ts$|e2e\/\*\*\/\*\.spec\.ts$/)]),
    );
  }
  // The full suite stays at 320 px and on desktop. The other widths run the focused set.
  const focused = webkit.filter((p) => p.testMatch === webkitFocusMatch).map((p) => p.name);
  expect(focused).toEqual([
    'webkit-360',
    'webkit-375',
    'webkit-390',
    'webkit-landscape-phone',
    'webkit-tablet',
  ]);
  expect(webkitFocusMatch).toContain('tests/e2e/cw_p32.spec.ts');
});

test('every journey has three results even when no tests ran', () => {
  const report = rows([]);
  for (const journey of ['login', 'sidebar', 'list', 'form', 'module-activation', 'payment']) {
    for (const input of ['mouse', 'touch', 'keyboard']) {
      expect(report[journey + ' / ' + input]).toBe('not_run');
    }
  }
});

test('only a completed passing attempt is green', () => {
  const report = rows([
    {
      title: 'login / mouse',
      results: [{ status: 'failed' }, { status: 'passed' }],
      annotations: [],
    },
    { title: 'login / keyboard', results: [{ status: 'timedOut' }], annotations: [] },
    { title: 'login / touch', results: [{ status: 'interrupted' }], annotations: [] },
    {
      title: 'payment / keyboard',
      results: [{ status: 'skipped' }],
      annotations: [{ type: 'fixme' }],
    },
    {
      title: 'form / mouse',
      results: [{ status: 'skipped' }],
      annotations: [{ type: 'not_applicable' }],
    },
  ]);
  expect(report).toMatchObject({
    'login / mouse': 'pass',
    'login / keyboard': 'fail',
    'login / touch': 'not_run',
    'payment / keyboard': 'not_run',
    'form / mouse': 'not_applicable',
  });
});
