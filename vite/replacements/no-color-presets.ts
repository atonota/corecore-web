import { PanelPresetsContext } from 'antd/es/color-picker/context';
import { useContext } from 'react';

import { unusedAntdPart } from './unused-antd-part';

const fail = unusedAntdPart('The color picker preset list');

/**
 * Stands in for the ready-made color list of the antd color picker. No picker sets `presets`.
 * The picker draws this part each time it opens, so without `presets` it stays empty as in antd.
 */
export default function NoColorPresets(): null {
  if (useContext(PanelPresetsContext).presets) fail();
  return null;
}
