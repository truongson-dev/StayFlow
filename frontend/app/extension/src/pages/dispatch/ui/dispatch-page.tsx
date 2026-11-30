import { formatStayTime, translateUi, useUiLanguage, useNavigationState, type NavigationReporter } from '@/shared/lib';
import { useState, type ReactNode } from 'react';
import { taskCollectionQueryOptions } from '@repo/entities/task';
import { defaultTaskFilters, dispatchTaskFilters, isDefaultTaskView, type TaskFilters } from '../model/filter-tasks';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ActiveFilters, Button, InteractionRow, SearchFilterBar, Plus, Text, XStack, YStack } from '@di/ui';
import { accommodationQueryOptions, accommodationTimeZone } from '@repo/entities/property';
import { zonedDate } from '@repo/shared/lib';
import { canEditInternalTask, type EditInternalTaskDependencies } from '@repo/features/edit-internal-task';
import { canDeleteInternalTask, deleteInternalTaskMutationOptions } from '@repo/features/delete-internal-task';
import type { Task } from '@repo/entities/task';
import type { MyAccess } from '@repo/entities/access';
import { CardActionsMenu } from '@di/ui/card-actions-menu.web';
import { ContentDialog, ContentDialogActions } from '@di/ui/option-dialog.web';
import { useTaskSearch } from '../model/use-task-search';
import { DispatchQuietState } from './dispatch-quiet-state';
import { TaskFilterDialog, statusSummary } from './task-filter-dialog';
import { EditTaskDialog } from './edit-task-dialog';
import { TaskEditHistoryDialog } from './task-edit-history-dialog';
import { TaskSummary } from '@/widgets/task-summary';
import { PageNavigation, QueryFeedback, OperationError } from '@/widgets/operation-feedback';
import { useTaskMetadata } from '../model/use-task-metadata';

export interface DispatchViewState extends TaskFilters {
  page: number;
  taskSearch: string;
}

