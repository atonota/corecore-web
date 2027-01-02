import { useId } from 'react';

import { UI_LOCALES, type LanguageChoice, type LocaleTag } from '@/app/locale';
import { Select } from '@/components/controls';

interface LanguageSelectProps {
  choice: LanguageChoice;
}

/**
 * Language button (AJA-1772). A branded antd list. A native `<select>` is not used.
 * Each option shows its name in its own language and carries its own `lang` value (WCAG 3.1.2).
 * The screen changes only when the profile save succeeds. The page does not reload.
 * So the address, forms, filters and drafts remain.
 * If the save is rejected, the old language remains. The reason shows below the list.
 */
export function LanguageSelect({ choice }: LanguageSelectProps) {
  const id = useId();
  const { locale, pending, error, options, text, choose } = choice;
  // The code in the profile can change even if the visible option stays the same.
  return (
    <div className="shell-lang">
      <label htmlFor={id} className="shell-lang-label">
        {text.label}
      </label>
      <Select<LocaleTag>
        id={id}
        virtual={false}
        value={pending ?? locale}
        onSelect={choose}
        disabled={pending !== undefined || options.length === 0}
        labelRender={({ label, value }) =>
          label ?? (
            <span lang={String(value)}>{UI_LOCALES.find(({ tag }) => tag === value)?.name}</span>
          )
        }
        loading={pending !== undefined}
        options={options.map(({ tag, name }) => ({
          value: tag,
          label: <span lang={tag}>{name}</span>,
        }))}
      />
      <span className="shell-vh" role="status">
        {pending === undefined ? '' : text.saving}
      </span>
      {error === undefined ? null : (
        <p role="alert" className="shell-lang-error">
          {error}
        </p>
      )}
    </div>
  );
}
