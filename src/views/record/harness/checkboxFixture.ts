import { validateDocTypeMeta } from '../schema';
import type { DocTypeMeta } from '../types';

/** Synthetic required checkbox followed by a required text field. No live adapter. */
export const CHECKBOX_META: DocTypeMeta = {
  schema: {
    name: 'Checkbox Example',
    module: 'Example',
    sensitivity: 'standard',
    title_field: 'title',
    search_fields: 'title',
    sort_field: 'modified',
    fields: [
      {
        fieldname: 'confirmed',
        fieldtype: 'Check',
        label: 'Bilgileri kontrol ettim',
        component: 'checkbox',
        read_only: false,
        sensitivity: 'standard',
        reqd: true,
        description: 'Göndermeden önce bilgileri kontrol edin.',
      },
      {
        fieldname: 'title',
        fieldtype: 'Data',
        label: 'Başlık',
        component: 'input',
        read_only: false,
        sensitivity: 'standard',
        reqd: true,
      },
    ],
  },
  child_tables: {},
  catalog_version: 2,
  meta_hash: 'checkbox-fixture',
  perm_version: 'checkbox-fixture',
  mobile_cache_allowed: false,
};

export function orderedCheckboxMeta(): DocTypeMeta {
  const [confirmed, title] = CHECKBOX_META.schema.fields;
  const tab = {
    fieldtype: 'Tab Break',
    component: 'tab',
    read_only: false,
    sensitivity: 'standard',
  };
  return validateDocTypeMeta({
    ...CHECKBOX_META,
    schema: {
      ...CHECKBOX_META.schema,
      fields: [
        { ...tab, fieldname: 'details', label: 'Bilgiler' },
        {
          ...tab,
          fieldname: 'custom_section',
          fieldtype: 'Section Break',
          component: 'section',
          label: 'Ayrıntılar',
          collapsible: true,
          collapsible_depends_on: { scope: 'doc', field: 'confirmed', op: 'falsy' },
        },
        title,
        { ...tab, fieldname: 'approval', label: 'Onay' },
        confirmed,
      ],
    },
  });
}
