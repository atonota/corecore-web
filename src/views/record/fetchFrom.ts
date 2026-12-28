import { RecordApiError } from './adapter';
import { normalizeDynamicLinkTarget } from './dynamicLink';
import type { DocField, RecordDataAdapter, RecordErrorCode } from './types';

/** One value that a link field copies from the linked record into a field of this record. */
export interface FetchRule {
  target: string;
  source: string;
}

/** The copy rules of a form. The key is the name of the link field. */
export type FetchPlan = ReadonlyMap<string, readonly FetchRule[]>;

const LINK_FIELD_TYPES: ReadonlySet<string> = new Set(['Link', 'Dynamic Link']);

// The desk form copies a value into these field types. It copies into any read-only field too.
const FETCH_TARGET_TYPES: ReadonlySet<string> = new Set([
  'Data',
  'Read Only',
  'Text',
  'Small Text',
  'Currency',
  'Check',
  'Text Editor',
  'Attach Image',
  'Code',
  'Link',
  'Float',
  'Int',
  'Date',
  'Datetime',
  'Select',
  'Duration',
  'Time',
  'Percent',
  'Phone',
  'Barcode',
  'Autocomplete',
  'Icon',
  'Color',
  'Rating',
]);

/**
 * Read the `fetch_from` settings of a form. A setting has the form `link_field.source_field`.
 * A setting is skipped when its link field is not a link field of the same form.
 */
export function buildFetchPlan(fields: readonly DocField[]): FetchPlan {
  const linkFieldNames = new Set(
    fields.filter((field) => LINK_FIELD_TYPES.has(field.fieldtype)).map((field) => field.fieldname),
  );
  const plan = new Map<string, FetchRule[]>();
  for (const field of fields) {
    if (!field.read_only && !FETCH_TARGET_TYPES.has(field.fieldtype)) {
      continue;
    }
    const [linkFieldName, source, ...extraParts] = (field.fetch_from ?? '').split('.');
    if (!linkFieldName || !source || extraParts.length > 0 || !linkFieldNames.has(linkFieldName)) {
      continue;
    }
    const rules = plan.get(linkFieldName) ?? [];
    rules.push({ target: field.fieldname, source });
    plan.set(linkFieldName, rules);
  }
  return plan;
}

/**
 * Return the new values of the target fields. `linked` is the record the link field points to.
 * When the link field is empty, `linked` is undefined and every target becomes empty.
 */
export function fetchedValues(
  rules: readonly FetchRule[],
  linked: Readonly<Record<string, unknown>> | undefined,
): Record<string, unknown> {
  const hasLinkedRecord = typeof linked?.['name'] === 'string' && linked['name'].length > 0;
  // The object has no prototype, so a target such as `__proto__` becomes an own entry.
  const changes = Object.create(null) as Record<string, unknown>;
  for (const rule of rules) {
    changes[rule.target] =
      hasLinkedRecord && Object.hasOwn(linked, rule.source) ? linked[rule.source] : '';
  }
  return changes;
}

/** The document type that a link field points to. A dynamic link reads it from another field. */
export function linkedDoctype(field: DocField, doc: Readonly<Record<string, unknown>>): string {
  const options = normalizeDynamicLinkTarget(field.options);
  return field.fieldtype === 'Dynamic Link' ? normalizeDynamicLinkTarget(doc[options]) : options;
}

/** The record that a link field points to in `doc`, as one text: document type and name. */
export function linkedRecordKey(field: DocField, doc: Readonly<Record<string, unknown>>): string {
  return JSON.stringify([
    linkedDoctype(field, doc),
    normalizeDynamicLinkTarget(doc[field.fieldname]),
  ]);
}

/** The dynamic links whose document type the field `typeFieldName` names. */
function dynamicLinksOf(fields: readonly DocField[], typeFieldName: string): string[] {
  return fields
    .filter(
      (field) =>
        field.fieldtype === 'Dynamic Link' &&
        normalizeDynamicLinkTarget(field.options) === typeFieldName,
    )
    .map((field) => field.fieldname);
}

/**
 * True when a field is copied only while it is empty (`fetch_if_empty`) and it has a value.
 * The server follows the same rule when it saves the record.
 */
function keepsItsValue(field: DocField, doc: Readonly<Record<string, unknown>>): boolean {
  return field.fetch_if_empty === true && Boolean(doc[field.fieldname]);
}

/** What copied values change in a record. */
export interface CopiedChanges {
  /** Every value to write: the copied values and the fields that they empty. */
  values: Record<string, unknown>;
  /** Link fields whose value changed. A read that still runs for one of them is out of date. */
  staleLinks: string[];
}

