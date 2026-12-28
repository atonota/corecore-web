import { useId } from 'react';

import { useOptionalDensity } from '@/app/density';
import { useMessage } from '@/app/locale';
import { Select } from '@/components/controls';
import type { DensityProfile } from '@/design/density';

import './settings.css';

type DensityOption = DensityProfile | 'auto';

/**
 * Screen density choice (CW-P26). A branded antd list; a native `<select>` is not used.
 * "Suggested" removes the user's choice. Then the server's regional suggestion applies.
 * The option shows which profile the suggestion gives. Example: "Suggested (Compact)".
 * Outside the app's density provider there is nothing to set, so nothing is drawn.
 */
export function DensitySetting() {
  const m = useMessage();
  const density = useOptionalDensity();
  const id = useId();
  if (!density) return null;
  const { choice, hint, setChoice } = density;
  const helpId = `${id}-help`;
  const name: Record<DensityProfile, string> = {
    comfortable: m('modules.settings.densityComfortable'),
    compact: m('modules.settings.densityCompact'),
  };
  const suggested = hint ?? 'comfortable';
  return (
    <section className="settings-density" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{m('modules.settings.densityTitle')}</h2>
      <label htmlFor={id}>{m('modules.settings.densityLabel')}</label>
      <Select<DensityOption>
        id={id}
        aria-describedby={helpId}
        value={choice ?? 'auto'}
        onChange={(value) => setChoice(value === 'auto' ? null : value)}
        options={[
          {
            value: 'auto',
            label: m('modules.settings.densityAuto', { profile: name[suggested] }),
          },
          { value: 'comfortable', label: name.comfortable },
          { value: 'compact', label: name.compact },
        ]}
      />
      <p id={helpId}>{m('modules.settings.densityHelp')}</p>
    </section>
  );
}
