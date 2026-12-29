// CW-P66: a searchable picker for the technical names of the permission forms.
//
// The picker asks the server's link search for the records this account may read. The server
// filters the rows, so the picker never shows a name the account may not see. When the search is
// refused (403) or fails, the picker becomes a plain text field and shows the expected format.
import { Select } from 'antd';
import { useEffect, useId, useState } from 'react';

import { PlainInput as Input } from '@/components/controls';
import { useMessage } from '@/app/locale';
import type { AdminClient } from '../runtime';
import { parseLinkOptions, type LinkOption } from './contracts';

export type LinkSearch = AdminClient['searchLink'];

/** Readable text of an option: the title first, then the technical name the server stores. */
function linkText(option: LinkOption): string {
  return option.label ? `${option.label} · ${option.value}` : option.value;
}

/** Text for the screen reader and the option list. The description tells similar rows apart. */
function optionText(option: LinkOption): string {
  return option.description ? `${linkText(option)} · ${option.description}` : linkText(option);
}

export interface LinkPickerProps {
  /** Id of the input. The field label points at it. */
  id: string;
  /** Record type to search in. The picker stays disabled while it is empty. */
  doctype: string;
  /** The chosen technical name. An empty string means no choice. */
  value: string;
  /**
   * Gets the technical name and its readable text for the summary. `typed` is true when the user
   * wrote the name by hand. A chosen row is exact and must not be looked up again.
   */
  onChange: (value: string, text: string, typed: boolean) => void;
  search: LinkSearch;
  /** Example of the expected format. It is shown when the search is not available. */
  example: string;
  /** Shown instead of the search hint while `doctype` is empty. */
  waitingHint?: string;
}

/**
 * Search and choice for one technical name (CW-P66). The search runs on the server and the
 * server's permission rules filter it. The picker keeps the chosen row, so its title stays
 * visible after a new search.
 */
export function LinkPicker({
  id,
  doctype,
  value,
  onChange,
  search,
  example,
  waitingHint,
}: LinkPickerProps) {
  const m = useMessage();
  const hintId = useId();
  const [manual, setManual] = useState(false);
  const [txt, setTxt] = useState('');
  // The search the shown rows answer. The picker is loading while it differs from the current one.
  const [answered, setAnswered] = useState<string>();
  const [options, setOptions] = useState<LinkOption[]>([]);
  const [chosen, setChosen] = useState<LinkOption>();

  useEffect(() => {
    if (!doctype || manual) return;
    const controller = new AbortController();
    // `Promise.resolve` also turns a synchronous throw into the manual fallback.
    Promise.resolve()
      .then(() => search({ doctype, txt }, { signal: controller.signal }))
      .then(parseLinkOptions)
      .then(
        (rows) => {
          if (controller.signal.aborted) return;
          setOptions(rows);
          setAnswered(`${doctype}\n${txt}`);
        },
        () => {
          if (controller.signal.aborted) return;
          // A refused or broken search must not block the form. The field asks for the name.
          setManual(true);
        },
      );
    return () => controller.abort();
  }, [doctype, txt, manual, search]);

  if (manual) {
    return (
      <>
        <Input
          id={id}
          required
          maxLength={140}
          value={value}
          placeholder={example}
          aria-describedby={hintId}
          onChange={(event) => onChange(event.target.value, event.target.value.trim(), true)}
        />
        <p id={hintId} className="admin-hint">
          {m('modules.picker.manualHint', { example })}
        </p>
      </>
    );
  }

  const loading = Boolean(doctype) && answered !== `${doctype}\n${txt}`;
  const shown =
    chosen && chosen.value === value && !options.some((row) => row.value === value)
      ? [chosen, ...options]
      : options;
  return (
    <>
      <Select<string>
        id={id}
        showSearch
        filterOption={false}
        searchValue={txt}
        onSearch={setTxt}
        value={value || null}
        disabled={!doctype}
        loading={loading}
        placeholder={m('modules.picker.searchPlaceholder')}
        aria-describedby={hintId}
        notFoundContent={loading ? m('modules.picker.searching') : m('modules.picker.noMatch')}
        options={shown.map((row) => ({ value: row.value, label: optionText(row), row }))}
        optionRender={({ data }) => (
          <span className="admin-option">
            <span>{data.row.label ?? data.row.value}</span>
            {data.row.label && <code>{data.row.value}</code>}
            {data.row.description && <span>{data.row.description}</span>}
          </span>
        )}
        labelRender={({ value: picked }) => {
          const row = shown.find((entry) => entry.value === picked);
          return row ? linkText(row) : String(picked);
        }}
        onChange={(next) => {
          const row = shown.find((entry) => entry.value === next);
          setChosen(row);
          setTxt('');
          onChange(next, row ? linkText(row) : next, false);
        }}
      />
      <p id={hintId} className="admin-hint">
        {doctype ? m('modules.picker.searchHint') : (waitingHint ?? m('modules.picker.searchHint'))}
      </p>
    </>
  );
}
