import { useId, type ComponentProps, type ReactNode, type Ref } from 'react';
import { CalendarClock, Columns3, LayoutGrid, ListChecks, Search } from '../icons';
import { Input } from './input';
import { DataTable } from './desktop-patterns';
import { TapeChart, type TapeChartProps } from './tape-chart';
import { KanbanBoard } from './kanban-board.web';
import { ViewSwitcher } from './view-switcher.web';
import { ResourceGrid, type ResourceGridProps } from './resource-grid.web';
import { ControlDensityProvider, useControlGeometry } from './control-density';
import styles from './data-workspace.module.css';
import { SearchFilters } from './search-filters.web';
import { useUiText } from '../i18n/use-ui-text';

export { ViewSwitcher } from './view-switcher.web';

/** Existing renderers retain their scrolling, accessibility and interaction contracts. */
export type DataViewProps<Row> =
  | { kind: 'list'; table: ComponentProps<typeof DataTable<Row>> }
  | { kind: 'kanban'; board: ComponentProps<typeof KanbanBoard> }
  | { kind: 'grid'; grid: ResourceGridProps }
  | { kind: 'gantt'; timeline: TapeChartProps };

export function DataView<Row>(props: DataViewProps<Row>) {
  switch (props.kind) {
    case 'list':
      return <DataTable fit appearance="soft" {...props.table} />;
    case 'kanban':
      return <KanbanBoard {...props.board} />;
    case 'grid':
      return <ResourceGrid {...props.grid} />;
    case 'gantt':
      return <TapeChart compact viewportHeight="remaining" {...props.timeline} />;
  }
}

type Kind = DataViewProps<unknown>['kind'];
const icons = { list: ListChecks, kanban: Columns3, gantt: CalendarClock, grid: LayoutGrid };

export type WorkspaceView<Row, Value extends string = string> = {
  value: Value;
  label: string;
  toolbar?: ReactNode;
  feedback?: ReactNode;
  footer?: ReactNode;
  /** Opt in to retaining local filters/scroll. Adapters must suspend queries and dragging when inactive. */
  keepMounted?: boolean;
} & (
  | DataViewProps<Row>
  | {
      kind: Kind;
      /** For independently queried/paginated views. The adapter still uses DataView for presentation. */
      render: (active: boolean) => ReactNode;
    }
);

export interface WorkspaceSearch {
  label: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  maxLength?: number;
  /** A caller can expose the same search in its mobile filter dialog. */
  hideOnMobile?: boolean;
}

export function DataWorkspaceSearch({ label, placeholder, value, onChange, maxLength }: WorkspaceSearch) {
  const { height } = useControlGeometry();
  return (
    <label className={styles.search} style={height ? { height } : undefined}>
      <Search size={18} color="$muted" />
      <Input
        appearance="embedded"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChangeText={onChange}
        maxLength={maxLength}
      />
    </label>
  );
}

/** Shared web workspace; no fetching, domain statuses, permissions or persisted preferences live here. */
export function DataWorkspace<Row, Value extends string>({
  label,
  value,
  onValueChange,
  views,
  search,
  actions,
  filters,
  filterCount = 0,
  activeFilters,
  disabled = false,
  children,
  ref,
}: {
  label: string;
  value: Value;
  onValueChange: (value: Value) => void;
  views: readonly WorkspaceView<Row, Value>[];
  search?: WorkspaceSearch;
  actions?: ReactNode;
  filters?: ReactNode;
  filterCount?: number;
  activeFilters?: ReactNode;
  disabled?: boolean;
  /** Dialogs and notices remain outside the hidden panels. */
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
}) {
  const id = useId();
  const t = useUiText();
  // Removing a capability must never leave a blank workspace or expose an unavailable view.
  const selected = views.find((view) => view.value === value) ?? views[0];
  return (
    <div ref={ref} className={styles.workspace} data-workspace-view={selected?.kind}>
      <ControlDensityProvider density="compact">
        <div className={styles.toolbar} data-workspace-toolbar="true">
          {selected && views.length > 1 && (
            <ViewSwitcher
              label={label}
              value={selected.value}
              disabled={disabled}
              options={views.map((view) => ({ value: view.value, label: view.label, icon: icons[view.kind] }))}
              onValueChange={onValueChange}
            />
          )}
          {search && (
            <div className={styles.query} data-mobile-hidden={search.hideOnMobile || undefined}>
              <DataWorkspaceSearch {...search} />
              {filters && (
                <SearchFilters label={t('Lọc')} closeLabel={t('Đóng')} count={filterCount}>
                  {filters}
                </SearchFilters>
              )}
            </div>
          )}
          {actions && <div className={styles.actions}>{actions}</div>}
        </div>
      </ControlDensityProvider>
      {!search && filters && (
        <ControlDensityProvider density="compact">
          <div className={styles.filters} data-workspace-toolbar="true">
            {filters}
          </div>
        </ControlDensityProvider>
      )}
      {activeFilters && (
        <ControlDensityProvider density="compact">
          <div className={styles.filters} data-workspace-active-filters="true">
            {activeFilters}
          </div>
        </ControlDensityProvider>
      )}
      {views.map((view) => {
        const active = view === selected;
        if (!active && !view.keepMounted) return null;
        return (
          <section
            key={view.value}
            id={`${id}-${view.value}`}
            className={styles.panel}
            hidden={!active}
            aria-label={view.label}
            data-workspace-panel={view.kind}
          >
            {view.toolbar && (
              <ControlDensityProvider density="compact">
                <div className={styles.filters} data-workspace-toolbar="true">
                  {view.toolbar}
                </div>
              </ControlDensityProvider>
            )}
            {view.feedback}
            {'render' in view ? (
              view.render(active)
            ) : (
              <DataView {...(view.kind === 'kanban' ? { ...view, board: { ...view.board, active } } : view)} />
            )}
            {view.footer && <div className={styles.footer}>{view.footer}</div>}
          </section>
        );
      })}
      {children}
    </div>
  );
}
