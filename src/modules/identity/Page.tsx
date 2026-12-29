/**
 * The "Identity" page: organizations, applications, return addresses, invitations and usage.
 * The server decides who may see and change what. `can_manage` only hides actions that the
 * server would refuse.
 */
import { ArrowClockwise } from '@phosphor-icons/react';
import { Alert, Button } from 'antd';
import type { InputRef } from 'antd';
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';

import { foldCode } from '@/app/locale/code';
import { PlainInput as Input, Select } from '@/components/controls';
import { useViewData } from '@/shell/view-data/useViewData';

import { useModule } from '../context';
import { useRead } from '../data';
import type { RequestOptions } from '../runtime';
import { ModuleFrame, Section } from '../shared';
import { emailProblem, newAddressProblem } from './address';
import {
  amendDraft,
  dropDraft,
  readDraft,
  saveDraft,
  type Draft,
  type Field,
  type Place,
} from './draft';
import { useUsageFormat } from './format';
import { useText } from './messages';
import {
  type Application,
  type Environment,
  type IdentityClient,
  type InviteResult,
  type Organization,
} from './model';
import { freshSignIn, isOpenEnded, isValueProblem, problemOf, type Problem } from './problem';
import './identity.css';

/** After a new read the pressed button may be gone. The page title keeps the focus then. */
function focusTitle() {
  const title = document.querySelector<HTMLElement>('.module-page h1');
  if (title) title.tabIndex = -1;
  title?.focus();
}

/**
 * The second click of a double click belongs to the screen before. Without this rule it would
 * press what the first click has just brought under the pointer.
 */
const once =
  (action: () => void) =>
  ({ detail }: { detail: number }) => {
    if (detail < 2) action();
  };

/**
 * The busy icon of a button. The own icon of antd can stay in a button for good when the person
 * wants less motion: it waits for the end of a motion that never runs. A screen reader would then
 * read "loading" with the name of the button.
 */
const working = (busy: boolean) =>
  busy && { icon: <ArrowClockwise className="shell-spin" aria-hidden="true" /> };

const NOWHERE: Place = { organization: '', application: '' };

/** Loads the client. The import is cached, so only the first call downloads it. */
type Connect = () => Promise<IdentityClient>;

interface Answer<T> {
  value?: T;
  problem?: Problem;
  /** True until the newest read ends. The old answer can stay during that time. */
  busy: boolean;
  refresh: () => void;
}

/**
 * One read. `useRead` drops the old data at once when the key changes and never shows a late
 * reply. Without a request the answer stays empty. With `keep` the old answer stays while the
 * same record is read again, so the page does not jump. `ask` names the record: another
 * organization or application has another `ask`. A refusal drops the old answer. With `failed`
 * the old answer also stays next to a problem that can pass.
 */
function useAnswer<T>(
  key: string,
  ask: ((options: RequestOptions) => Promise<T>) | null,
  keep: boolean | 'failed' = false,
): Answer<T> {
  const load = useMemo(
    () =>
      ask &&
      ((signal: AbortSignal): Promise<{ value: T } | { problem: Problem }> =>
        ask({ signal }).then(
          (value) => ({ value }),
          (error: unknown) => ({ problem: problemOf(error) }),
        )),
    [ask],
  );
  const { state, refresh: again } = useRead(load, key);
  // A form that closes together with its page asks for a new read too. Nobody would see it.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const refresh = useCallback(() => {
    if (alive.current) again();
  }, [again]);
  const answer = state.status === 'ready' ? state.data : undefined;
  const [kept, setKept] = useState<{ load: typeof load; answer: typeof answer }>();
  const old = kept?.load === load && kept?.answer && 'value' in kept.answer ? kept.answer : {};
  const passing =
    keep === 'failed' && 'value' in old && !!answer && 'problem' in answer
      ? canReadAgain(answer.problem)
      : false;
  if (keep && answer && !passing && answer !== kept?.answer) setKept({ load, answer });
  return {
    ...(passing || !answer ? old : {}),
    ...answer,
    busy: state.status === 'loading',
    refresh,
  };
}

/** This box is on the page before its text, so a screen reader reads the text when it comes. */
function Announced({ children }: { children?: ReactNode }) {
  return (
    <div role="status" className="identity-live">
      {children && <Alert role="none" type="success" message={children} />}
    </div>
  );
}

