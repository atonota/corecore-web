/**
 * CW-P20: the report form cuts its texts to the limits of `TranslationReportRequest`.
 * The generated types carry no lengths, so this test reads them from the contract file.
 */
import { readFileSync } from 'node:fs';

import { expect, it } from 'vitest';

import { REPORT_LIMITS } from './report-limits';

it('bildirim alanlarının uzunluk sınırı sözleşmeyle aynıdır', () => {
  const yaml = readFileSync('contracts/openapi/platform_core-help.openapi.yaml', 'utf8');
  const schema = yaml.slice(yaml.indexOf('    TranslationReportRequest:'));
  const block = schema.slice(0, schema.indexOf('    TranslationReportAnswer:'));
  for (const [field, max] of Object.entries(REPORT_LIMITS)) {
    const part = block.slice(block.indexOf(`        ${field}:`));
    expect(part.match(/maxLength: (\d+)/)?.[1], field).toBe(String(max));
  }
});