/**
 * Follows copied values through the form. `doc` is the record before the copy.
 *
 * A copied value can change the field that names the document type of a dynamic link. The
 * dynamic link is emptied then, and so is every value that it copied: its record name belongs
 * to the older document type. A copied value can also change a link field itself. Nothing is
 * read again for that link field, but a read that still runs for it answers for the older
 * link. A copied value wins over the emptying of the same field. The emptying also stops at
 * that field: what depends on it is emptied only when the copied value changes it.
 *
 * An emptied link field empties what it copied exactly once, whichever way the emptying
 * reaches it, so the order of the fields does not change the result. A dynamic link points to
 * a document type and a name. Its running read is out of date when either one changes.
 *
 * A copied value can also empty a link field. An empty link field points to no record, so
 * what it copied is emptied too, and no read is needed for that.
 *
 * A field that is copied only while it is empty keeps the value it has. It is not emptied
 * either. Such a field is a guarded field. `isOwnCopy` names the fields whose value the form itself copied into the draft. Such
 * a value is not kept: it belongs to the record that the link field pointed to before.
 *
 * `answeredLink` is the link field whose record was read. Copy rules can lead back to it. The
 * emptying then leaves it alone: the values of its own record were just copied.
 */
export function copiedChanges(
  fields: readonly DocField[],
  plan: FetchPlan,
  doc: Readonly<Record<string, unknown>>,
  fetched: Readonly<Record<string, unknown>>,
  answeredLink = '',
  isOwnCopy: (fieldName: string) => boolean = () => false,
): CopiedChanges {
  // The object has no prototype, so a target such as `__proto__` becomes an own entry.
  const values = Object.create(null) as Record<string, unknown>;
  const staleLinks = new Set<string>();
  const keptFields = new Set(
    fields
      .filter((field) => keepsItsValue(field, doc) && !isOwnCopy(field.fieldname))
      .map((field) => field.fieldname),
  );
  const pending = Object.entries(fetched).filter(([fieldName]) => !keptFields.has(fieldName));
  const copiedFields = new Set(pending.map(([fieldName]) => fieldName));
  const resetLinks = new Set<string>();
  const linksWithEmptiedCopies = new Set<string>();
  for (const [fieldName, copied] of pending) {
    values[fieldName] = copied;
  }
  // An emptied target can be a link field with copy rules of its own. Its copies are emptied
  // too. A link field is handled once, so copy rules that lead back to their start end.
  const emptyCopiesOf = (linkFieldName: string): void => {
    const rules = plan.get(linkFieldName);
    if (!rules || linksWithEmptiedCopies.has(linkFieldName)) {
      return;
    }
    linksWithEmptiedCopies.add(linkFieldName);
    staleLinks.add(linkFieldName);
    for (const [target, emptied] of Object.entries(fetchedValues(rules, undefined))) {
      if (copiedFields.has(target) || keptFields.has(target) || target === answeredLink) {
        continue;
      }
      if (!Object.hasOwn(values, target)) {
        values[target] = emptied;
        pending.push([target, emptied]);
      }
      emptyCopiesOf(target);
    }
  };
  for (const [fieldName, nextValue] of pending) {
    if (normalizeDynamicLinkTarget(doc[fieldName]) === normalizeDynamicLinkTarget(nextValue)) {
      continue;
    }
    if (plan.has(fieldName)) {
      staleLinks.add(fieldName);
      if (normalizeDynamicLinkTarget(nextValue) === '') {
        emptyCopiesOf(fieldName);
      } else {
        // The server copies the values of the new record when it saves, but only into the
        // guarded fields that are empty. So the older copy must leave those fields.
        for (const { target } of plan.get(fieldName) ?? []) {
          const field = fields.find((candidate) => candidate.fieldname === target);
          if (
            field &&
            keepsItsValue(field, doc) &&
            isOwnCopy(target) &&
            !Object.hasOwn(values, target)
          ) {
            values[target] = '';
            pending.push([target, '']);
          }
        }
      }
    }
    // A copied value stays. A dynamic link is emptied once, so a chain of dynamic links that
    // leads back to its start ends. A copy rule may have emptied the link before with another
    // empty value: the link still gets `null` here and its own copies are still emptied.
    const typeFields = [fieldName];
    for (const typeField of typeFields) {
      for (const emptiedLink of dynamicLinksOf(fields, typeField)) {
        if (copiedFields.has(emptiedLink) || resetLinks.has(emptiedLink)) {
          continue;
        }
        resetLinks.add(emptiedLink);
        values[emptiedLink] = null;
        typeFields.push(emptiedLink);
        emptyCopiesOf(emptiedLink);
      }
    }
  }
  // A copied document type can come together with the name that the dynamic link already has.
  // The name is the same then and the record is another one.
  const valueAfter = (fieldName: string): unknown =>
    Object.hasOwn(values, fieldName) ? values[fieldName] : doc[fieldName];
  for (const field of fields) {
    if (field.fieldtype !== 'Dynamic Link' || !plan.has(field.fieldname)) {
      continue;
    }
    const typeFieldName = normalizeDynamicLinkTarget(field.options);
    const typeBefore = normalizeDynamicLinkTarget(doc[typeFieldName]);
    if (typeBefore !== normalizeDynamicLinkTarget(valueAfter(typeFieldName))) {
      staleLinks.add(field.fieldname);
    }
  }
  return { values, staleLinks: [...staleLinks] };
}