interface TroubleProps {
  problem: Problem;
  /** Another text than the usual one of the problem. */
  text?: string | undefined;
  /** Neither a success nor an error is known yet. */
  open?: boolean;
  retry?: () => void;
  /** Address of the identity service. `null` when it is not safe to open. */
  service?: string | null;
  /** Fresh sign-in address of this site. */
  signIn?: string | undefined;
  /** The typed value is kept over the sign-in. */
  kept?: boolean;
}

const needsSignIn = (problem: Problem) => /^(signIn|stale|csrf)$/.test(problem);
/** Only then a list with this problem has a "try again" button. */
const canReadAgain = (problem: Problem) =>
  !needsSignIn(problem) && problem !== 'setup' && problem !== 'forbidden';

/** The text of a problem and the one action that helps. */
function Trouble({ problem, text, open, retry, service, signIn, kept }: TroubleProps) {
  const c = useText();
  const signOut = useViewData()?.signOut;
  const [leaving, setLeaving] = useState<'busy' | 'failed'>();
  const again = needsSignIn(problem);
  const canRetry = retry && canReadAgain(problem);
  const canSignOut = again && !signIn && signOut;
  return (
    <>
      <Alert
        role="alert"
        type={open || problem === 'setup' || problem === 'noAccount' ? 'info' : 'error'}
        message={text ?? c[problem]}
      />
      {signIn && <p>{c.staleReturn}</p>}
      {problem === 'stale' && !signIn && <p>{c.staleSignOut}</p>}
      {again && !signIn && kept && <p>{c.signOutReturn}</p>}
      {service === null && <p>{c.badAddress}</p>}
      {leaving === 'failed' && <p role="alert">{c.signOutFailed}</p>}
      {(service || signIn || canSignOut || canRetry) && (
        <div className="module-actions">
          {service && (
            <Button type="primary" href={service} target="_blank" rel="noopener noreferrer">
              {c.openService}
            </Button>
          )}
          {signIn && <Button href={signIn}>{c.signInAgain}</Button>}
          {canSignOut && (
            <Button
              loading={working(leaving === 'busy')}
              onClick={() => {
                setLeaving('busy');
                canSignOut().catch(() => setLeaving('failed'));
              }}
            >
              {c.signOut}
            </Button>
          )}
          {canRetry && <Button onClick={retry}>{c.retry}</Button>}
        </div>
      )}
    </>
  );
}

function Answered<T>({
  from: { value, problem, refresh },
  children,
}: {
  from: Omit<Answer<T>, 'busy'>;
  children: (value: T) => ReactNode;
}) {
  const c = useText();
  // This box stays while the content changes, so it can hold the focus after "try again".
  const box = useRef<HTMLDivElement>(null);
  return (
    <div ref={box} tabIndex={-1} className="module-stack">
      {problem && (
        <Trouble
          problem={problem}
          retry={() => {
            box.current?.focus();
            refresh();
          }}
        />
      )}
      {/* An old answer keeps its place, so the focus in it stays when a later read fails. */}
      {value !== undefined ? children(value) : !problem && <p role="status">{c.loading}</p>}
    </div>
  );
}

/**
 * After an unknown result the page reads the list once more, this long after the request. The
 * site's server stops waiting after 5 seconds, but the identity service can still save the record:
 * the longest measured time was 10.5 seconds from the request.
 */
const LATE_READ_MS = 13_000;

/** The service compares the names of applications in this way too. */
const nameKey = (name: string) => foldCode(name.normalize('NFC').trim());

/** A write whose result is not known yet. `timer` starts its late read of the list. */
interface Write {
  end: number;
  timer: ReturnType<typeof setTimeout>;
}

/** The list next to a form. It tells later whether a write with an unknown result was saved. */
interface Listed {
  busy: boolean;
  problem?: Problem | undefined;
  /** The text of the success when the list has the value. */
  done: (value: string) => string | undefined;
  /** The text when the last read does not prove the write. */
  absent: string | ((value: string) => string);
  /** Runs when the late answer shows the value. */
  found?: () => void;
  /** The list keeps the open writes when they must outlive the form. */
  writes?: Map<string, Write>;
}

