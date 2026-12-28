import { Table as TableIcon } from '@phosphor-icons/react';
import { Table } from 'antd';
import { useMessage } from '@/app/locale';

import type { TableBlock, TableCell } from '../types';
import { ServerText } from './ServerText';

export function TableView({ block }: { block: TableBlock }) {
  const m = useMessage();
  // The row key column is always an ID. The others are descriptions and wrap.
  const columns = block.columns.map((column) => {
    const kind = column.key === block.rowKey ? 'id' : (column.kind ?? 'text');
    return {
      key: column.key,
      dataIndex: column.key,
      title: <ServerText>{column.title}</ServerText>,
      className: kind === 'id' ? 'genui-cell-id' : 'genui-cell-text',
      // A table cell ignores max-width. The limit sits on the inner box.
      render: (value: TableCell) => {
        // Numbers and the row key have no language.
        const plain = typeof value !== 'string' || column.key === block.rowKey;
        const text = plain ? value : <ServerText>{value}</ServerText>;
        return kind === 'text' ? <span className="genui-wrap">{text}</span> : text;
      },
    };
  });
  return (
    <section data-genui="table" className="genui-card">
      <header className="genui-card-h">
        <TableIcon aria-hidden />
        <strong>
          <ServerText>{block.title}</ServerText>
        </strong>
        <span className="genui-muted">
          {m('genui.table.rowCount', { count: block.rows.length })}
        </span>
      </header>
      {/* The table scrolls horizontally in its own container. The page does not overflow. */}
      <div className="genui-table-scroll">
        <Table<Record<string, TableCell>>
          pagination={false}
          rowKey={(row) => String(row[block.rowKey])}
          columns={columns}
          dataSource={block.rows}
          scroll={{ x: 'max-content' }}
        />
      </div>
    </section>
  );
}
