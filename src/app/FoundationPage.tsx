import { Button, Card, Flex, Input, Select, Space, Table, Typography } from 'antd';

import { ActionDialog } from '@/components/dialog';
import { useState } from 'react';

import { FOCUS_DIM_SOURCE_CLASS, useFocusDim } from '@/engines/focus-dim';
import { HitSuffix } from '@/engines/hit-area';

import { LanguageProvider, useMessage, type MessageKey } from './locale';
import { ThemeModeSwitch } from './ThemeModeSwitch';

const sizeOptions: { value: string; labelKey: MessageKey }[] = [
  { value: 'sm', labelKey: 'foundationDemo.size.small' },
  { value: 'md', labelKey: 'foundationDemo.size.medium' },
  { value: 'lg', labelKey: 'foundationDemo.size.large' },
];

/** Wide table example: columns are not squeezed; the table scrolls inside its own container. */
const tableColumns: { titleKey: MessageKey; dataIndex: string; minWidth: string }[] = [
  {
    titleKey: 'foundationDemo.table.name',
    dataIndex: 'name',
    minWidth: 'var(--table-col-min-title)',
  },
  {
    titleKey: 'foundationDemo.table.docType',
    dataIndex: 'docType',
    minWidth: 'var(--table-col-min-text)',
  },
  {
    titleKey: 'foundationDemo.table.date',
    dataIndex: 'date',
    minWidth: 'var(--table-col-min-date)',
  },
  {
    titleKey: 'foundationDemo.table.amount',
    dataIndex: 'amount',
    minWidth: 'var(--table-col-min-number)',
  },
  {
    titleKey: 'foundationDemo.table.status',
    dataIndex: 'status',
    minWidth: 'var(--table-col-min-text)',
  },
];

/** Sample rows. The amount has no words, so it stays in the code. */
const tableRows = [
  { key: '1', row: 'first', amount: '1.250,00' },
  { key: '2', row: 'second', amount: '980,50' },
] as const;

/** The wide table's columns and rows in the current language. */
function WideTable() {
  const m = useMessage();
  const columns = tableColumns.map(({ titleKey, dataIndex, minWidth }) => ({
    title: m(titleKey),
    dataIndex,
    key: dataIndex,
    onHeaderCell: () => ({ style: { minWidth } }),
    onCell: () => ({ style: { minWidth } }),
  }));
  const rows = tableRows.map(({ key, row, amount }) => ({
    key,
    name: m(`foundationDemo.row.${row}.name`),
    docType: m(`foundationDemo.row.${row}.docType`),
    date: m(`foundationDemo.row.${row}.date`),
    amount,
    status: m(`foundationDemo.row.${row}.status`),
  }));
  return <Table columns={columns} dataSource={rows} pagination={false} size="middle" />;
}

/** Button for trying the focus scrim. The element that opened it stays above the scrim. */
function FocusDimDemo() {
  const [open, setOpen] = useState(false);
  const m = useMessage();
  useFocusDim(open, 'demo');
  return (
    <Button
      data-testid="dim-toggle"
      className={FOCUS_DIM_SOURCE_CLASS}
      aria-pressed={open}
      onClick={() => setOpen((v) => !v)}
    >
      {open ? m('foundationDemo.dim.close') : m('foundationDemo.dim.open')}
    </Button>
  );
}

/**
 * Primary button inside a card and a modal. In the dark theme the card renders on the panel surface (#1F1F23)
 * and the modal on the elevated surface (#2A2A30). The primary button background is a solid colour, so
 * contrast is the same on every surface; the browser test measures this.
 */
function SurfaceButtonsDemo() {
  const [open, setOpen] = useState(false);
  const m = useMessage();
  return (
    <section aria-labelledby="surfaces-title">
      <Typography.Title level={2} id="surfaces-title">
        {m('foundationDemo.surfaces.title')}
      </Typography.Title>
      <Card title={m('foundationDemo.surfaces.card')} data-testid="demo-card">
        <Flex gap="middle" wrap align="center">
          <Typography.Text>{m('foundationDemo.surfaces.cardText')}</Typography.Text>
          <Button type="primary" data-testid="btn-card-primary">
            {m('foundationDemo.surfaces.save')}
          </Button>
          <Button data-testid="modal-open" onClick={() => setOpen(true)}>
            {m('foundationDemo.surfaces.openModal')}
          </Button>
          <Button type="text" danger data-testid="btn-card-danger-text">
            {m('foundationDemo.surfaces.deleteCard')}
          </Button>
        </Flex>
      </Card>
      <ActionDialog
        title={m('foundationDemo.surfaces.modalTitle')}
        open={open}
        onConfirm={() => setOpen(false)}
        onCancel={() => setOpen(false)}
        confirmLabel={m('foundationDemo.surfaces.modalTitle')}
        cancelLabel={m('foundationDemo.surfaces.cancel')}
        confirmButtonProps={{ 'data-testid': 'btn-modal-primary' }}
        data-testid="demo-modal"
        // The contrast test checks the dialog after its button closes it, so it stays in the page.
        destroyOnHidden={false}
      >
        <Typography.Paragraph>{m('foundationDemo.surfaces.modalText')}</Typography.Paragraph>
        <Button type="text" danger data-testid="btn-modal-danger-text">
          {m('foundationDemo.surfaces.deleteForever')}
        </Button>
      </ActionDialog>
    </section>
  );
}