interface ValueFormProps<T> {
  label: string;
  field: Field;
  /** What the field is for. */
  about?: string;
  /** An example and the conditions. They are read with the field. */
  hint?: string;
  type?: 'email' | 'url';
  max?: number;
  /** Finds a fault before the request. The server still decides. */
  check?: (value: string) => Problem | undefined;
  action: string;
  /** The text after a success. */
  done?: (result: T) => string;
  /** For the way back from a fresh sign-in. */
  place: Place;
  /** The value from before a fresh sign-in. */
  draft?: Draft | undefined;
  /** Deletes the kept value. */
  forget: () => void;
  /** The other choice of the form. It is kept with the value. */
  environment?: Environment;
  send: (value: string, options: RequestOptions) => Promise<T>;
  saved: (result: T) => void;
  /** The page closes the form after a success. Until then the form stays busy. */
  closes?: boolean;
  /** Reads the list again. It runs once for every write that ends without a success. */
  reread: () => void;
  /** With a list the form finds out by itself how an unknown result ended. */
  listed?: Listed;
  /** Runs before that read when the write failed. */
  failed?: (value: string, problem: Problem) => void;
  cancel?: () => void;
  children?: ReactNode | ((busy: boolean) => ReactNode);
}

/** One text field and one write. A second click or Enter sends nothing while the first runs. */
function ValueForm<T>({
  label,
  field,
  about,
  hint,
  type,
  max = 140,
  check,
  action,
  done,
  place,
  draft,
  forget,
  environment,
  send,
  saved,
  closes,
  reread,
  listed,
  failed,
  cancel,
  children,
}: ValueFormProps<T>) {
  const c = useText();
  const { tenant: site = '', user = '' } = useModule() ?? {};
  const id = useId();
  const kept = draft?.field === field ? draft : undefined;
  const start = kept?.value ?? '';
  const [value, setValue] = useState(start);
  const [state, setState] = useState<{
    phase?: 'busy';
    done?: string | undefined;
    problem?: Problem;
    signIn?: string | undefined;
    /** The list showed the value after an unknown result. */
    foundLate?: string;
  }>(kept?.problem ? { problem: kept.problem } : {});
  const request = useRef<AbortController>();
  const input = useRef<InputRef>(null);
  // The server may have saved a write that did not end with a success or a clear refusal, so the
  // list may be old. The form can also close during the write: cancel, another row, back, forward.
  const unfinished = useRef<() => void>();
  const readList = () => {
    unfinished.current?.();
    unfinished.current = undefined;
  };
  // Each write has its own late read, so a second write never takes the read of the first one
  // away. With a map from the list that read also comes after the form has closed.
  const own = useRef(new Map<string, Write>());
  const writes = listed?.writes ?? own.current;
  useEffect(() => {
    // The kept value is used once: here, when its own form is on the screen.
    if (start) dropDraft();
    const open = own.current;
    return () => {
      request.current?.abort();
      readList();
      open.forEach(({ timer }) => clearTimeout(timer));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the form opens and closes
  }, []);
  const { phase } = state;
  // A write with an unknown result. It lives apart from the texts of the form: the list is read
  // late even when the person has gone on with another value.
  const [pending, setPending] = useState<{
    value: string;
    key: string;
    /** The late read has started. */
    late?: boolean;
    /** The person changed the field after the write, so the field is no longer ours to empty. */
    changed?: boolean;
  }>();
  // The same name in the other environment is another application.
  const waitKey = (text: string) => `${environment} ${listed?.writes ? nameKey(text) : text}`;
  const isPending = (text: string) => pending?.value === text && pending.key === waitKey(text);
  /** The result is known, so this write needs no late read any more. */
  const answered = (key: string) => {
    clearTimeout(writes.get(key)?.timer);
    writes.delete(key);
  };
  const readLate = (key: string, end: number) => {
    answered(key);
    const timer = setTimeout(
      () => {
        writes.delete(key);
        setPending((now) => (now?.key === key ? { ...now, late: true } : now));
        reread();
      },
      Math.max(0, end - performance.now()),
    );
    writes.set(key, { end, timer });
  };
  /** Waits for the late read of a write with an unknown result. */
  const waitFor = (text: string, key: string, end: number) => {
    setState({});
    setPending({ value: text, key });
    readLate(key, end);
  };
  const matches = !!pending && !phase && isPending(value.trim());
  const found = matches && !listed?.busy ? listed?.done(pending.value) : undefined;
  if (pending && found) {
    // A changed field belongs to the person again, even when the same value is back in it.
    if (!pending.changed) setValue('');
    setState({ done: found, foundLate: pending.key });
    setPending(undefined);
  } else if (pending?.late && !matches) setPending(undefined);
  useEffect(() => {
    if (!state.foundLate) return;
    answered(state.foundLate);
    // The other form can keep its own value for a sign-in at this moment.
    dropDraft(field);
    listed?.found?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the list shows the value
  }, [state.foundLate]);
  const open = matches && !found;
  /** The same value cannot be sent again before the late read has ended. */
  const waiting = open && (!pending.late || !!listed?.busy);
  const problem = open ? 'uncertain' : state.problem;
  const wrong = !!problem && isValueProblem(problem);
  const openText = waiting
    ? c.uncertainWait
    : !listed?.problem
      ? typeof listed?.absent === 'function'
        ? listed.absent(value.trim())
        : listed?.absent
      : canReadAgain(listed.problem)
        ? `${c.uncertainStill} ${c.uncertainRetry}`
        : c.uncertainStill;
  // An error belongs to the choice it was sent with.
  const [sent, setSent] = useState(environment);
  if (sent !== environment) {
    setSent(environment);
    if (problem) setState({});
  }

  async function submit() {
    if (request.current || waiting) return;
    const text = value.trim();
    if (isPending(text)) setPending(undefined);
    const fault = text ? check?.(text) : 'empty';
    if (fault) {
      setState({ problem: fault });
      input.current?.focus();
      return;
    }
    // The form was closed, or another name was sent, before the result of this one was known.
    const key = waitKey(text);
    const start = performance.now();
    const last = writes.get(key)?.end ?? 0;
    if (last > start) {
      waitFor(text, key, last);
      return;
    }
    const controller = (request.current = new AbortController());
    unfinished.current = reread;
    setState({ phase: 'busy' });
    const end = start + LATE_READ_MS;
    if (listed) readLate(key, end);
    // When the session has ended, the panel leaves this page before the form can keep anything.
    saveDraft({ user, ...place, field, value: text, environment });
    try {
      const result = await send(text, { signal: controller.signal });
      forget();
      // The form was closed or another organization was chosen.
      if (controller.signal.aborted) return;
      unfinished.current = undefined;
      answered(key);
      if (closes) {
        saved(result);
        return;
      }
      setValue('');
      setState({ done: done?.(result) });
      saved(result);
    } catch (error) {
      if (controller.signal.aborted) return;
      const found = problemOf(error, true);
      if (!isOpenEnded(found)) forget();
      if (listed && found === 'uncertain') {
        waitFor(text, key, end);
      } else {
        answered(key);
        setState({ problem: found, signIn: freshSignIn(error, site, place) });
      }
      if (found === 'uncertain' || found === 'conflict') {
        failed?.(text, found);
        readList();
      }
      unfinished.current = undefined;
    }
    request.current = undefined;
  }

  return (
    <form
      className="module-stack identity-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="module-stack identity-field">
        <label htmlFor={id}>{label}</label>
        <Input
          ref={input}
          id={id}
          type={type ?? 'text'}
          // The form that a button opens has a cancel action. A kept value also gets the focus.
          autoFocus={!!cancel || !!start}
          autoComplete="off"
          maxLength={max}
          readOnly={phase === 'busy'}
          value={value}
          {...(wrong ? { status: 'error' as const } : {})}
          aria-invalid={wrong}
          aria-describedby={[problem && 'problem', about && 'about', hint && 'hint']
            .filter(Boolean)
            .map((part) => `${id}-${part}`)
            .join(' ')}
          onChange={(event) => {
            setValue(event.target.value);
            setState({});
            setPending((now) => now && { ...now, changed: true });
            forget();
          }}
        />
        {about && (
          <div id={`${id}-about`} className="identity-muted">
            {about}
          </div>
        )}
        {hint && (
          <div id={`${id}-hint`} className="identity-muted">
            {hint}
          </div>
        )}
      </div>
      {typeof children === 'function' ? children(phase === 'busy') : children}
      {problem && (
        <div id={`${id}-problem`} className="module-stack">
          <Trouble
            problem={problem}
            open={open}
            // A new organization has no list to look at yet.
            text={
              field !== 'organization'
                ? open
                  ? openText
                  : undefined
                : problem === 'conflict'
                  ? c.conflictOrganization
                  : problem === 'uncertain'
                    ? c.uncertainOrganization
                    : undefined
            }
            signIn={state.signIn}
            kept
          />
        </div>
      )}
      <Announced>{state.done}</Announced>
      <div className="module-actions">
        <Button
          htmlType="submit"
          type="primary"
          loading={working(phase === 'busy' || waiting)}
          // antd ignores a click on a busy button but does not tell a screen reader.
          aria-disabled={phase === 'busy' || waiting}
        >
          {action}
        </Button>
        {cancel && <Button onClick={cancel}>{c.cancel}</Button>}
      </div>
    </form>
  );
}

/** A part of the open application. Space, not a frame, keeps it apart from the part above. */
function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="module-stack identity-part" aria-label={title}>
      <h3>{title}</h3>
      {children}
    </section>
  );
}

