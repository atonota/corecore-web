import { Desktop, Moon, Sun } from '@phosphor-icons/react';
import { Segmented } from 'antd';

import { useLanguage } from './locale';
import { useThemeMode, type ThemeModeChoice } from './theme-mode';
import { themeModeMessages } from './themeModeMessages';

const OPTIONS: { value: ThemeModeChoice; icon: JSX.Element }[] = [
  { value: 'light', icon: <Sun weight="regular" aria-hidden="true" /> },
  { value: 'dark', icon: <Moon weight="regular" aria-hidden="true" /> },
  { value: 'system', icon: <Desktop weight="regular" aria-hidden="true" /> },
];

/** Theme switch: light, dark and system. The choice is applied immediately and saved. */
export function ThemeModeSwitch() {
  const text = themeModeMessages[useLanguage()];
  const { choice, setChoice } = useThemeMode();
  return (
    <Segmented<ThemeModeChoice>
      aria-label={text.label}
      value={choice}
      onChange={(v) => setChoice(v)}
      options={OPTIONS.map((o) => ({ label: text[o.value], value: o.value, icon: o.icon }))}
    />
  );
}
