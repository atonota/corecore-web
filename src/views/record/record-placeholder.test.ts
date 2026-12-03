import { describe, expect, it } from 'vitest';

import { placeholder } from '@/design/tokens';

import { buildRecordAntdTheme } from './tokens';

// antd 6 draws the Select placeholder with colorTextPlaceholder. The record view has its own theme with
// its own algorithm, so it must carry the shared 4.5:1 placeholder colour too (AJA-6893).
describe('kayıt teması yer tutucu rengi', () => {
  for (const mode of ['light', 'dark'] as const) {
    it(`${mode} temada ortak yer tutucu rengini kullanır`, () => {
      expect(buildRecordAntdTheme(mode).token?.colorTextPlaceholder).toBe(placeholder[mode]);
    });
  }
});