/** The e-mail carries this address too. It can get lost, so the person who invites can pass it on. */
function AcceptPage({ address }: { address: string | null }) {
  const c = useText();
  const [copied, setCopied] = useState<boolean>();
  const text = useRef<HTMLElement>(null);
  if (!address) return <p className="identity-accept">{c.acceptUnknown}</p>;
  const copy = async () => {
    // The old text goes first, so a screen reader reads the result of a second copy too.
    setCopied(undefined);
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
    } catch {
      // The person copies it by hand. Without a mouse the address is hard to select.
      if (text.current) window.getSelection()?.selectAllChildren(text.current);
      setCopied(false);
    }
  };
  return (
    <div className="module-stack identity-accept">
      <dl className="module-context">
        <div>
          <dt>{c.acceptLabel}</dt>
          <dd ref={text} className="module-identifier">
            {address}
          </dd>
        </div>
      </dl>
      <p>{c.acceptAbout}</p>
      <Announced>{copied && c.addressCopied}</Announced>
      {copied === false && <Alert role="alert" type="error" message={c.addressNotCopied} />}
      <div className="module-actions">
        <Button onClick={() => void copy()}>{c.copyAddress}</Button>
      </div>
    </div>
  );
}

/** One application. A refused record shows nothing, not even its name. */
function Detail({
  connect,
  organization: { organization, can_manage },
  shown: { client_id, application_name, environment },
  draft,
  forget,
  focus,
  invitationUrl,
  added,
  back,
}: {
  connect: Connect;
  organization: Organization;
  shown: Application;
  draft: Draft | undefined;
  forget: () => void;
  /** The person opened the application here, so the focus comes along. */
  focus: boolean;
  /** The page where an invited person accepts. `null` when it is not known. */
  invitationUrl: string | null;
  /** Runs after a new address. */
  added: () => void;
  back: () => void;
}) {
  const c = useText();
  const detail = useAnswer(
    'application',
    useCallback(
      async (options: RequestOptions) =>
        (await connect()).getApplication(organization, client_id, options),
      [connect, organization, client_id],
    ),
    true,
  );
  const list = useCallback(
    async (options: RequestOptions) => (await connect()).listInvitations(client_id, options),
    [connect, client_id],
  );
  const invitations = useAnswer('invitations', can_manage ? list : null, true);
  const refused = detail.problem === 'forbidden';
  const place = { organization, application: client_id };
  const inviteText = ({ status, email_queued }: InviteResult) => {
    if (status === 'Accepted') return c.alreadyAccepted;
    if (email_queued === false) return c.invitedRecently;
    // An unknown result, and a service that does not say it, promise no e-mail.
    if (email_queued === null) return invitationUrl ? c.invitedListed : c.invitedListedOnly;
    return invitationUrl ? c.invited : c.invitedOnly;
  };
  // The service keeps the address in lower-case letters.
  const invitedRow = (email: string) =>
    invitations.value?.find((item) => item.email === foldCode(email));
  const invitedText = (email: string) => {
    const row = invitedRow(email);
    // The failure can be older than this write, so it proves nothing. The late read decides.
    if (row?.email_failed) return undefined;
    // The list proves the invitation. It does not say that a new e-mail is on its way.
    return row && inviteText({ status: row.status, email_queued: null });
  };
  return (
    <>
      <div>
        {/* A kept value takes the focus to its own field. */}
        <Button autoFocus={focus && !draft} onClick={once(back)}>
          {c.back}
        </Button>
      </div>
      <Section title={refused ? c.application : application_name}>
        {!refused && (
          <dl className="module-context">
            <div>
              <dt>{c.environment}</dt>
              <dd>{c[environment]}</dd>
            </div>
            <div>
              <dt>{c.clientId}</dt>
              <dd className="module-identifier">{client_id}</dd>
              <dd className="identity-muted">{c.clientIdHint}</dd>
            </div>
          </dl>
        )}
        <Part title={c.addresses}>
          <Answered from={detail}>
            {({ redirect_uris }) =>
              redirect_uris.length ? (
                <ul className="module-records">
                  {redirect_uris.map((address) => (
                    <li key={address} className="module-identifier">
                      {address}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>{c.noAddresses}</p>
              )
            }
          </Answered>
          {can_manage && !refused && (
            <ValueForm
              label={c.address}
              field="address"
              about={c.addressAbout}
              hint={c.addressHint}
              type="url"
              max={2048}
              check={(value) => newAddressProblem(value, detail.value?.redirect_uris)}
              action={c.addAddress}
              done={() => c.addressAdded}
              place={place}
              draft={draft}
              forget={forget}
              send={async (value, options) =>
                (await connect()).addReturnAddress(client_id, value, options)
              }
              saved={() => {
                added();
                detail.refresh();
              }}
              reread={detail.refresh}
              listed={{
                ...detail,
                done: (value) =>
                  detail.value?.redirect_uris.includes(value) ? c.addressAdded : undefined,
                absent: c.addressAbsent,
                found: added,
              }}
            />
          )}
        </Part>
        {can_manage && !refused && (
          <Part title={c.invitations}>
            <Answered from={invitations}>
              {(rows) =>
                rows.length ? (
                  <ul className="module-records">
                    {rows.map(({ email, status, email_failed }) => (
                      <li key={email}>
                        <div>{email}</div>
                        <span className="identity-muted">{c[status]}</span>
                        {email_failed && <div>{c.emailFailed}</div>}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>{c.noInvitations}</p>
                )
              }
            </Answered>
            <ValueForm
              label={c.email}
              field="email"
              about={c.emailAbout}
              hint={c.emailHint}
              type="email"
              max={254}
              check={emailProblem}
              action={c.invite}
              done={inviteText}
              place={place}
              draft={draft}
              forget={forget}
              send={async (value, options) =>
                (await connect()).inviteMember(client_id, value, options)
              }
              saved={invitations.refresh}
              reread={invitations.refresh}
              listed={{
                ...invitations,
                done: invitedText,
                absent: (email) =>
                  invitedRow(email)?.email_failed ? c.emailFailed : c.invitationAbsent,
              }}
            />
            <AcceptPage address={invitationUrl} />
          </Part>
        )}
      </Section>
    </>
  );
}

/** The applications and the usage of one organization. A new organization mounts it again. */
function OrganizationView({
  connect,
  organization,
  application,
  show,
  draft,
  forget,
  invitationUrl,
}: {
  connect: Connect;
  organization: Organization;
  /** The application in the address of the page. It opens only if the server listed it. */
  application: string | null;
  /** Writes the place into the address of the page. */
  show: (application?: string) => void;
  draft: Draft | undefined;
  /** Deletes the kept value. */
  forget: () => void;
  invitationUrl: string | null;
}) {
  const c = useText();
  const format = useUsageFormat();
  const people = { one: c.person, other: c.people };
  const id = useId();
  const { organization: key, can_manage } = organization;
  const applications = useAnswer(
    'applications',
    useCallback(
      async (options: RequestOptions) => (await connect()).listApplications(key, options),
      [connect, key],
    ),
    'failed',
  );
  const usage = useAnswer(
    'usage',
    useCallback(
      async (options: RequestOptions) => (await connect()).getUsage(key, options),
      [connect, key],
    ),
  );
  const [writes] = useState(() => new Map<string, Write>());
  // The new application is known from the server's reply before the list is read again.
  const [known, setKnown] = useState<Application>();
  const shown = [...(applications.value ?? []), ...(known ? [known] : [])].find(
    (item) => item.client_id === application,
  );
  // The control that gets the focus back when a form or an application closes. The browser's
  // back button closes an application too, so an open one is remembered here.
  const [last, setLast] = useState<string>();
  if (shown && last !== shown.client_id) setLast(shown.client_id);
  const [adding, setAdding] = useState(draft?.field === 'application');
  // The form closes together with the opening of the new application. If it closed before that,
  // the list would show for a moment and the second tap of a double tap would open another row.
  if (shown && adding) setAdding(false);
  // After a reload the browser keeps the focus. Only an opening on this page moves it.
  const [opened, setOpened] = useState(false);
  // The new application until its next step is done.
  const [fresh, setFresh] = useState<string>();
  const [environment, setEnvironment] = useState<Environment>(draft?.environment ?? 'test');
  const news = <Announced>{fresh && shown?.client_id === fresh && c.applicationAdded}</Announced>;
  if (shown)
    return (
      <>
        {news}
        <Detail
          key={shown.client_id}
          connect={connect}
          organization={organization}
          shown={shown}
          draft={draft?.application === shown.client_id ? draft : undefined}
          forget={forget}
          focus={opened}
          invitationUrl={invitationUrl}
          added={() => setFresh(undefined)}
          back={() => show()}
        />
      </>
    );
  return (
    <>
      {news}
      <Section title={c.applications}>
        {adding ? (
          <ValueForm
            label={c.applicationName}
            field="application"
            place={{ organization: key, application: '' }}
            draft={draft}
            forget={forget}
            closes
            environment={environment}
            action={c.add}
            send={async (name, options) =>
              (await connect()).registerApplication(key, name, environment, options)
            }
            saved={(added) => {
              setKnown(added);
              setFresh(added.client_id);
              setOpened(true);
              show(added.client_id);
              applications.refresh();
            }}
            reread={applications.refresh}
            listed={{
              ...applications,
              done: (name) =>
                applications.value?.some(
                  (item) =>
                    item.environment === environment &&
                    nameKey(item.application_name) === nameKey(name),
                )
                  ? c.applicationFound
                  : undefined,
              absent: c.applicationAbsent,
              writes,
            }}
            cancel={() => {
              forget();
              setLast('add');
              setAdding(false);
            }}
          >
            {(busy) => (
              <div className="module-stack identity-field">
                <label htmlFor={id}>{c.environment}</label>
                <Select<Environment>
                  id={id}
                  className="identity-select"
                  value={environment}
                  onChange={(next) => {
                    setEnvironment(next);
                    amendDraft(next);
                  }}
                  // While the write runs the choice stays. A disabled control would lose the focus.
                  {...(busy ? { open: false } : {})}
                  aria-disabled={busy}
                  aria-describedby={`${id}-hint ${id}-choice`}
                  options={(['test', 'live'] as const).map((value) => ({ value, label: c[value] }))}
                />
                <div id={`${id}-hint`} className="identity-muted">
                  {c.environmentShort}
                </div>
                <div id={`${id}-choice`} className="identity-muted">
                  {c.environmentHint}
                </div>
              </div>
            )}
          </ValueForm>
        ) : (
          can_manage &&
          applications.value && (
            <div>
              <Button
                type="primary"
                autoFocus={last === 'add'}
                onClick={() => {
                  setLast(undefined);
                  setEnvironment('test');
                  setAdding(true);
                }}
              >
                {c.addApplication}
              </Button>
            </div>
          )
        )}
        <Answered
          from={{
            ...applications,
            // The open form and its value stay. A failed list hides the usage, so both are read.
            refresh: () => {
              applications.refresh();
              if (usage.problem) usage.refresh();
            },
          }}
        >
          {(rows) =>
            rows.length ? (
              <ul className="module-records">
                {rows.map((row) => (
                  <li key={row.client_id}>
                    <button
                      type="button"
                      className="identity-row"
                      autoFocus={last === row.client_id}
                      onClick={once(() => {
                        setKnown(undefined);
                        setFresh(undefined);
                        setOpened(true);
                        show(row.client_id);
                      })}
                    >
                      <span>{row.application_name}</span>{' '}
                      <span className="identity-muted">{c[row.environment]}</span>{' '}
                      <span className="identity-open">{c.open}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p>{c.noApplications}</p>
            )
          }
        </Answered>
      </Section>
      {/* One problem is said once: without a list the usage stays hidden. */}
      {(!applications.problem || applications.value) && (
        <Section title={c.usage}>
          <Answered from={usage}>
            {(numbers) => (
              <dl className="module-context">
                {(
                  [
                    [c.month, format.month(numbers.month)],
                    [c.activeUsers, format.count(numbers.active_users)],
                    [c.freeLimit, format.people(numbers.free_limit, people)],
                    [c.freeRemaining, format.people(numbers.free_remaining, people)],
                  ] as const
                ).map(([label, shown]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{shown}</dd>
                  </div>
                ))}
              </dl>
            )}
          </Answered>
        </Section>
      )}
    </>
  );
}

function Identity({ connect }: { connect: Connect }) {
  const c = useText();
  const id = useId();
  const all = useAnswer(
    'organizations',
    useCallback(
      async (options: RequestOptions) => (await connect()).listOrganizations(options),
      [connect],
    ),
  );
  // The address of the page holds the place, so reload and the browser's back button work.
  const [params, setParams] = useSearchParams();
  const chosen = params.get('organization');
  const user = useModule()?.user ?? '';
  const [draft, setDraft] = useState(() => readDraft(params, user));
  const forget = () => {
    dropDraft();
    setDraft(undefined);
  };
  const show = (organization: string, application?: string) => {
    setParams({ organization, ...(application ? { application } : {}) });
  };
  // The one rule of the kept value: it lives only for a sign-in. Every other way out of this place
  // (menu, back, forward, list, organization) changes the address of the page first, and then the
  // value goes. A sign-in and a sign-out leave the address as it is.
  const returning = useRef(false);
  useEffect(() => {
    const here = location.href;
    return () => {
      if (location.href !== here && !returning.current) forget();
      returning.current = false;
    };
  }, [params]);
  useEffect(() => {
    // A value of another account or of another place goes at once.
    if (!draft) dropDraft();
    if (!draft?.organization || chosen) return;
    returning.current = true;
    // After a sign-out the person comes back through the menu. The value opens its own place.
    const { organization, application } = draft;
    setParams({ organization, ...(application && { application }) }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the page opens
  }, []);
  return (
    <>
      <Answered from={all}>
        {({ account_ready, service_url, invitation_url, organizations }) => {
          if (!account_ready)
            return (
              <Trouble
                problem="noAccount"
                service={service_url}
                retry={() => {
                  focusTitle();
                  all.refresh();
                }}
              />
            );
          const current =
            organizations.find((item) => item.organization === chosen) ?? organizations[0];
          if (!current)
            return (
              <>
                <p>{c.noOrganization}</p>
                <ValueForm
                  label={c.organizationName}
                  field="organization"
                  place={NOWHERE}
                  draft={draft}
                  forget={forget}
                  action={c.createOrganization}
                  send={async (name, options) =>
                    (await connect()).createOrganization(name, options)
                  }
                  saved={() => {
                    focusTitle();
                    all.refresh();
                  }}
                  reread={all.refresh}
                  failed={(value, problem) => {
                    focusTitle();
                    // This form goes away while the list is read. The new one gets its state.
                    setDraft({ user, ...NOWHERE, field: 'organization', value, problem });
                  }}
                />
              </>
            );
          return (
            <>
              {organizations.length > 1 ? (
                <div className="module-stack identity-field identity-form">
                  <label htmlFor={id}>{c.organization}</label>
                  <Select<string>
                    id={id}
                    className="identity-select"
                    value={current.organization}
                    onChange={(value) => show(value)}
                    optionRender={({ label }) => <span className="identity-choice">{label}</span>}
                    options={organizations.map((item) => ({
                      value: item.organization,
                      label: item.organization_name,
                    }))}
                  />
                </div>
              ) : (
                <dl>
                  <dt>{c.organization}</dt>
                  <dd>{current.organization_name}</dd>
                </dl>
              )}
              {!current.can_manage && <p>{c.readOnly}</p>}
              <OrganizationView
                key={current.organization}
                connect={connect}
                organization={current}
                application={current.organization === chosen ? params.get('application') : null}
                show={(application) => show(current.organization, application)}
                draft={draft?.organization === current.organization ? draft : undefined}
                forget={forget}
                invitationUrl={invitation_url}
              />
            </>
          );
        }}
      </Answered>
    </>
  );
}

export default function IdentityPage() {
  const c = useText();
  const connect = useModule()?.client?.identity;
  return (
    <ModuleFrame title={c.title}>
      <div className="module-stack identity-page">
        {connect ? <Identity connect={connect} /> : <Alert type="info" message={c.unavailable} />}
      </div>
    </ModuleFrame>
  );
}
