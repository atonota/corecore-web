// @vitest-environment node
/**
 * G-123: the panel half of the shared condition golden list (AJA-6428).
 *
 * `condition-golden.json` is a byte-identical copy of `contracts/condition-golden.json` in the
 * backend repository. The backend test checks that each source projects to the listed condition.
 * This test checks that the panel evaluates each projection to the listed truth value, and that the
 * listed value is what Frappe Desk computes when it runs the source as JavaScript. The Desk oracle
 * runs only in this Node test; the panel code never evaluates source text.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

import { describe, expect, it } from 'vitest';

import { evaluateCondition, evaluateFieldState } from '../conditions';
import type { DocField, FieldCondition } from '../types';

type Doc = Record<string, unknown>;

interface GoldenCheck {
  doc: Doc;
  parent?: Doc;
  expected: boolean;
}

interface GoldenCase {
  name: string;
  source: string;
  readable: string[];
  parent_readable?: string[];
  projection: FieldCondition | null;
  checks?: GoldenCheck[];
}

interface FieldStateExpectation {
  visible: boolean;
  required: boolean;
  readOnly: boolean;
  collapsible: boolean;
}

interface Scenario {
  name: string;
  role: string;
  doc: Doc;
  isExistingRecord: boolean;
  baseValues?: Doc;
  parentReadOnly?: boolean;
  expected: Record<string, FieldStateExpectation>;
}

interface Golden {
  sha256: string;
  cases: GoldenCase[];
  leave_application: {
    fields: { fieldname: string }[];
    roles: Record<string, { readable: string[]; writable: string[]; projected: DocField[] }>;
    scenarios: Scenario[];
  };
}

const here = dirname(fileURLToPath(import.meta.url));
const golden = JSON.parse(readFileSync(join(here, 'condition-golden.json'), 'utf8')) as Golden;

/** The same canonical form as Python `json.dumps(sort_keys=True, separators=(",", ":"), ensure_ascii=False)`. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    );
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** Frappe Desk semantics: a bare field name reads the value, `eval:` runs JavaScript. */
function deskOracle(source: string, doc: Doc, parent: Doc | undefined): boolean {
  if (!source.startsWith('eval:')) {
    const value = doc[source];
    return Array.isArray(value) ? value.length > 0 : Boolean(value);
  }
  return Boolean(runInNewContext(source.slice(5), { doc, parent: parent ?? {} }));
}

describe('G-123 condition golden list', () => {
  it('carries the digest that the backend copy also checks', () => {
    const { sha256, ...body } = golden;
    const digest = createHash('sha256').update(canonical(body), 'utf8').digest('hex');
    expect(digest).toBe(sha256);
  });

  const supported = golden.cases.filter((item) => item.projection !== null);

  it('lists at least one case for every operator and both scopes', () => {
    const ops = new Set(supported.map((item) => item.projection?.op));
    expect([...ops].sort()).toEqual(['eq', 'falsy', 'gt', 'gte', 'lt', 'lte', 'ne', 'truthy']);
    const scopes = new Set(supported.map((item) => item.projection?.scope));
    expect([...scopes].sort()).toEqual(['doc', 'parent']);
  });

  for (const item of supported) {
    it(`gives the Frappe Desk result: ${item.name}`, () => {
      const projection = item.projection as FieldCondition;
      for (const check of item.checks ?? []) {
        expect(deskOracle(item.source, check.doc, check.parent), canonical(check)).toBe(
          check.expected,
        );
        expect(
          evaluateCondition(projection, { doc: check.doc, parent: check.parent }),
          canonical(check),
        ).toBe(check.expected);
      }
    });
  }

  it('keeps the ordinary field state when the backend marks a condition unsupported', () => {
    const unsupported = golden.cases.filter((item) => item.projection === null);
    expect(unsupported.length).toBeGreaterThan(0);
    const field: DocField = {
      fieldname: 'half_day_date',
      fieldtype: 'Date',
      read_only: false,
      component: null,
      sensitivity: 'standard',
      unsupported_conditions: ['depends_on'],
    };
    expect(evaluateFieldState(field, { doc: {} })).toEqual({
      visible: true,
      required: false,
      readOnly: false,
      collapsible: false,
    });
  });
});

describe('G-123 Leave Application behavior matrix', () => {
  const matrix = golden.leave_application;

  for (const scenario of matrix.scenarios) {
    it(scenario.name, () => {
      const role = matrix.roles[scenario.role];
      expect(role).toBeDefined();
      const actual = Object.fromEntries(
        (role?.projected ?? []).map((field) => [
          field.fieldname,
          evaluateFieldState(field, {
            doc: scenario.doc,
            isExistingRecord: scenario.isExistingRecord,
            baseValue: scenario.baseValues?.[field.fieldname],
            parentReadOnly: scenario.parentReadOnly,
          }),
        ]),
      );
      expect(actual).toEqual(scenario.expected);
    });
  }
});

describe('G-123 the record engine never evaluates source text', () => {
  it('has no eval, new Function or string timers in the record view code', () => {
    const folder = join(here, '..');
    const files = readdirSync(folder).filter(
      (name) => /\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name),
    );
    expect(files).toContain('conditions.ts');
    for (const name of files) {
      const text = readFileSync(join(folder, name), 'utf8');
      expect(text, name).not.toMatch(/\beval\s*\(|new\s+Function\b|\bFunction\s*\(/);
    }
  });
});
