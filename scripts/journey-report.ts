import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Reporter, Suite, TestCase, FullConfig, TestResult } from '@playwright/test/reporter';
import matrix from '../playwright.config';
import { checks, demoChecks, type Status } from './journey-matrix';

interface Check {
  title: string;
  results: Pick<TestResult, 'status'>[];
  annotations: { type: string }[];
}

function status(test: Check): Status {
  const last = test.results.at(-1);
  if (!last || last.status === 'interrupted') return 'not_run';
  if (last.status === 'skipped')
    return test.annotations.some((a) => a.type === 'not_applicable') ? 'not_applicable' : 'not_run';
  return last.status === 'passed' ? 'pass' : 'fail';
}

export function rows(tests: Check[]) {
  const byTitle = new Map(tests.map((t) => [t.title, status(t)]));
  return Object.fromEntries(checks.map((key) => [key, byTitle.get(key) ?? 'not_run']));
}

/** Where each check ran. A pass on a demo page does not prove the real service. */
export const sources = Object.fromEntries(
  checks.map((key) => [key, demoChecks.includes(key.split(' / ')[0] ?? '') ? 'demo' : 'panel']),
);

export default class JourneyReport implements Reporter {
  private projects: Record<string, TestCase[]> = {};
  onBegin(config: FullConfig, suite: Suite) {
    // Merged blobs omit projects whose shards never ran.
    for (const project of matrix.projects ?? []) {
      if (project.name) this.projects[project.name] = [];
    }
    for (const project of config.projects) this.projects[project.name] = [];
    for (const group of suite.suites) {
      const project = group.project();
      if (project)
        this.projects[project.name] = group
          .allTests()
          .filter((t) => t.location.file.endsWith('cw_p32.spec.ts'));
    }
  }
  onEnd() {
    const projects = Object.fromEntries(
      Object.entries(this.projects).map(([name, tests]) => [name, rows(tests)]),
    );
    const realDevices = { safari: rows([]), ios: rows([]) };
    const dir = join(process.cwd(), 'test-results');
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, 'journeys.json'),
      JSON.stringify({ sources, projects, realDevices }, null, 2) + '\n',
    );
  }
}
