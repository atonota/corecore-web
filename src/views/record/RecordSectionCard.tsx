import { CaretDown, CaretRight } from '@phosphor-icons/react';
import { Button } from 'antd';
import { type CSSProperties, useId, useState } from 'react';
import { rtlIconProps } from '@/design/icon-direction';
import { CatalogField } from './catalog';
import { type LayoutSection } from './layout';
import { formatRecordMessage } from './messages';
import { formatLeaveBalance, prefillSourceNote } from './prefill';
import type {
  DocField,
  DocTypeMeta,
  RecordAssistRequest,
  RecordDataAdapter,
  RecordLocale,
  PrefillSource,
  SiteFormatting,
} from './types';

export function RecordSectionCard(props: {
  section: LayoutSection;
  collapsed: boolean;
  onToggleCollapse: () => void;
  effectiveDoc: Readonly<Record<string, unknown>>;
  baseRecord: Readonly<Record<string, unknown>>;
  prefillSources: Readonly<Record<string, PrefillSource>> | undefined;
  draftEdits: Readonly<Record<string, unknown>>;
  doctype: string;
  meta: DocTypeMeta;
  adapter: RecordDataAdapter;
  locale: RecordLocale;
  formatting?: SiteFormatting | undefined;
  isExistingRecord: boolean;
  isRecordReadOnly: boolean;
  dirtySet: ReadonlySet<string>;
  fieldErrors: Readonly<Record<string, string>>;
  isSaving: boolean;
  onFieldChange: (fieldname: string, nextValue: unknown) => void;
  onFieldAction: (field: DocField) => void;
  onAssistField?: ((request: RecordAssistRequest) => void) | undefined;
}) {
  const {
    section,
    collapsed,
    onToggleCollapse,
    effectiveDoc,
    baseRecord,
    prefillSources,
    draftEdits,
    doctype,
    meta,
    adapter,
    locale,
    formatting,
    isExistingRecord,
    isRecordReadOnly,
    dirtySet,
    fieldErrors,
    isSaving,
    onFieldChange,
    onFieldAction,
    onAssistField,
  } = props;

  // A closed section only hides its fields: a running upload must still reach the draft. The fields
  // are not built before the section is open for the first time.
  const [built, setBuilt] = useState(!collapsed);
  if (!collapsed && !built) setBuilt(true);
  const headingId = useId();
  const sectionLabel = section.label?.trim();
  const gridStyle = {
    '--rv-section-cols': String(section.effectiveColumnCount),
  } as CSSProperties;

  return (
    <section className="rv-section-card" aria-labelledby={sectionLabel ? headingId : undefined}>
      {sectionLabel ? (
        <div className="rv-section-header">
          <h2 id={headingId} className="rv-section-title">
            {sectionLabel}
          </h2>
          {section.collapsible ? (
            <Button
              type="text"
              icon={
                collapsed ? (
                  <CaretRight weight="regular" {...rtlIconProps('CaretRight')} />
                ) : (
                  <CaretDown weight="regular" />
                )
              }
              aria-expanded={!collapsed}
              aria-label={formatRecordMessage(locale, 'sectionCollapseToggle', {
                label: sectionLabel,
              })}
              onClick={onToggleCollapse}
            />
          ) : null}
        </div>
      ) : null}

      {section.description && !collapsed ? (
        <p className="rv-section-description">{section.description}</p>
      ) : null}

      {built ? (
        <div
          className="rv-section-grid"
          hidden={collapsed}
          style={collapsed ? { display: 'none' } : gridStyle}
        >
          {section.columns.map((col) => (
            <div key={col.key} className="rv-column">
              {col.label ? <h3 className="rv-column-title">{col.label}</h3> : null}
              {col.fields.map((field) => (
                <CatalogField
                  key={field.fieldname}
                  field={field}
                  value={effectiveDoc[field.fieldname]}
                  readOnlyDisplayValue={
                    !isExistingRecord &&
                    doctype === 'Leave Application' &&
                    field.fieldname === 'leave_balance'
                      ? formatLeaveBalance(effectiveDoc[field.fieldname], locale)
                      : undefined
                  }
                  doc={effectiveDoc}
                  doctype={doctype}
                  meta={meta}
                  adapter={adapter}
                  locale={locale}
                  formatting={formatting}
                  catalogVersion={meta.catalog_version}
                  isExistingRecord={isExistingRecord}
                  baseValue={baseRecord[field.fieldname]}
                  parentReadOnly={isRecordReadOnly}
                  isDirty={dirtySet.has(field.fieldname)}
                  isSubmitting={isSaving}
                  error={fieldErrors[field.fieldname]}
                  sourceNote={
                    field.fieldname in draftEdits
                      ? undefined
                      : prefillSourceNote(prefillSources?.[field.fieldname], locale)
                  }
                  onChange={onFieldChange}
                  onFieldAction={onFieldAction}
                  onAssistField={onAssistField}
                />
              ))}
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
