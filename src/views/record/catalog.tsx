import { CalendarBlank, Clock, Sparkle, WarningCircle } from '@phosphor-icons/react';
import { Button, Checkbox, InputNumber, Select } from 'antd';
import { PlainInput as Input } from '@/components/controls';
import { useState, type ReactNode } from 'react';

import { formatPhone, localeBundle, textMatches, toE164Phone } from '@/app/locale';
import type { CountryRules } from '@/app/locale';
import { useCountry } from '@/app/locale/language-context';
import { UnreadNumber } from '@/app/locale/unread-number';
import { useNumberInput } from '@/app/locale/useNumberInput';

import { CATALOG_VERSION, resolveCatalogEntry } from './catalogRegistry';
import { indexBaseRows } from './childBase';
import { evaluateFieldState, isDocumentTruthy } from './conditions';
import { normalizeDynamicLinkTarget } from './dynamicLink';
import { ChildTableField, TableMultiSelectField } from './fields/ChildTableField';
import { type FieldControlA11yProps, FieldShell } from './fields/FieldShell';
import { isOptionalPersonSurname } from './layout';
import { isEmailDocField, isPhoneDocField, phoneOptionsFromFormatting } from './validation';
import { LinkField } from './fields/LinkField';
import { LinkValue } from './fields/LinkValue';
import { RichEditorField, SafeFormattedView } from './fields/RichContentFields';
import {
  AttachField,
  BarcodeField,
  ButtonField,
  ColorField,
  GeolocationField,
  RatingField,
  SignatureField,
} from './fields/SpecializedFields';
import { formatRecordMessage } from './messages';
import { decimalSeparatorOf } from './numberFormat';
import { useRecordOverrides } from './overrides';
import { deriveSelectChoices } from './selectChoices';
import type {
  RecordAssistRequest,
  DocField,
  DocTypeMeta,
  RecordDataAdapter,
  RecordLocale,
  SiteFormatting,
} from './types';

function resolveLinkFilters(
  config: DocField['link_filters'],
  doc: Readonly<Record<string, unknown>>,
  parentDoc?: Readonly<Record<string, unknown>>,
) {
  const resolve = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(resolve);
    if (typeof value !== 'string') return value;
    const reference = /^(?:eval:\s*)?(doc|parent)\.([\p{L}\p{N}_]+)$/u.exec(value);
    if (reference?.[2]) {
      const document = reference[1] === 'parent' ? parentDoc : doc;
      const fieldname = reference[2];
      return document && Object.hasOwn(document, fieldname) ? (document[fieldname] ?? null) : null;
    }
    return value;
  };

  return Array.isArray(config)
    ? config.map((tuple: readonly unknown[]) =>
        tuple.map((value, index) => (index === tuple.length - 1 ? resolve(value) : value)),
      )
    : config &&
        Object.fromEntries(Object.entries(config).map(([key, value]) => [key, resolve(value)]));
}

function parsePrecision(
  precision: string | null | undefined,
  fallback?: number,
): number | undefined {
  if (!precision) {
    return fallback;
  }
  const parsed = Number.parseInt(precision, 10);
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= 9 ? parsed : fallback;
}

/**
 * Currency code of an amount. The setting names the field that holds it. In a child table the row
 * comes first, then the parent record. The setting may also be the code itself.
 * The result is empty when the record does not hold the currency. A setting such as
 * `Company:company:default_currency` points to another record, which the form does not read.
 * Without a setting the result is `undefined`: only then the currency of the site applies.
 */
function currencyCodeOf(
  setting: string | null | undefined,
  ...docs: (Readonly<Record<string, unknown>> | undefined)[]
): string | undefined {
  if (!setting) return undefined;
  for (const doc of docs) {
    const code = doc && Object.hasOwn(doc, setting) ? doc[setting] : undefined;
    if (typeof code === 'string' && code.trim()) return code.trim();
  }
  return /^[A-Z]{3}$/.test(setting) ? setting : '';
}

function toDatetimeLocalInput(frappeValue: unknown): string {
  if (typeof frappeValue !== 'string' || frappeValue.trim().length === 0) {
    return '';
  }
  const withoutMicros = frappeValue.trim().split('.')[0] ?? '';
  return withoutMicros.replace(' ', 'T');
}