/**
 * The guarded fields (`fetch_if_empty`) that a changed link field empties at once.
 *
 * The server does not replace a filled guarded field when it saves. So the copy of the older
 * record must leave the form before the read of the new record ends: the user can save during
 * that read, and the read can fail. A value that the user wrote or that is stored stays.
 */
export function emptiedGuardedCopies(
  fields: readonly DocField[],
  doc: Readonly<Record<string, unknown>>,
  changed: Readonly<Record<string, unknown>>,
  isOwnCopy: (fieldName: string) => boolean,
): Record<string, unknown> {
  // The user wrote the changed fields, so a guard on them does not stop the change.
  const maySet = (fieldName: string) => Object.hasOwn(changed, fieldName) || isOwnCopy(fieldName);
  const { values } = copiedChanges(fields, buildFetchPlan(fields), doc, changed, '', maySet);
  return Object.fromEntries(
    fields
      .filter(
        ({ fieldname, fetch_if_empty: guarded }) =>
          guarded === true &&
          Object.hasOwn(values, fieldname) &&
          !Object.hasOwn(changed, fieldname),
      )
      .map(({ fieldname }) => [fieldname, values[fieldname]]),
  );
}

/** Where a copied value in a draft came from. */
export interface CopySource {
  linkFieldName: string;
  /** `linkedRecordKey` of the link field when the value was copied. */
  record: string;
}

/** A draft after `draftWithoutStaleCopies`, and the names of the values that it lost. */
export interface KeptDraft {
  draft: Record<string, unknown>;
  removed: string[];
}

/**
 * Removes the copied values that no longer belong to their link field.
 *
 * `record` is a newer record that the draft is kept over, for example after a save conflict.
 * The newer record can change the document type or the name that a link field points to. A
 * value copied from the older record is removed from the draft then, so the form shows the
 * value of `record`. `sources` lists only copied values: a value that the user wrote stays.
 *
 * A removed value can itself be a link field or a document type. So the check runs again
 * until it removes nothing more.
 */
export function draftWithoutStaleCopies(
  fields: readonly DocField[],
  sources: ReadonlyMap<string, CopySource>,
  record: Readonly<Record<string, unknown>>,
  draft: Readonly<Record<string, unknown>>,
): KeptDraft {
  const removed = new Set<string>();
  let kept = Object.fromEntries(Object.entries(draft));
  // Each round removes at least one copied value, so one round for each of them is enough.
  for (let round = 0; round < sources.size; round += 1) {
    const doc = { ...record, ...kept };
    const stale = [...sources].filter(([target, source]) => {
      const linkField = fields.find((field) => field.fieldname === source.linkFieldName);
      return (
        Object.hasOwn(kept, target) &&
        linkField !== undefined &&
        linkedRecordKey(linkField, doc) !== source.record
      );
    });
    if (stale.length === 0) {
      break;
    }
    for (const [target] of stale) {
      removed.add(target);
    }
    kept = Object.fromEntries(Object.entries(draft).filter(([name]) => !removed.has(name)));
  }
  return { draft: kept, removed: [...removed] };
}

/** What `loadFetchedValues` needs to read the record that a link field points to. */
export interface LoadFetchedValuesParams {
  /** Document type of the linked record. */
  doctype: string;
  /** Name of the linked record. An empty name means that the link field is empty. */
  name: string;
  rules: readonly FetchRule[];
  signal?: AbortSignal | undefined;
}

// With these errors the linked record cannot be read, so the targets are emptied.
const UNREADABLE_RECORD_CODES: ReadonlySet<RecordErrorCode> = new Set([
  'unauthorized',
  'not_found',
]);

/**
 * Reads the linked record and returns the new value of every copy target.
 *
 * No request is sent when the link field is empty or has no copy rule. When the user may not
 * read the linked record, or the record does not exist, every target is emptied. Any other
 * error is thrown again, so the caller keeps the values it has.
 */
export async function loadFetchedValues(
  adapter: Pick<RecordDataAdapter, 'getRecord'>,
  params: LoadFetchedValuesParams,
): Promise<Record<string, unknown>> {
  if (params.rules.length === 0 || params.doctype === '' || params.name === '') {
    return fetchedValues(params.rules, undefined);
  }
  try {
    const linkedRecord = await adapter.getRecord({
      doctype: params.doctype,
      name: params.name,
      signal: params.signal,
    });
    return fetchedValues(params.rules, linkedRecord);
  } catch (error) {
    if (error instanceof RecordApiError && UNREADABLE_RECORD_CODES.has(error.code)) {
      return fetchedValues(params.rules, undefined);
    }
    throw error;
  }
}
