import { useId } from 'react';

import { useOptionalDensity } from '@/app/density';
import { Select } from '@/components/controls';
import type { DensityProfile } from '@/design/density';

import { useModule } from '../context';
import { settingsMessages } from './messages';
import './settings.css';

type DensityOption = DensityProfile | 'auto';

/**
 * Screen density choice (CW-P26). A branded antd list; a native `<select>` is not used.
 * "Suggested" removes the user's choice. Then the server's regional suggestion applies.
 * The option shows which profile the suggestion gives. Example: "Suggested (Compact)".
 * Outside the app's density provider there is nothing to set, so nothing is drawn.
 */
export function DensitySetting() {
  const env = useModule();
  const copy = settingsMessages[env?.locale ?? 'tr'];
  const density = useOptionalDensity();
  const id = useId();
  if (!density) return null;
  const { choice, hint, setChoice } = density;
  const helpId = `${id}-help`;
  const name: Record<DensityProfile, string> = {
    comfortable: copy.densityComfortable,
    compact: copy.densityCompact,
  };
  const suggested = hint ?? 'comfortable';
  return (
    <section className="settings-density" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{copy.densityTitle}</h2>
      <label htmlFor={id}>{copy.densityLabel}</label>
      <Select<DensityOption>
        id={id}
        aria-describedby={helpId}
        value={choice ?? 'auto'}
        onChange={(value) => setChoice(value === 'auto' ? null : value)}
        options={[
          { value: 'auto', label: `${copy.densityAuto} (${name[suggested]})` },
          { value: 'comfortable', label: name.comfortable },
          { value: 'compact', label: name.compact },
        ]}
      />
      <p id={helpId}>{copy.densityHelp}</p>
    </section>
  );
}
