import { describe, expect, it } from 'vitest';
import { createFormatter } from './format';

describe('QA test 6: daylight saving night keeps the repeated hour apart on screen', () => {
  const format = createFormatter({ language: 'en', timeZone: 'Europe/London' });
  const first = '2026-10-25T01:30:00+01:00';
  const second = '2026-10-25T01:30:00+00:00';

  it('the two instants of 01:30 get different screen text', () => {
    expect(format.documentDateTime(first)).not.toEqual(format.documentDateTime(second));
  });
});
