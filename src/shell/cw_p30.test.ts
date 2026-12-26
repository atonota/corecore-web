import { expect, it } from 'vitest';
import { moduleRegistrations } from '@/modules';

it('CW-P30 eski İK yollarını kaydetmez', () => {
  expect(
    moduleRegistrations.filter(({ path }) => ['/hr', '/hr/new', '/settings/hr'].includes(path)),
  ).toEqual([]);
});
