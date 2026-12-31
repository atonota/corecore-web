import { Desktop, Moon, Sun } from '@phosphor-icons/react';
import { Segmented } from 'antd';

import { useMessage, type MessageKey } from './locale';
import { useThemeMode, type ThemeModeChoice } from './theme-mode';

const OPTIONS: { labelKey: MessageKey; value: ThemeModeChoice; icon: JSX.Element }[] = [
  {
    labelKey: 'theme.mode.light',
    value: 'light',
    icon: <Sun weight="regular" aria-hidden="true" />,
  },
  {
    labelKey: 'theme.mode.dark',
    value: 'dark',
    icon: <Moon weight="regular" aria-hidden="true" />,
  },
  {
    labelKey: 'theme.mode.system',
    value: 'system',
    icon: <Desktop weight="regular" aria-hidden="true" />,
  },
];

/** Theme switch: light, dark and system. The choice is applied immediately and saved. */
export function ThemeModeSwitch() {
  const { choice, setChoice } = useThemeMode();
  const m = useMessage();
  return (
    <Segmented<ThemeModeChoice>
      aria-label={m('theme.mode.label')}
      value={choice}
      onChange={(v) => setChoice(v)}
      options={OPTIONS.map((o) => ({ label: m(o.labelKey), value: o.value, icon: o.icon }))}
    />
  );
}
