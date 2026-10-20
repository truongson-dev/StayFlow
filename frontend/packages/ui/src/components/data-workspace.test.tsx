import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { UIProvider } from '../provider';
import { DataWorkspace, type WorkspaceView } from './data-workspace.web';

type Row = { id: string; name: string };
type Mode = 'list' | 'kanban' | 'gantt' | 'grid';
const noop = () => undefined;
const views: WorkspaceView<Row, Mode>[] = [
  {
    value: 'list',
    kind: 'list',
    label: 'Records',
    table: {
      label: 'Record table',
      rows: [{ id: 'one', name: 'First record' }],
      rowKey: (row) => row.id,
      columns: [{ key: 'name', title: 'Name', render: (row) => row.name }],
    },
  },
  {
    value: 'kanban',
    kind: 'kanban',
    label: 'Board',
    board: {
      label: 'Record board',
      emptyLabel: 'No records',
      onToggle: noop,
      onDrop: noop,
      dropLabel: () => null,
      columns: [
        {
          id: 'open',
          label: 'Open records',
          tone: 'primary',
          items: [],
          collapsed: false,
          toggleLabel: 'Collapse open',
        },
      ],
    },
  },
  {
    value: 'grid',
    kind: 'grid',
    label: 'Resources',
    grid: {
      label: 'Resource rack',
      narrowDensity: 'compact',
      items: [{ id: 'room', title: '101', label: 'Room 101' }],
    },
  },
  {
    value: 'gantt',
    kind: 'gantt',
    label: 'Timeline',
    timeline: {
      label: 'Record timeline',
      from: '2026-10-21',
      today: '2026-10-21',
      days: 7,
      rooms: [],
      toneLabels: { tentative: 'Held', upcoming: 'Booked', active: 'Active', finished: 'Done', blocked: 'Blocked' },
    },
  },
];
const render = (value: Mode, available = views) =>
  renderToStaticMarkup(
    createElement(
      UIProvider,
      null,
      createElement(DataWorkspace<Row, Mode>, {
        label: 'Views',
        value,
        onValueChange: noop,
        views: available,
      }),
    ),
  );

describe('shared data workspace contract', () => {
  it('renders each built-in view from data/configuration without a domain adapter', () => {
    const list = render('list');
    expect(list).toContain('First record');
    expect(list).not.toContain('Record board');
    expect(render('kanban')).toContain('Open records');
    expect(render('gantt')).toContain('Record timeline');
    const grid = render('grid');
    expect(grid).toContain('aria-label="Resource rack"');
    expect(grid).toContain('data-density="comfortable"');
    expect(grid).toContain('data-card-size="normal"');
    expect(grid).toContain('data-narrow-density="compact"');
    expect(grid).toContain('<article');
    expect(grid).not.toContain('Record timeline');
  });

  it('falls back to an available view when permissions remove the selected capability', () => {
    const markup = render('kanban', [views[0]!]);
    expect(markup).toContain('First record');
    expect(markup).not.toContain('aria-label="Board"');
    expect(markup).not.toContain('aria-label="Views"');
    expect(render('list', [])).not.toContain('data-workspace-panel');
  });

  it('suspends retained adapters and leaves other inactive adapters unmounted', () => {
    const active: boolean[] = [];
    let mounts = 0;
    const retained: WorkspaceView<Row, Mode>[] = [
      views[0]!,
      {
        value: 'kanban',
        kind: 'kanban',
        label: 'Retained board',
        keepMounted: true,
        render: (enabled) => {
          active.push(enabled);
          return 'Retained filters';
        },
      },
      {
        value: 'gantt',
        kind: 'gantt',
        label: 'Lazy timeline',
        render: () => {
          mounts++;
          return 'Timeline content';
        },
      },
    ];
    const markup = render('list', retained);
    expect(active).toEqual([false]);
    expect(mounts).toBe(0);
    expect(markup).toMatch(/hidden=""[^>]+aria-label="Retained board"/);
    render('kanban', retained);
    expect(active).toEqual([false, true]);
  });

  it('shows the active filter count and summary supplied by the domain adapter', () => {
    const markup = renderToStaticMarkup(
      createElement(
        UIProvider,
        null,
        createElement(DataWorkspace<Row, Mode>, {
          label: 'Views',
          value: 'list',
          onValueChange: noop,
          views: [views[0]!],
          search: { label: 'Search records', value: '', onChange: noop },
          filters: createElement('span', null, 'Filter fields'),
          filterCount: 3,
          activeFilters: createElement('span', null, 'Three active filters'),
        }),
      ),
    );
    expect(markup).toContain('aria-description="3"');
    expect(markup).toContain('>3</span>');
    expect(markup).toContain('data-workspace-active-filters="true"');
    expect(markup).toContain('Three active filters');
  });
});
