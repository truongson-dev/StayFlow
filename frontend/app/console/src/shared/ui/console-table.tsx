import { useId, type ComponentProps } from 'react';
import { DataTable as SharedDataTable } from '@di/ui';
import {
  DataView as SharedDataView,
  DataWorkspace as SharedDataWorkspace,
  type DataViewProps,
  type WorkspaceView,
} from '@di/ui/data-workspace.web';
import styles from './console-table.module.css';

/** The shared fit table's own side padding of a cell; the console's wider right padding comes on top of it. */
const SHARED_FIT_PADDING_PX = 8;

/** Console column spacing; the shared table keeps rendering, scrolling and interaction behavior. */
export function ConsoleDataTable<Row>(props: ComponentProps<typeof SharedDataTable<Row>>) {
  const id = useId();
  const cellPadding = (column: (typeof props.columns)[number]) => (column.help ? 50 : 24);
  const rules = props.columns.flatMap((column, index) => {
    if (column.align !== 'right') return [];
    const cell = `[data-console-table="${id}"] [role="table"] > [role="row"]`;
    return [
      `${cell} > [role="columnheader"]:nth-child(${index + 1}) { padding-right: 24px; }`,
      `${cell} > [role="cell"]:nth-child(${index + 1}) { padding-right: ${cellPadding(column)}px; }`,
    ];
  });
  if (!rules.length) return <SharedDataTable {...props} />;
  // The wider padding must widen the column floor too, or a long figure is cut off at its left edge.
  const columns = props.columns.map((column) =>
    column.align === 'right' && column.minWidth !== undefined
      ? { ...column, minWidth: column.minWidth + cellPadding(column) - SHARED_FIT_PADDING_PX }
      : column,
  );
  return (
    <div className={styles.table} data-console-table={id}>
      <style>{rules.join('\n')}</style>
      <SharedDataTable {...props} columns={columns} />
    </div>
  );
}

export function ConsoleDataView<Row>(props: DataViewProps<Row>) {
  return props.kind === 'list' ? (
    <ConsoleDataTable fit appearance="soft" {...props.table} />
  ) : (
    <SharedDataView {...props} />
  );
}

export function ConsoleDataWorkspace<Row, Value extends string>(
  props: ComponentProps<typeof SharedDataWorkspace<Row, Value>>,
) {
  const views: WorkspaceView<Row, Value>[] = props.views.map((view) =>
    view.kind === 'list' && !('render' in view)
      ? { ...view, render: () => <ConsoleDataTable fit appearance="soft" {...view.table} /> }
      : view,
  );
  return <SharedDataWorkspace {...props} views={views} />;
}