/**
 * Foundation preview and demo page. Opens at `/_demo/foundation` only in the e2e build.
 * Shows the design decisions and engines; the browser gates run on this page.
 */
export default function FoundationPage() {
  return (
    <LanguageProvider initialLanguage="tr">
      <Foundation />
    </LanguageProvider>
  );
}

function Foundation() {
  const m = useMessage();
  return (
    <main
      style={{
        padding: 'var(--space-lg) var(--space-md)',
        maxWidth: 'var(--content-max-width)',
        marginInline: 'auto',
      }}
    >
      {/* ui-text-gate: allow sahip=CW-P2 neden=This is a style sheet for the small button, not screen text */}
      <style>{`
        .foundation-small-button.hit::after {
          inset-block: calc((100% - var(--hit-target)) / 2);
        }
      `}</style>
      <Flex vertical gap="large">
        <Flex justify="space-between" align="center" wrap gap="small">
          <Typography.Title level={1} style={{ margin: 0 }} translate="no">
            {/* ui-text-gate: allow sahip=CW-P2 neden=The product name is the same in every language */}
            corecore
          </Typography.Title>
          <ThemeModeSwitch />
        </Flex>
        <Typography.Paragraph>{m('foundationDemo.intro')}</Typography.Paragraph>

        <section aria-labelledby="buttons-title">
          <Typography.Title level={2} id="buttons-title">
            {m('foundationDemo.buttons.title')}
          </Typography.Title>
          <Flex gap="middle" wrap align="center">
            <Button size="small" className="foundation-small-button" data-testid="btn-sm">
              {m('foundationDemo.size.small')}
            </Button>
            <Button type="primary" data-testid="btn-md">
              {m('foundationDemo.size.medium')}
            </Button>
            <Button size="large" data-testid="btn-lg">
              {m('foundationDemo.size.large')}
            </Button>
            <Button disabled data-testid="btn-disabled">
              {m('foundationDemo.buttons.disabled')}
            </Button>
            <Button type="primary" danger data-testid="btn-danger-primary">
              {m('foundationDemo.buttons.delete')}
            </Button>
            <Button danger data-testid="btn-danger-outlined">
              {m('foundationDemo.buttons.delete')}
            </Button>
            <Button type="text" danger data-testid="btn-danger-text">
              {m('foundationDemo.buttons.delete')}
            </Button>
            <Button type="link" danger data-testid="btn-danger-link">
              {m('foundationDemo.buttons.delete')}
            </Button>
            <FocusDimDemo />
          </Flex>
          <Space.Compact style={{ marginTop: 'var(--space-md)' }} data-testid="compact">
            <Button data-testid="compact-left">{m('foundationDemo.buttons.left')}</Button>
            <Button data-testid="compact-right">{m('foundationDemo.buttons.right')}</Button>
          </Space.Compact>
        </section>

        <section aria-labelledby="inputs-title">
          <Typography.Title level={2} id="inputs-title">
            {m('foundationDemo.inputs.title')}
          </Typography.Title>
          <Flex vertical gap="middle">
            <Input
              aria-label={m('foundationDemo.inputs.name')}
              placeholder={m('foundationDemo.inputs.name')}
              suffix={<HitSuffix />}
              data-testid="input-md"
            />
            <Select
              aria-label={m('foundationDemo.size.label')}
              placeholder={m('foundationDemo.size.placeholder')}
              options={sizeOptions.map((o) => ({ value: o.value, label: m(o.labelKey) }))}
              style={{ width: '100%' }}
              data-testid="select-md"
            />
            <Typography.Paragraph style={{ margin: 0 }}>
              {m('foundationDemo.inputs.helpBefore')}{' '}
              <a href="#yardim">{m('foundationDemo.inputs.helpLink')}</a>{' '}
              {m('foundationDemo.inputs.helpAfter')}
            </Typography.Paragraph>
          </Flex>
        </section>

        <SurfaceButtonsDemo />

        <section aria-labelledby="table-title" data-testid="wide-table">
          <Typography.Title level={2} id="table-title">
            {m('foundationDemo.table.title')}
          </Typography.Title>
          <div data-scroll-x tabIndex={0} role="region" aria-labelledby="table-title">
            <WideTable />
          </div>
        </section>
      </Flex>
    </main>
  );
}
