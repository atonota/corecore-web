import { Sparkle } from '@phosphor-icons/react';
import { Alert } from 'antd';
import {
  type CSSProperties,
  type FormEvent,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { ThemeModeContext } from '@/app/theme-mode';
// The two files are imported one by one. The shared index would also download the unused controls.
import { Input, Select } from '@/components/controls/FormControls';
import { Button } from '@/components/controls/SurfaceControls';
import { danger } from '@/design/tokens';
import { useAssistPanel } from '@/shell/assist/context';
import {
  formatLeaveBalance,
  prefillSourceNote,
  validateNewRecordContext,
} from '@/views/record/prefill';
import type { NewRecordContext } from '@/views/record/types';

import { object, text } from '../contracts';
import { useModule } from '../context';
import { failureKind, type FailureKind, useRead } from '../data';
import { useMessage } from '@/app/locale';
import { LEAVE_PATHS } from '../registry';
import { ModuleFrame } from '../shared';
import './new-leave.css';

/** Description length limit. The hint under the field says the same number. */
const DESCRIPTION_MAX = 500;

/** A chunk between spaces: "R&D-Partner", "S.S.K.", "FMLA/Medical", "COVID-19". */
const CHUNK = /\S+/gu;

/** A run of letters and digits. Every other sign, such as "&", "-" and "’", separates runs. */
const WORD_PART = /[\p{L}\p{M}\p{N}]+/gu;

const LETTER = /\p{L}/u;
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/gu;

/** True when the group has a letter and at least two letters or digits: "R&D", "Q4", "I-9". */
function isAbbreviation(group: string): boolean {
  return LETTER.test(group) && (group.match(LETTER_OR_DIGIT)?.length ?? 0) > 1;
}

/** True when the run has no lowercase letter: "R", "B2B", "19". */
function isCapital(part: string, locale: string): boolean {
  return part === part.toLocaleUpperCase(locale);
}

/**
 * Lowers one run. Outside Turkish, the dotted capital I (U+0130) lowers to `i` plus a separate dot sign (U+0307).
 * The plain "i" is written, and a dot sign left after an "i" is removed.
 */
function lower(part: string, locale: string): string {
  return part
    .replace(/İ/g, 'i')
    .toLocaleLowerCase(locale)
    .replace(/i\u0307/g, 'i');
}

/**
 * Writes one chunk. Capital runs that follow each other form a group, whatever sign joins them.
 * A group with a letter and a second letter or digit is an abbreviation and stays:
 * "R" and "D" in "R&D-Partner", "Q4", "I-9".
 * Every other run is lowered: "Partner" there, and both runs of "Half-Day".
 * A lone capital letter is not an abbreviation: "X-Ray" becomes "x-ray".
 */
function chunkInSentence(chunk: string, locale: string): string {
  const runs = [...chunk.matchAll(WORD_PART)].map((match) => ({
    start: match.index,
    text: match[0],
    capital: isCapital(match[0], locale),
    keep: false,
  }));
  for (let first = 0; first < runs.length;) {
    let end = first;
    while (end < runs.length && runs[end]?.capital) end += 1;
    const group = runs.slice(first, end);
    const keep = isAbbreviation(group.map((run) => run.text).join(''));
    for (const run of group) run.keep = keep;
    first = Math.max(end, first + 1);
  }
  let out = '';
  let at = 0;
  for (const run of runs) {
    out += chunk.slice(at, run.start) + (run.keep ? run.text : lower(run.text, locale));
    at = run.start + run.text.length;
  }
  return out + chunk.slice(at);
}

/**
 * Writes a leave type name inside a sentence: `Mazeret Izni` (with a dotted capital I, U+0130) becomes `mazeret izni`.
 * An abbreviation stays as it is, next to any sign: "R&D Leave" becomes "R&D leave",
 * "R&D-Partner Leave" becomes "R&D-partner leave", `R&D’nin Izni` (dotted capital I) becomes `R&D’nin izni`,
 * "B2B-Partner Leave" becomes "B2B-partner leave", "FMLA/Medical Leave" becomes "FMLA/medical leave".
 * The name is first brought to NFC, so `I` plus a dot sign counts as the dotted capital I (U+0130).
 */
function typeInSentence(name: string, locale: string): string {
  return name
    .normalize('NFC')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(CHUNK, (chunk) => chunkInSentence(chunk, locale));
}

type Field = 'leave_type' | 'from_date' | 'to_date';
type Errors = Partial<Record<Field | 'employee', string>>;
type Send =
  | { status: 'idle' | 'pending' }
  | { status: 'done'; name: string }
  | { status: 'error'; error: FailureKind };

/** One field: label, control, error and source note. The error comes first, then the source. */
function FormField({
  label,
  htmlFor,
  labelId,
  error,
  errorId,
  note,
  noteId,
  wide,
  children,
}: {
  label: string;
  htmlFor?: string;
  labelId: string;
  error?: string | undefined;
  errorId: string;
  note: string;
  noteId: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="leave-field" data-wide={wide || undefined}>
      {htmlFor ? (
        <label className="leave-label" id={labelId} htmlFor={htmlFor}>
          {label}
        </label>
      ) : (
        <span className="leave-label" id={labelId}>
          {label}
        </span>
      )}
      {children}
      {error && (
        <p className="leave-error" id={errorId}>
          {error}
        </p>
      )}
      <p className="leave-note" id={noteId}>
        {note}
      </p>
    </div>
  );
}

/** Joins the ids of the visible error and note for `aria-describedby`. */
const describedBy = (...ids: (string | false | undefined)[]) => ids.filter(Boolean).join(' ');

/**
 * New leave request form. Mock-up AJA-880, screen 4 "Form".
 * The person section comes from the server: the signed-in employee, name and balance with their sources.
 * The user fills the leave section. Required fields show their error next to the field.
 * "Write with the assistant" opens the shell's existing assistant panel. It does not change the form.
 */
export default function NewLeavePage() {
  const env = useModule();
  const m = useMessage();
  const locale = env?.locale ?? 'tr';
  const navigate = useNavigate();
  const location = useLocation();
  const assist = useAssistPanel();
  // Error text uses the central `danger` text colour (4.5:1 on every surface).
  // `--danger-text` is the text of the solid danger button, so it is not used here.
  const mode = useContext(ThemeModeContext)?.resolved ?? 'light';
  const formStyle = { '--leave-error': danger[mode].color } as CSSProperties;
  const ids = {
    person: useId(),
    leave: useId(),
    name: useId(),
    balance: useId(),
    type: useId(),
    from: useId(),
    to: useId(),
    desc: useId(),
  };

  const getContext = env?.client?.getLeaveRequestContext;
  const loadContext = useCallback(
    async (signal: AbortSignal) => validateNewRecordContext(await getContext?.({}, { signal })),
    [getContext],
  );
  const contextRead = useRead<NewRecordContext>(getContext ? loadContext : null, 'context');
  const context = contextRead.state.status === 'ready' ? contextRead.state.data : undefined;

  const listTypes = env?.client?.listLeaveTypes;
  const loadTypes = useCallback(
    async (signal: AbortSignal) => (await listTypes?.({ signal })) ?? [],
    [listTypes],
  );
  const typesRead = useRead<string[]>(listTypes ? loadTypes : null, 'types');
  const types = typesRead.state.status === 'ready' ? typesRead.state.data : [];

  const [leaveType, setLeaveType] = useState<string>();
  const [typeTouched, setTypeTouched] = useState(false);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [description, setDescription] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const focusTarget = useRef<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [send, setSend] = useState<Send>({ status: 'idle' });
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  // The balance belongs to one leave type. The user's choice asks the server for that type again.
  // The read key carries the type, so the previous type's balance is not shown while loading.
  const pickedType = typeTouched ? leaveType : undefined;
  const loadBalance = useCallback(
    async (signal: AbortSignal) =>
      validateNewRecordContext(
        await getContext?.(pickedType ? { leave_type: pickedType } : {}, { signal }),
      ),
    [getContext, pickedType],
  );
  const balanceRead = useRead<NewRecordContext>(
    getContext && pickedType ? loadBalance : null,
    `balance:${pickedType ?? ''}`,
  );
  const balanceStatus = pickedType ? balanceRead.state.status : contextRead.state.status;
  const balanceContext = !pickedType
    ? context
    : balanceRead.state.status === 'ready'
      ? balanceRead.state.data
      : undefined;

  // The server may pick the only allocated type. The user's own choice wins.
  const chosenType = typeTouched ? leaveType : (leaveType ?? context?.leave_type ?? undefined);
  const typeFromServer = !typeTouched && !leaveType && Boolean(context?.leave_type);
  const typeOptions = [...new Set([...types, ...(chosenType ? [chosenType] : [])])].map((name) => ({
    value: name,
    label: name,
  }));

  // After a failed submit, focus moves to the first field with an error.
  useEffect(() => {
    if (attempt === 0) return;
    if (focusTarget.current) document.getElementById(focusTarget.current)?.focus();
  }, [attempt]);

  const clear = (field: Field) => setErrors((all) => ({ ...all, [field]: undefined }));

  function validate(): Errors {
    const found: Errors = {};
    if (!context?.employee) found.employee = m('modules.common.noEmployee');
    if (!chosenType) found.leave_type = m('modules.common.typeRequired');
    if (!fromDate) found.from_date = m('modules.common.fromRequired');
    if (!toDate) found.to_date = m('modules.common.toRequired');
    else if (fromDate && toDate < fromDate) found.to_date = m('modules.common.toBeforeFrom');
    return found;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (send.status === 'pending' || send.status === 'done') return;
    const found = validate();
    setErrors(found);
    if (Object.values(found).some(Boolean)) {
      const order: [Field, string][] = [
        ['leave_type', ids.type],
        ['from_date', ids.from],
        ['to_date', ids.to],
      ];
      focusTarget.current = order.find(([field]) => found[field])?.[1] ?? null;
      setAttempt((n) => n + 1);
      return;
    }
    const create = env?.client?.createLeaveApplication;
    const employee = context?.employee;
    if (!create || !employee || !chosenType) return;
    const controller = new AbortController();
    request.current = controller;
    // The fields lock while the request runs. Focus moves to the submit button, so it is not lost.
    if (document.activeElement?.matches('input, textarea')) {
      event.currentTarget.querySelector<HTMLElement>('button[type="submit"]')?.focus();
    }
    setSend({ status: 'pending' });
    try {
      const data = object(
        await create(
          {
            employee,
            leave_type: chosenType,
            from_date: fromDate,
            to_date: toDate,
            description: description.trim(),
          },
          { signal: controller.signal },
        ),
      );
      const name = text(data['name']);
      if (!name) throw new Error('invalid_response');
      if (!controller.signal.aborted) setSend({ status: 'done', name });
    } catch (error) {
      if (!controller.signal.aborted) setSend({ status: 'error', error: failureKind(error, true) });
    } finally {
      if (request.current === controller) request.current = null;
    }
  }

  function cancel() {
    // A directly opened form has no previous page in this app. Then the leave list opens.
    if (location.key === 'default') navigate(LEAVE_PATHS.list);
    else navigate(-1);
  }

  const note = (
    field: 'employee_name' | 'leave_balance' | 'leave_type',
    value: unknown,
    from: NewRecordContext | undefined = context,
    status: string = contextRead.state.status,
  ): string => {
    const source = from?.sources[field];
    if (value != null && source)
      return prefillSourceNote(source, locale) ?? m('modules.common.sourceMissing');
    return status === 'loading' ? m('modules.common.loading') : m('modules.common.sourceMissing');
  };

  const balance = formatLeaveBalance(balanceContext?.leave_balance, locale);
  // The balance belongs to the chosen leave type, so its label names that type.
  const balanceLabel = chosenType?.trim()
    ? m('modules.leave.balanceOf', { type: typeInSentence(chosenType, locale) })
    : m('modules.leave.balance');
  const sending = send.status === 'pending';
  const done = send.status === 'done';
  // Sent values must match the screen. The fields stay locked during and after sending.
  const locked = sending || done;
  const err = (id: string) => `${id}-error`;
  const src = (id: string) => `${id}-source`;
  const errorCount = Object.values(errors).filter(Boolean).length;

  return (
    <ModuleFrame title={m('modules.common.newLeave')}>
      <form
        className="leave-form module-stack"
        style={formStyle}
        noValidate
        onSubmit={(e) => void submit(e)}
      >
        {(errors.employee || (context && !context.employee)) && (
          <Alert type="warning" role="alert" message={m('modules.common.noEmployee')} />
        )}
        {contextRead.state.status === 'error' && (
          <Alert type="error" message={m(`modules.common.${contextRead.state.error}`)} />
        )}
        {typesRead.state.status === 'error' && (
          <Alert type="error" message={m(`modules.common.${typesRead.state.error}`)} />
        )}
        {pickedType && balanceRead.state.status === 'error' && (
          <Alert type="error" message={m(`modules.common.${balanceRead.state.error}`)} />
        )}

        <section className="leave-section" aria-labelledby={ids.person}>
          <h2 id={ids.person}>{m('modules.common.personSection')}</h2>
          <div className="leave-grid">
            <FormField
              label={m('modules.common.personName')}
              htmlFor={ids.name}
              labelId={`${ids.name}-label`}
              errorId={err(ids.name)}
              note={note('employee_name', context?.employee_name)}
              noteId={src(ids.name)}
            >
              <Input
                id={ids.name}
                className="leave-control leave-readonly"
                readOnly
                value={context?.employee_name ?? '—'}
                aria-describedby={src(ids.name)}
              />
            </FormField>
            <FormField
              label={balanceLabel}
              htmlFor={ids.balance}
              labelId={`${ids.balance}-label`}
              errorId={err(ids.balance)}
              note={note(
                'leave_balance',
                balanceContext?.leave_balance,
                balanceContext,
                balanceStatus,
              )}
              noteId={src(ids.balance)}
            >
              <Input
                id={ids.balance}
                className="leave-control leave-readonly"
                readOnly
                value={balance || '—'}
                aria-describedby={src(ids.balance)}
              />
            </FormField>
          </div>
        </section>

        <section className="leave-section" aria-labelledby={ids.leave}>
          <h2 id={ids.leave}>{m('modules.leave.section')}</h2>
          <div className="leave-grid" data-columns="3">
            <FormField
              label={m('modules.leave.type')}
              htmlFor={ids.type}
              labelId={`${ids.type}-label`}
              error={errors.leave_type}
              errorId={err(ids.type)}
              note={
                typeFromServer ? note('leave_type', chosenType) : m('modules.common.sourceUser')
              }
              noteId={src(ids.type)}
            >
              <Select<string | null>
                id={ids.type}
                className="leave-control"
                placeholder={m('modules.common.chooseType')}
                options={typeOptions}
                value={chosenType ?? null}
                disabled={locked}
                loading={typesRead.state.status === 'loading'}
                aria-invalid={errors.leave_type ? 'true' : undefined}
                aria-describedby={describedBy(errors.leave_type && err(ids.type), src(ids.type))}
                onChange={(value) => {
                  setTypeTouched(true);
                  setLeaveType(value ?? undefined);
                  clear('leave_type');
                }}
              />
            </FormField>
            <FormField
              label={m('modules.common.from')}
              htmlFor={ids.from}
              labelId={`${ids.from}-label`}
              error={errors.from_date}
              errorId={err(ids.from)}
              note={m('modules.common.sourceUser')}
              noteId={src(ids.from)}
            >
              <Input
                id={ids.from}
                type="date"
                className="leave-control"
                value={fromDate}
                disabled={locked}
                aria-required="true"
                aria-invalid={errors.from_date ? 'true' : undefined}
                aria-describedby={describedBy(errors.from_date && err(ids.from), src(ids.from))}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  clear('from_date');
                }}
              />
            </FormField>
            <FormField
              label={m('modules.common.to')}
              htmlFor={ids.to}
              labelId={`${ids.to}-label`}
              error={errors.to_date}
              errorId={err(ids.to)}
              note={m('modules.common.sourceUser')}
              noteId={src(ids.to)}
            >
              <Input
                id={ids.to}
                type="date"
                className="leave-control"
                value={toDate}
                min={fromDate || undefined}
                disabled={locked}
                aria-required="true"
                aria-invalid={errors.to_date ? 'true' : undefined}
                aria-describedby={describedBy(errors.to_date && err(ids.to), src(ids.to))}
                onChange={(e) => {
                  setToDate(e.target.value);
                  clear('to_date');
                }}
              />
            </FormField>
            <FormField
              label={m('modules.common.description')}
              htmlFor={ids.desc}
              labelId={`${ids.desc}-label`}
              errorId={err(ids.desc)}
              note={m('modules.common.sourceUser')}
              noteId={src(ids.desc)}
              wide
            >
              <Input.TextArea
                id={ids.desc}
                className="leave-control"
                value={description}
                maxLength={DESCRIPTION_MAX}
                autoSize={{ minRows: 3 }}
                disabled={locked}
                aria-describedby={describedBy(`${ids.desc}-hint`, src(ids.desc))}
                onChange={(e) => setDescription(e.target.value)}
              />
              <div className="leave-desc-row">
                <p className="leave-hint" id={`${ids.desc}-hint`}>
                  {m('modules.common.descriptionHint')}
                </p>
                <Button
                  type="text"
                  icon={<Sparkle aria-hidden="true" />}
                  disabled={!assist}
                  onClick={(e) => {
                    if (assist && !assist.open) assist.toggle(e.currentTarget);
                  }}
                >
                  {m('modules.common.writeWithAssistant')}
                </Button>
              </div>
            </FormField>
          </div>
        </section>

        <p className="leave-live" role="status" aria-live="polite">
          {sending && m('modules.common.sending')}
          {done && m('modules.leave.sent', { name: send.name })}
          {!sending && !done && errorCount > 0 && m('modules.common.formErrors')}
        </p>
        {send.status === 'error' && (
          <Alert role="alert" type="error" message={m(`modules.common.${send.error}`)} />
        )}

        <div className="leave-actions">
          <Button onClick={cancel}>{m('modules.common.cancelForm')}</Button>
          <Button type="primary" htmlType="submit" loading={sending} disabled={done}>
            {m('modules.common.submitLeave')}
          </Button>
        </div>
      </form>
    </ModuleFrame>
  );
}