function fromDatetimeLocalInput(localValue: string): string {
  const trimmed = localValue.trim();
  if (!trimmed) {
    return '';
  }
  const withSpace = trimmed.replace('T', ' ');
  return withSpace.length === 16 ? `${withSpace}:00` : withSpace;
}

function formatScalarReadOnly(
  value: unknown,
  locale: RecordLocale,
  country: CountryRules | null | undefined,
): string {
  if (value === null || value === undefined || value === '') {
    return formatRecordMessage(locale, 'readOnlyEmpty');
  }
  if (typeof value === 'boolean') {
    return value ? '1' : '0';
  }
  if (typeof value === 'number') {
    const { intl } = localeBundle(locale);
    return country?.writeNumber?.(intl, value, { maximumFractionDigits: 20 }) ?? String(value);
  }
  if (typeof value === 'string') {
    return value;
  }
  return JSON.stringify(value);
}

export interface CatalogFieldProps {
  field: DocField;
  value: unknown;
  /** Presentation only: the underlying record value stays available to rules and saving. */
  readOnlyDisplayValue?: string | undefined;
  doc: Readonly<Record<string, unknown>>;
  parentDoc?: Readonly<Record<string, unknown>> | undefined;
  doctype: string;
  meta: DocTypeMeta;
  adapter: RecordDataAdapter;
  locale: RecordLocale;
  formatting?: SiteFormatting | undefined;
  catalogVersion?: number | undefined;
  isExistingRecord?: boolean | undefined;
  baseValue?: unknown;
  parentReadOnly?: boolean | undefined;
  isDirty?: boolean | undefined;
  isSubmitting?: boolean | undefined;
  error?: string | undefined;
  sourceNote?: string | undefined;
  compactCell?: boolean | undefined;
  onChange: (fieldname: string, nextValue: unknown) => void;
  onFieldAction?: ((field: DocField) => void) | undefined;
  /** If given, a single "Write with assistant" button shows on long text fields. */
  onAssistField?: ((request: RecordAssistRequest) => void) | undefined;
}

function PhoneInputControl(props: {
  a11y: FieldControlA11yProps;
  cellLabel?: { 'aria-label': string } | false;
  field: DocField;
  strVal: string;
  locale: RecordLocale;
  doc: Readonly<Record<string, unknown>>;
  parentDoc: Readonly<Record<string, unknown>> | undefined;
  formatting: SiteFormatting | undefined;
  readOnly: boolean;
  compactCell: boolean;
  onChange: (fieldname: string, nextValue: unknown) => void;
}) {
  const {
    a11y,
    cellLabel,
    field,
    strVal,
    locale,
    doc,
    parentDoc,
    formatting,
    readOnly,
    compactCell,
    onChange,
  } = props;
  const phoneOptions = phoneOptionsFromFormatting(formatting, { locale, doc, parentDoc });
  const formatted = strVal ? formatPhone(strVal, phoneOptions) : '';
  const [activeDraft, setActiveDraft] = useState<{ boundValue: string; text: string } | null>(null);

  const displayed =
    !readOnly && activeDraft !== null && activeDraft.boundValue === strVal
      ? activeDraft.text
      : formatted;

  return (
    <Input
      id={a11y.controlId}
      {...cellLabel}
      aria-labelledby={a11y.labelId}
      aria-describedby={a11y.ariaDescribedBy}
      aria-invalid={a11y.ariaInvalid}
      size={compactCell ? 'small' : 'middle'}
      type="tel"
      inputMode="tel"
      readOnly={readOnly}
      value={displayed}
      onFocus={() => {
        if (!readOnly) {
          setActiveDraft({ boundValue: strVal, text: formatted });
        }
      }}
      onBlur={() => setActiveDraft(null)}
      onChange={(e) => {
        const nextText = e.target.value;
        const trimmed = nextText.trim();
        if (trimmed === '') {
          setActiveDraft({ boundValue: '', text: nextText });
          onChange(field.fieldname, '');
          return;
        }
        const canonical = toE164Phone(nextText, phoneOptions) ?? nextText;
        setActiveDraft({ boundValue: canonical, text: nextText });
        onChange(field.fieldname, canonical);
      }}
    />
  );
}