export function DispatchPage({
  dependencies: d,
  access,
  onNavigationState,
  view,
  onViewChange,
  canReadRoom,
  canReadStaff,
  onTask,
  onCreate,
  relatedWork,
}: {
  dependencies: EditInternalTaskDependencies;
  access: MyAccess;
  onNavigationState?: NavigationReporter;
  view: DispatchViewState;
  onViewChange: (view: DispatchViewState) => void;
  canReadRoom: boolean;
  canReadStaff: boolean;
  onTask: (id: string) => void;
  onCreate?: () => void;
  relatedWork?: (onCountChange: (count: number | null) => void) => ReactNode;
}) {
  useUiLanguage();
  const [relatedCount, setRelatedCount] = useState<number | null>(null);
  const canManageInternalTasks = !access.roleCodes.includes('receptionist');
  const [editing, setEditing] = useState<Task | null>(null);
  const [historyId, setHistoryId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Task | null>(null);
  const [editPending, setEditPending] = useState(false);
  const remove = useMutation(deleteInternalTaskMutationOptions(d));
  useNavigationState(Boolean(editing), editPending || remove.isPending, onNavigationState);
  const { page } = view;
  const [taskFilterOpen, setTaskFilterOpen] = useState(false);
  const setPage = (page: number) => onViewChange({ ...view, page });
  // The hotel clock: the shell reads the accommodation when the role may; this only observes that cached read.
  const timeZone = accommodationTimeZone(
    useQuery({ ...accommodationQueryOptions(d.client, d.sessionScope, d.accommodationId), enabled: false }).data,
  );
  const taskSearch = useTaskSearch(view.taskSearch);
  const taskSearchPending = taskSearch !== view.taskSearch.trim();
  const taskResults = useQuery({
    ...taskCollectionQueryOptions(d, dispatchTaskFilters(view, taskSearch)),
    refetchInterval: 30_000,
  });
  const activeTaskFilters =
    Number(view.filter !== defaultTaskFilters.filter) +
    Number(view.status !== 'all') +
    Number(Boolean(view.taskFrom || view.taskUntil));
  const filtered = taskResults.data ?? [];
  const pageCount = Math.max(1, Math.ceil(filtered.length / 20));
  const currentPage = Math.min(page, pageCount - 1);
  const items = filtered.slice(currentPage * 20, (currentPage + 1) * 20);
  const metadata = useTaskMetadata(d, items, canReadRoom, canReadStaff);
  const listEmpty = taskResults.isSuccess && !taskSearchPending && !items.length;
  // R6-web-19: nothing open on the opening view is good news, said as such with today's numbers.
  const quiet = listEmpty && (!relatedWork || relatedCount === 0) && isDefaultTaskView(view, view.taskSearch);
  return (
    <YStack gap={0} flexGrow={1} flexShrink={0}>
      <XStack justifyContent="space-between" alignItems="center" gap={8}>
        <Text variant="subtitle" fontWeight="600">
          {translateUi('Yêu cầu & công việc')}
        </Text>
        {onCreate && (
          <Button
            icon={<Plus size={16} color="$primaryForeground" />}
            aria-label={translateUi('Tạo')}
            onPress={onCreate}
          >
            {translateUi('Tạo')}
          </Button>
        )}
      </XStack>
      <YStack marginTop={12} gap={8}>
        <SearchFilterBar
          value={view.taskSearch}
          onChange={(taskSearch) => onViewChange({ ...view, taskSearch, page: 0 })}
          searchLabel={translateUi('Tìm yêu cầu, công việc')}
          clearLabel={translateUi('Xóa tìm kiếm công việc')}
          filterActionLabel={translateUi('Lọc yêu cầu, công việc')}
          filterCount={activeTaskFilters}
          filterOpen={taskFilterOpen}
          onFilter={() => setTaskFilterOpen(true)}
        />
        <ActiveFilters
          label={translateUi('Bộ lọc đang áp dụng')}
          resetLabel={translateUi('Đặt lại')}
          onReset={() => onViewChange({ ...view, ...defaultTaskFilters, page: 0 })}
          items={[
            ...(view.filter !== 'all'
              ? [
                  {
                    key: 'source',
                    label: translateUi(view.filter === 'guest' ? 'Khách' : 'Nội bộ'),
                    removeLabel: translateUi('Bỏ lọc nguồn yêu cầu'),
                    onRemove: () => onViewChange({ ...view, filter: 'all', page: 0 }),
                  },
                ]
              : []),
            ...(view.status !== 'all'
              ? [
                  {
                    key: 'status',
                    label: statusSummary(view.status),
                    removeLabel: translateUi('Bỏ lọc trạng thái công việc'),
                    onRemove: () => onViewChange({ ...view, status: 'all', page: 0 }),
                  },
                ]
              : []),
            ...(view.taskFrom || view.taskUntil
              ? [
                  {
                    key: 'date',
                    label: `${view.taskFrom} – ${view.taskUntil}`,
                    removeLabel: translateUi('Bỏ lọc ngày tạo'),
                    onRemove: () => onViewChange({ ...view, taskFrom: '', taskUntil: '', page: 0 }),
                  },
                ]
              : []),
          ]}
        />
        {taskResults.isSuccess && !taskSearchPending && !quiet && (
          <Text fontSize={12} color="$operationsTextMutedThemed" role="status">
            {translateUi('{0} kết quả', filtered.length)}
          </Text>
        )}
      </YStack>
      {taskFilterOpen && (
        <TaskFilterDialog
          value={view}
          onClose={() => setTaskFilterOpen(false)}
          onApply={(filters) => {
            onViewChange({ ...view, ...filters, page: 0 });
            setTaskFilterOpen(false);
          }}
        />
      )}
      <YStack marginTop={12} minWidth={0} gap={12} flexGrow={1} flexShrink={0}>
        {relatedWork?.(setRelatedCount)}
        <QueryFeedback
          pending={taskResults.isPending || taskSearchPending}
          error={taskResults.error}
          empty={listEmpty && !quiet && (!relatedWork || relatedCount === 0)}
          loaded={!!taskResults.data}
          onRetry={() => {
            void taskResults.refetch();
          }}
        />
        {quiet && (
          <DispatchQuietState
            dependencies={d}
            today={zonedDate(new Date().toISOString(), timeZone)}
            onShowToday={(filters) => onViewChange({ ...view, ...filters, page: 0 })}
          />
        )}
        <QueryFeedback
          pending={metadata.pending}
          error={metadata.error}
          loaded={metadata.loaded}
          onRetry={metadata.retry}
        />
        {items.map((task) => (
          <TaskSummary
            key={task.id}
            task={task}
            timeZone={timeZone}
            roomCode={task.roomId ? metadata.roomCodes.get(task.roomId) : undefined}
            ownerName={task.ownerStaffId ? metadata.ownerNames[task.ownerStaffId] : undefined}
            onOpen={() => onTask(task.id)}
            actions={
              (canManageInternalTasks && canEditInternalTask(task, access)) || task.lastEditedAt ? (
                <CardActionsMenu
                  label={translateUi('Thao tác yêu cầu: {0}', task.content)}
                  options={[
                    ...(canManageInternalTasks && canEditInternalTask(task, access)
                      ? [{ label: translateUi('Sửa yêu cầu'), onSelect: () => setEditing(task) }]
                      : []),
                    { label: translateUi('Lịch sử chỉnh sửa'), onSelect: () => setHistoryId(task.id) },
                    ...(canManageInternalTasks && canDeleteInternalTask(task, access)
                      ? [
                          {
                            label: translateUi('Xóa yêu cầu'),
                            destructive: true,
                            onSelect: () => {
                              remove.reset();
                              setDeleting(task);
                            },
                          },
                        ]
                      : []),
                  ]}
                />
              ) : undefined
            }
            history={
              task.lastEditedAt ? (
                <InteractionRow justifyContent="flex-start" onPress={() => setHistoryId(task.id)}>
                  <Text fontSize={11} lineHeight={16} muted textAlign="left">
                    {translateUi('Đã chỉnh sửa')} ·{' '}
                    {task.lastEditedByStaffId
                      ? (metadata.ownerNames[task.lastEditedByStaffId] ?? translateUi('Lễ tân'))
                      : translateUi('Lễ tân')}{' '}
                    · {formatStayTime(task.lastEditedAt, timeZone)}
                  </Text>
                </InteractionRow>
              ) : undefined
            }
          />
        ))}
      </YStack>
      {editing && (
        <EditTaskDialog
          task={editing}
          dependencies={d}
          onPendingChange={setEditPending}
          onClose={() => setEditing(null)}
        />
      )}
      {historyId && (
        <TaskEditHistoryDialog
          id={historyId}
          dependencies={d}
          timeZone={timeZone}
          canReadStaff={canReadStaff}
          onClose={() => setHistoryId(null)}
        />
      )}
      {deleting && (
        <ContentDialog
          title={translateUi('Xóa yêu cầu nội bộ?')}
          closeLabel={translateUi('Đóng')}
          onClose={() => {
            if (!remove.isPending) setDeleting(null);
          }}
        >
          <Text fontSize={13}>{deleting.content}</Text>
          <Text muted>{translateUi('Yêu cầu và các tệp đính kèm sẽ bị xóa vĩnh viễn.')}</Text>
          <OperationError error={remove.error} />
          <ContentDialogActions>
            <Button
              intent="danger"
              disabled={remove.isPending}
              onPress={() => remove.mutate(deleting.id, { onSuccess: () => setDeleting(null) })}
            >
              {translateUi('Xóa yêu cầu')}
            </Button>
          </ContentDialogActions>
        </ContentDialog>
      )}
      {pageCount > 1 && (
        <YStack marginTop={12}>
          <PageNavigation
            soft
            page={currentPage}
            totalPages={pageCount}
            hasNext={currentPage < pageCount - 1}
            busy={taskResults.isFetching || taskSearchPending}
            onPage={setPage}
          />
        </YStack>
      )}
    </YStack>
  );
}
