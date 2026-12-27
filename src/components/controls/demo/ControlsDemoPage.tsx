/**
 * Controls demo page. It opens at `/_demo/controls` only in the e2e build.
 * The route line is in `src/shell/routes.ts`.
 */
import { useState } from 'react';

import { LanguageProvider, useMessage, type MessageKey } from '@/app/locale';

import {
  Button,
  Card,
  Checkbox,
  Dropdown,
  Input,
  InputNumber,
  Link,
  Radio,
  Ruby,
  Select,
  SplitDropdown,
  Switch,
  Tabs,
  Tag,
} from '..';
import type { DropdownItem, DropdownStyle } from '..';

import './demo.css';

const sizes = ['small', 'middle', 'large'] as const;
const styles: DropdownStyle[] = ['classic', 'shortcut', 'described', 'selectable', 'searchable'];
/** Menu items. A shortcut is a key name, so it is not translated. */
type ItemSource = Omit<DropdownItem, 'label' | 'group' | 'description'> & {
  labelKey: MessageKey;
  groupKey?: MessageKey;
  descriptionKey?: MessageKey;
};

const itemSources: readonly ItemSource[] = [
  {
    key: 'edit',
    labelKey: 'controlsDemo.item.edit',
    groupKey: 'controlsDemo.group.record',
    descriptionKey: 'controlsDemo.item.editHint',
    shortcut: 'Enter',
  },
  {
    key: 'copy',
    labelKey: 'controlsDemo.item.copy',
    groupKey: 'controlsDemo.group.record',
    descriptionKey: 'controlsDemo.item.copyHint',
    shortcut: 'C',
  },
  {
    key: 'locked',
    labelKey: 'controlsDemo.item.move',
    disabled: true,
    groupKey: 'controlsDemo.group.record',
  },
  { key: 'history', labelKey: 'controlsDemo.item.history', groupKey: 'controlsDemo.group.history' },
  { key: 'delete', labelKey: 'controlsDemo.item.delete', danger: true },
];

/** The menu items in the current language. */
function useItems(): DropdownItem[] {
  const m = useMessage();
  return itemSources.map(({ labelKey, groupKey, descriptionKey, ...item }) => ({
    ...item,
    label: m(labelKey),
    ...(groupKey ? { group: m(groupKey) } : {}),
    ...(descriptionKey ? { description: m(descriptionKey) } : {}),
  }));
}

function ControlsDemo() {
  const [action, setAction] = useState('');
  const [submits, setSubmits] = useState(0);
  const m = useMessage();
  const items = useItems();

  return (
    <div className="controls-demo">
      <section className="controls-demo-row">
        {styles.map((style) => (
          <Dropdown
            key={style}
            label={m(`controlsDemo.dropdown.${style}`)}
            style={style}
            items={items}
            selectedKey="copy"
            onSelect={setAction}
          />
        ))}
        <Checkbox data-testid="checkbox">{m('controlsDemo.select')}</Checkbox>
        <output data-testid="action">{action}</output>
      </section>
      <section className="controls-demo-row controls-demo-isolated">
        <SplitDropdown
          label={m('controlsDemo.export.label')}
          menuLabel={m('controlsDemo.export.menu')}
          items={items}
          onAction={() => setAction('export')}
          onSelect={setAction}
        />
      </section>
      {sizes.map((size) => (
        <section className="controls-demo-row" key={size} data-testid={`row-${size}`}>
          <Button size={size} data-testid={`button-${size}`}>
            {m('controlsDemo.save')}
          </Button>
          <Input aria-label={m('controlsDemo.name')} size={size} data-testid={`input-${size}`} />
          <Select
            aria-label={m('controlsDemo.status.label')}
            size={size}
            options={[
              { value: 'open', label: m('controlsDemo.status.open') },
              { value: 'closed', label: m('controlsDemo.status.closed') },
            ]}
            defaultValue="open"
          />
          <InputNumber
            aria-label={m('controlsDemo.quantity')}
            size={size}
            data-testid={`number-${size}`}
          />
          <Link href="#example" size={size} data-testid={`link-${size}`}>
            {m('controlsDemo.seeCard')}
          </Link>
        </section>
      ))}
      <section className="controls-demo-row">
        <Radio.Group
          aria-label={m('controlsDemo.view.label')}
          defaultValue="first"
          data-testid="radio-buttons"
        >
          <Radio.Button value="first" data-testid="radio">
            {m('controlsDemo.view.first')}
          </Radio.Button>
          <Radio.Button value="second">{m('controlsDemo.view.second')}</Radio.Button>
        </Radio.Group>
        <Switch aria-label={m('controlsDemo.enabled')} data-testid="switch" />
        <Tabs
          options={[m('controlsDemo.tab.day'), m('controlsDemo.tab.month')]}
          data-testid="tabs"
        />
        <Tag data-testid="tag">{m('controlsDemo.tag')}</Tag>
        <Card id="example" data-testid="card">
          {m('controlsDemo.card')}
        </Card>
      </section>
      <section className="controls-demo-row">
        <Radio.Group
          aria-label={m('controlsDemo.frequency.label')}
          defaultValue="week"
          data-testid="radio-cards"
        >
          <Radio value="week">{m('controlsDemo.frequency.weekly')}</Radio>
          <Radio value="month">{m('controlsDemo.frequency.monthly')}</Radio>
        </Radio.Group>
        <Checkbox.Group<string>
          aria-label={m('controlsDemo.notifications.label')}
          defaultValue={['mail']}
          options={[
            { value: 'mail', label: m('controlsDemo.notifications.mail') },
            { value: 'sms', label: m('controlsDemo.notifications.sms') },
          ]}
        />
      </section>
      <section className="controls-demo-row">
        <form
          data-testid="text-form"
          onSubmit={(event) => {
            event.preventDefault();
            setSubmits((count) => count + 1);
          }}
        >
          <Input
            aria-label={m('controlsDemo.shortNote')}
            maxLength={10}
            showCount
            data-testid="limited"
          />
          <span data-testid="submit-count">{submits}</span>
        </form>
      </section>
      <section className="controls-demo-row" translate="no">
        {/* ui-text-gate: allow sahip=CW-P24 neden=East Asian script sample must stay in Japanese */}
        <span lang="ja">日本語。</span>
        <span lang="zh-Hant">
          {/* ui-text-gate: allow sahip=CW-P24 neden=East Asian script sample must stay in Traditional Chinese */}
          <em>強調</em>
        </span>
        <span lang="ko">
          {/* ui-text-gate: allow sahip=CW-P24 neden=East Asian script sample must stay in Korean */}
          <em>강조</em>
        </span>
        <Ruby lang="ja" className="vertical-rl" reading="にほん">
          {/* ui-text-gate: allow sahip=CW-P24 neden=East Asian ruby sample must stay in Japanese */}
          日本
        </Ruby>
      </section>
    </div>
  );
}

/** The demo page text is Turkish. The catalogue text of the controls also appears in Turkish. */
export default function ControlsDemoPage() {
  return (
    <LanguageProvider initialLanguage="tr">
      <ControlsDemo />
    </LanguageProvider>
  );
}