/** Hard fields that open the assistant: free long text. Code and JSON are out of scope. */
const ASSISTABLE_TYPES: ReadonlySet<string> = new Set([
  'Small Text',
  'Text',
  'Long Text',
  'Text Editor',
  'Markdown',
]);

/** Error border of the box. */
const numberStatus = (a11y: FieldControlA11yProps) =>
  a11y.ariaInvalid ? ({ status: 'error' } as const) : {};

const DATE_TYPES: ReadonlySet<string> = new Set(['Date', 'Datetime', 'Time']);

export function CatalogField(props: CatalogFieldProps): ReactNode {
  const {
    field,
    value,
    doc,
    parentDoc,
    doctype,
    meta,
    adapter,
    locale,
    formatting,
    catalogVersion = CATALOG_VERSION,
    isExistingRecord,
    baseValue,
    parentReadOnly,
    isDirty,
    isSubmitting = false,
    error: formError,
    sourceNote,
    readOnlyDisplayValue,
    compactCell = false,
    onChange,
    onFieldAction,
    onAssistField,
  } = props;

  const currencyPrecision = parsePrecision(field.precision, 2) ?? 2;
  const country = useCountry();
  // Unclear text stays in the field and stops the save. The error shows once the user leaves the field.
  const error =
    formError ??
    (value instanceof UnreadNumber && value.settled
      ? value.message(locale, field.label ?? field.fieldname)
      : undefined);
  const numberField = {
    value,
    min: field.non_negative === true ? 0 : undefined,
    onChange: (next: UnreadNumber | null) => onChange(field.fieldname, next),
  };
  // A whole number may be a year: 2026 is not shown as 2.026. A duration is never a year.
  const integerInput = useNumberInput({
    ...numberField,
    precision: 0,
    grouping: field.fieldtype === 'Duration' || 'read',
  });
  // The country's format wins over the site's format in `formatting`.
  const floatInput = useNumberInput({
    ...numberField,
    precision: parsePrecision(field.precision),
  });
  const currencyInput = useNumberInput({ ...numberField, precision: currencyPrecision });
  const fieldOverride = useRecordOverrides().fieldRenderer(doctype, field.fieldname);
  const state = evaluateFieldState(field, {
    doc,
    parent: parentDoc,
    isExistingRecord,
    baseValue,
    parentReadOnly,
  });
  const effectiveRequired = state.required && !isOptionalPersonSurname(meta.schema.fields, field);

  if (!state.visible) {
    return null;
  }

  const entry = resolveCatalogEntry(field, Math.min(CATALOG_VERSION, catalogVersion));

  if (entry.kind === 'layout') {
    return null;
  }

  if (fieldOverride) {
    return (
      <FieldShell
        field={field}
        locale={locale}
        required={effectiveRequired}
        isDirty={isDirty}
        error={error}
        sourceNote={sourceNote}
        hideLabel={compactCell}
      >
        {(a11y) =>
          fieldOverride({
            a11y,
            field,
            value,
            doc,
            readOnly: state.readOnly,
            required: effectiveRequired,
            locale,
            onChange: (nextValue) => onChange(field.fieldname, nextValue),
          })
        }
      </FieldShell>
    );
  }

  if (!entry.supported) {
    return (
      <FieldShell field={field} locale={locale} hideLabel={compactCell}>
        {() => (
          <div className="rv-unsupported-box" role="note">
            <div className="rv-field-header">
              <WarningCircle weight="regular" />
              <strong>
                {formatRecordMessage(locale, 'unsupportedFieldTitle', {
                  fieldtype: field.fieldtype,
                })}
              </strong>
            </div>
            <span className="rv-field-help">
              {formatRecordMessage(locale, 'unsupportedFieldDescription')}
            </span>
          </div>
        )}
      </FieldShell>
    );
  }

  if (entry.canonicalType === 'Heading') {
    return <h3 className="rv-section-title">{field.label ?? field.fieldname}</h3>;
  }

  if (entry.canonicalType === 'HTML') {
    const htmlSource =
      typeof field.options === 'string' && field.options.length > 0
        ? field.options
        : typeof value === 'string'
          ? value
          : '';
    return <SafeFormattedView content={htmlSource} locale={locale} emptyKey="readOnlyEmpty" />;
  }

  if (entry.canonicalType === 'Button') {
    return (
      <ButtonField
        field={field}
        disabled={state.readOnly || isSubmitting}
        onAction={onFieldAction}
      />
    );
  }

  if (entry.canonicalType === 'Check') {
    const checked = value === true || value === 1 || value === '1';
    return (
      <FieldShell
        field={field}
        locale={locale}
        required={state.required}
        isDirty={isDirty}
        error={error}
        hideLabel
        // No marker is drawn in a table cell. The field in the cell belongs to the child table, the document type belongs to the parent document.
        helpBesideControl={!compactCell}
      >
        {(a11y) => (
          <Checkbox
            id={a11y.controlId}
            aria-describedby={a11y.ariaDescribedBy}
            aria-invalid={a11y.ariaInvalid || undefined}
            checked={checked}
            disabled={state.readOnly}
            onChange={(e) => onChange(field.fieldname, e.target.checked ? 1 : 0)}
          >
            {field.label ?? field.fieldname}
          </Checkbox>
        )}
      </FieldShell>
    );
  }

  // The label of a table cell is the column title, and the label node of the cell is hidden.
  // axe does not count a hidden label on a field that also has a description.
  const cellLabel = compactCell && { 'aria-label': field.label ?? field.fieldname };
  const renderControl = (a11y: FieldControlA11yProps): ReactNode => {
    if (state.readOnly && readOnlyDisplayValue !== undefined) {
      return (
        <Input
          id={a11y.controlId}
          aria-labelledby={a11y.labelId}
          aria-describedby={a11y.ariaDescribedBy}
          aria-invalid={a11y.ariaInvalid}
          readOnly
          value={readOnlyDisplayValue}
        />
      );
    }
    const strVal =
      typeof value === 'string'
        ? value
        : value === null || value === undefined
          ? ''
          : String(value);

    switch (entry.canonicalType) {
      case 'Read Only':
        return (
          <div
            id={a11y.controlId}
            role="textbox"
            aria-readonly="true"
            aria-describedby={a11y.ariaDescribedBy}
            aria-labelledby={a11y.labelId}
            className="rv-readonly-box"
          >
            {formatScalarReadOnly(value, locale, country)}
          </div>
        );

      case 'Data':
      case 'Phone': {
        if (isPhoneDocField(field)) {
          return (
            <PhoneInputControl
              a11y={a11y}
              cellLabel={cellLabel}
              field={field}
              strVal={strVal}
              locale={locale}
              doc={doc}
              parentDoc={parentDoc}
              formatting={formatting}
              readOnly={state.readOnly}
              compactCell={compactCell}
              onChange={onChange}
            />
          );
        }
        const isEmail = isEmailDocField(field);
        const isUrl = field.options === 'URL';
        return (
          <Input
            id={a11y.controlId}
            {...cellLabel}
            aria-labelledby={a11y.labelId}
            aria-describedby={a11y.ariaDescribedBy}
            aria-invalid={a11y.ariaInvalid}
            type={isUrl ? 'url' : 'text'}
            {...(isEmail
              ? { inputMode: 'email' as const }
              : isUrl
                ? { inputMode: 'url' as const }
                : {})}
            readOnly={state.readOnly}
            {...(typeof field.length === 'number' && field.length > 0
              ? { maxLength: field.length }
              : {})}
            value={strVal}
            onChange={(e) => onChange(field.fieldname, e.target.value)}
          />
        );
      }

      case 'Password':
        return (
          <Input.Password
            id={a11y.controlId}
            aria-labelledby={a11y.labelId}
            aria-describedby={a11y.ariaDescribedBy}
            aria-invalid={a11y.ariaInvalid}
            readOnly={state.readOnly}
            autoComplete="new-password"
            value={strVal}
            onChange={(e) => onChange(field.fieldname, e.target.value)}
          />
        );

      case 'Int':
      case 'Duration': {
        const numVal =
          typeof value === 'number'
            ? value
            : value === '' || value === null || value === undefined
              ? null
              : Number(value);
        return (
          <InputNumber<number>
            id={a11y.controlId}
            {...cellLabel}
            aria-labelledby={a11y.labelId}
            aria-describedby={a11y.ariaDescribedBy}
            aria-invalid={a11y.ariaInvalid}
            style={{ width: '100%', fontVariantNumeric: 'tabular-nums' }}
            precision={0}
            step={1}
            {...(field.non_negative === true ? { min: 0 } : {})}
            readOnly={state.readOnly}
            value={numVal !== null && Number.isFinite(numVal) ? numVal : null}
            {...integerInput}
            {...numberStatus(a11y)}
            onChange={(next) => onChange(field.fieldname, next)}
          />
        );
      }

      case 'Float':
      case 'Percent': {
        const numVal =
          typeof value === 'number'
            ? value
            : value === '' || value === null || value === undefined
              ? null
              : Number(value);
        const prec = parsePrecision(field.precision);
        return (
          <InputNumber<number>
            id={a11y.controlId}
            {...cellLabel}
            aria-labelledby={a11y.labelId}
            aria-describedby={a11y.ariaDescribedBy}
            aria-invalid={a11y.ariaInvalid}
            style={{ width: '100%', fontVariantNumeric: 'tabular-nums' }}
            decimalSeparator={decimalSeparatorOf(formatting?.number_format)}
            {...(prec !== undefined ? { precision: prec } : {})}
            {...(field.non_negative === true ? { min: 0 } : {})}
            {...(entry.canonicalType === 'Percent' ? { addonAfter: '%' } : {})}
            readOnly={state.readOnly}
            value={numVal !== null && Number.isFinite(numVal) ? numVal : null}
            {...floatInput}
            {...numberStatus(a11y)}
            onChange={(next) => onChange(field.fieldname, next)}
          />
        );
      }

      case 'Currency': {
        const numVal =
          typeof value === 'number'
            ? value
            : value === '' || value === null || value === undefined
              ? null
              : Number(value);
        return (
          <InputNumber<number>
            id={a11y.controlId}
            {...cellLabel}
            aria-labelledby={a11y.labelId}
            aria-describedby={a11y.ariaDescribedBy}
            aria-invalid={a11y.ariaInvalid}
            style={{ width: '100%', fontVariantNumeric: 'tabular-nums' }}
            decimalSeparator={decimalSeparatorOf(formatting?.number_format)}
            precision={currencyPrecision}
            {...(field.non_negative === true ? { min: 0 } : {})}
            // The fragment keeps the prefix node when the code is unknown, so the box is not rebuilt
            // and the typed text and the focus stay when the currency arrives.
            prefix={<>{currencyCodeOf(field.options, doc, parentDoc) ?? formatting?.currency}</>}
            readOnly={state.readOnly}
            value={numVal !== null && Number.isFinite(numVal) ? numVal : null}
            {...currencyInput}
            {...numberStatus(a11y)}
            onChange={(next) => onChange(field.fieldname, next)}
          />
        );
      }

      case 'Select':
      case 'Autocomplete': {
        const choices = deriveSelectChoices(field);
        const selectVal: string | undefined = isDocumentTruthy(strVal) ? strVal : undefined;
        return (
          <Select<string | undefined>
            id={a11y.controlId}
            aria-labelledby={a11y.labelId}
            aria-describedby={a11y.ariaDescribedBy}
            aria-invalid={a11y.ariaInvalid}
            style={{ width: '100%' }}
            showSearch={entry.canonicalType === 'Autocomplete' || choices.length > 6}
            // The built-in antd filter ignores the user's language (GILT 10).
            filterOption={(input, option) =>
              textMatches(String(option?.label ?? ''), input, localeBundle(locale).intl)
            }
            allowClear={!state.required && !state.readOnly}
            disabled={state.readOnly}
            placeholder={formatRecordMessage(locale, 'selectPlaceholder')}
            options={choices}
            value={selectVal}
            onChange={(next) => onChange(field.fieldname, next ?? null)}
          />
        );
      }

      case 'Link':
      case 'Dynamic Link': {
        const dynamic = entry.canonicalType === 'Dynamic Link';
        const options = normalizeDynamicLinkTarget(field.options);
        const rawTarget = dynamic
          ? Object.hasOwn(doc, options)
            ? doc[options]
            : undefined
          : options;
        const target = normalizeDynamicLinkTarget(rawTarget);
        const filters = resolveLinkFilters(field.link_filters, doc, parentDoc);
        const selectedValue = typeof value === 'string' ? value : null;
        if (state.readOnly && !dynamic) {
          return (
            <LinkValue targetDoctype={target} value={selectedValue} locale={locale} a11y={a11y} />
          );
        }
        return (
          <LinkField
            key={JSON.stringify([target, filters])}
            filters={filters}
            field={field}
            targetDoctype={target}
            placeholderOverride={
              dynamic && !target ? formatRecordMessage(locale, 'linkSelectTargetFirst') : undefined
            }
            referenceDoctype={doctype}
            value={selectedValue}
            readOnly={state.readOnly}
            required={state.required}
            locale={locale}
            adapter={adapter}
            a11y={a11y}
            onChange={(next) => onChange(field.fieldname, next)}
          />
        );
      }

      case 'Date':
        return (
          <Input
            id={a11y.controlId}
            aria-labelledby={a11y.labelId}
            aria-describedby={a11y.ariaDescribedBy}
            aria-invalid={a11y.ariaInvalid}
            {...cellLabel}
            type="date"
            suffix={<CalendarBlank weight="regular" />}
            readOnly={state.readOnly}
            value={strVal}
            onChange={(e) => onChange(field.fieldname, e.target.value)}
          />
        );

      case 'Datetime':
        return (
          <Input
            id={a11y.controlId}
            aria-labelledby={a11y.labelId}
            aria-describedby={a11y.ariaDescribedBy}
            aria-invalid={a11y.ariaInvalid}
            {...cellLabel}
            type="datetime-local"
            step={1}
            suffix={<CalendarBlank weight="regular" />}
            readOnly={state.readOnly}
            value={toDatetimeLocalInput(value)}
            onChange={(e) => onChange(field.fieldname, fromDatetimeLocalInput(e.target.value))}
          />
        );

      case 'Time':
        return (
          <Input
            id={a11y.controlId}
            aria-labelledby={a11y.labelId}
            aria-describedby={a11y.ariaDescribedBy}
            aria-invalid={a11y.ariaInvalid}
            {...cellLabel}
            type="time"
            step={1}
            suffix={<Clock weight="regular" />}
            readOnly={state.readOnly}
            value={strVal}
            onChange={(e) => onChange(field.fieldname, e.target.value)}
          />
        );

      case 'Small Text':
      case 'Text':
      case 'Long Text':
      case 'Code':
      case 'JSON': {
        const rows =
          entry.canonicalType === 'Small Text' ? 3 : entry.canonicalType === 'Long Text' ? 6 : 4;
        const isCode = entry.canonicalType === 'Code' || entry.canonicalType === 'JSON';
        return (
          <Input.TextArea
            id={a11y.controlId}
            aria-labelledby={a11y.labelId}
            aria-describedby={a11y.ariaDescribedBy}
            aria-invalid={a11y.ariaInvalid}
            rows={rows}
            readOnly={state.readOnly}
            {...(typeof field.length === 'number' && field.length > 0
              ? { maxLength: field.length }
              : {})}
            {...(isCode ? { style: { fontFamily: 'var(--rv-font-mono)' } } : {})}
            value={strVal}
            onChange={(e) => onChange(field.fieldname, e.target.value)}
          />
        );
      }

      case 'Text Editor':
      case 'Markdown':
        return (
          <RichEditorField
            value={strVal}
            readOnly={state.readOnly}
            locale={locale}
            maxLength={field.length}
            a11y={a11y}
            onChange={(next) => onChange(field.fieldname, next)}
          />
        );

      case 'Attach':
      case 'Attach Image': {
        const uploadFile = adapter.uploadFile;
        return (
          <AttachField
            value={typeof value === 'string' ? value : null}
            isImage={entry.canonicalType === 'Attach Image'}
            readOnly={state.readOnly}
            locale={locale}
            a11y={a11y}
            upload={
              uploadFile
                ? (file) =>
                    uploadFile.call(adapter, {
                      file,
                      doctype,
                      fieldname: field.fieldname,
                    })
                : undefined
            }
            onChange={(next) => onChange(field.fieldname, next)}
          />
        );
      }

      case 'Table': {
        const baseRows = indexBaseRows(baseValue);
        return (
          <ChildTableField
            field={field}
            value={value}
            parentDoc={doc}
            meta={meta}
            readOnly={state.readOnly}
            locale={locale}
            renderCell={(cellParams) => {
              const rowName = cellParams.row['name'];
              const baseRow = typeof rowName === 'string' ? baseRows.get(rowName) : undefined;
              return (
                <CatalogField
                  field={cellParams.field}
                  value={cellParams.value}
                  doc={cellParams.row}
                  parentDoc={doc}
                  doctype={field.options ?? doctype}
                  meta={meta}
                  adapter={adapter}
                  locale={locale}
                  formatting={formatting}
                  catalogVersion={catalogVersion}
                  isExistingRecord={isExistingRecord === true && baseRow !== undefined}
                  baseValue={baseRow?.[cellParams.field.fieldname]}
                  parentReadOnly={cellParams.readOnly}
                  compactCell
                  onChange={(_fname, nextCellVal) => cellParams.onCellChange(nextCellVal)}
                />
              );
            }}
            onChange={(nextRows) => onChange(field.fieldname, nextRows)}
          />
        );
      }

      case 'Table MultiSelect': {
        const child = field.options ? meta.child_tables[field.options] : undefined;
        const link = child?.fields.find(
          (candidate) => candidate.fieldtype === 'Link' && candidate.options,
        );
        const filters = field.link_filters
          ? resolveLinkFilters(field.link_filters, doc, parentDoc)
          : resolveLinkFilters(link?.link_filters, {}, doc);
        return (
          <TableMultiSelectField
            key={JSON.stringify([link?.options, filters])}
            linkChildField={link}
            filters={filters}
            field={field}
            value={value}
            referenceDoctype={doctype}
            readOnly={state.readOnly}
            locale={locale}
            adapter={adapter}
            a11y={a11y}
            onChange={(nextRows) => onChange(field.fieldname, nextRows)}
          />
        );
      }

      case 'Rating':
        return (
          <RatingField
            field={field}
            value={value}
            readOnly={state.readOnly}
            a11y={a11y}
            onChange={(next) => onChange(field.fieldname, next)}
          />
        );

      case 'Signature':
        return (
          <SignatureField
            value={typeof value === 'string' ? value : null}
            readOnly={state.readOnly}
            locale={locale}
            a11y={a11y}
            onChange={(next) => onChange(field.fieldname, next)}
          />
        );

      case 'Geolocation':
        return (
          <GeolocationField
            value={value}
            readOnly={state.readOnly}
            locale={locale}
            a11y={a11y}
            onChange={(next) => onChange(field.fieldname, next)}
          />
        );

      case 'Color':
        return (
          <ColorField
            value={strVal}
            readOnly={state.readOnly}
            locale={locale}
            a11y={a11y}
            onChange={(next) => onChange(field.fieldname, next)}
          />
        );

      case 'Barcode':
        return (
          <BarcodeField
            value={strVal}
            readOnly={state.readOnly}
            locale={locale}
            a11y={a11y}
            onChange={(next) => onChange(field.fieldname, next)}
          />
        );

      default:
        return null;
    }
  };

  const canAssist =
    onAssistField !== undefined &&
    !compactCell &&
    !state.readOnly &&
    ASSISTABLE_TYPES.has(entry.canonicalType);
  const assistAction = canAssist
    ? (labelId: string) => (
        <Button
          type="text"
          htmlType="button"
          className="rv-field-assist"
          icon={<Sparkle weight="regular" aria-hidden="true" />}
          aria-describedby={labelId}
          disabled={isSubmitting}
          onClick={() =>
            onAssistField({
              doctype,
              fieldname: field.fieldname,
              label: field.label ?? field.fieldname,
              value: typeof value === 'string' ? value : '',
            })
          }
        >
          {formatRecordMessage(locale, 'assistFieldAction')}
        </Button>
      )
    : undefined;

  return (
    <FieldShell
      field={field}
      locale={locale}
      required={effectiveRequired}
      isDirty={isDirty}
      error={error}
      sourceNote={sourceNote}
      // The browser draws a date field in its own format. This line shows how it was read.
      valueNote={
        DATE_TYPES.has(entry.canonicalType)
          ? country?.fieldText(localeBundle(locale).intl, value)
          : undefined
      }
      hideLabel={compactCell}
      assistAction={assistAction}
    >
      {renderControl}
    </FieldShell>
  );
}
