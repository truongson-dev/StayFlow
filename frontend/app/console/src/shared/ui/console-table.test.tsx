import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
const shared = vi.hoisted(() => ({ columns: [] as { key: string; minWidth?: number }[] }));
vi.mock('@di/ui', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  DataTable: (props: { columns: { key: string; minWidth?: number }[] }) => {
    shared.columns = props.columns;
    return null;
  },
}));
import { ConsoleDataTable } from './console-table';

it('widens a right-aligned column floor by the console padding so a long figure is not cut off', () => {
  renderToStaticMarkup(
    <ConsoleDataTable
      fit
      label="Doanh thu"
      rows={[{ id: '1' }]}
      rowKey={(row) => row.id}
      columns={[
        { key: 'day', title: 'Ngày', minWidth: 100, render: () => null },
        { key: 'room', title: 'Tiền phòng', minWidth: 108, align: 'right', render: () => null },
        {
          key: 'service',
          title: 'Dịch vụ',
          minWidth: 108,
          align: 'right',
          help: { meaning: 'Tiền dịch vụ' },
          render: () => null,
        },
        { key: 'count', title: 'Khách', align: 'right', render: () => null },
      ]}
    />,
  );

  expect(shared.columns.map((column) => [column.key, column.minWidth])).toEqual([
    ['day', 100],
    ['room', 124],
    ['service', 150],
    ['count', undefined],
  ]);
});
