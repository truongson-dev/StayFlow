import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Button,
  DateRangePicker,
  LoadFailedState,
  RefreshCw,
  SearchFilterBar,
  StatusPill,
  Tabs,
  TaskStatusChip,
  Text,
  X,
  YStack,
} from '@di/ui';
import { DesktopOverlay, SelectField, surfaceStyles as surface } from '@di/ui/desktop.web';
import type { HttpClient } from '@repo/shared/api';
import {
  isTaskTerminal,
  taskActivitiesQueryOptions,
  taskAttachmentsQueryOptions,
  taskActivityLabel,
  taskCompletionNote,
  taskHandoverReason,
  taskPageQueryOptions,
  taskDetailQueryOptions,
  taskTitleLabel,
  taskStatusLabel,
  taskStatusTones,
  taskCategoryLabels,
  taskCategorySchema,
  type Task,
} from '@repo/entities/task';
import { downloadAttachment } from '@repo/features/download-attachment';
import { roomCollectionQueryOptions } from '@repo/entities/property';
import { staffCollectionQueryOptions } from '@repo/entities/staff';
import { addDays, zonedDayStart } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { requestError, formatDateTime } from '@/shared/lib';
import { saveConsoleFile } from '@/shared/platform';
import {
  concreteTaskStatuses,
  searchDraftAfterUrlChange,
  taskEmptyStateKey,
  taskIsOverdue,
  taskListSort,
  taskOverdueApplies,
  taskSource,
  taskStatusFilters,
  taskStatusOptions,
  taskStatusTab,
  type TaskListStatus,
} from '../model/task-list-view';
import styles from './hotel-tasks-page.module.css';

interface Props {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  timeZone: string;
  can: (code: string) => boolean;
  filters: TaskPageFilters;
  page: number;
  taskId?: string;
  onPage: (page: number) => void;
  onOpen: (id: string) => void;
  onClose: () => void;
  onFilters: (filters: TaskPageFilters) => void;
}

export interface TaskPageFilters {
  category?: Task['category'];
  status: TaskListStatus;
  search?: string;
  source?: 'guest' | 'internal' | 'system';
  ownerStaffId?: string;
  roomId?: string;
  createdFrom?: string;
  createdUntil?: string;
  overdue?: boolean;
}

function formatFileSize(bytes: number, locale: string) {
  if (bytes < 1024) return `${bytes} B`;
  const value = bytes < 1024 * 1024 ? bytes / 1024 : bytes / (1024 * 1024);
  const unit = bytes < 1024 * 1024 ? 'KB' : 'MB';
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value)} ${unit}`;
}

/** Task authorization and visibility remain entirely in Task's list/detail use cases. This view never mutates tasks. */
export function HotelTasksPage(props: Props) {
  const {
    client,
    sessionScope,
    accommodationId,
    timeZone,
    can,
    filters,
    page,
    taskId,
    onPage,
    onOpen,
    onClose,
    onFilters,
  } = props;
  const { category, status, search = '', source, ownerStaffId, roomId, createdFrom, createdUntil, overdue } = filters;
  const { t, message, intl } = useConsoleText();
  const allowed = can('task.task.read');
  const [searchDraft, setSearchDraft] = useState(search);
  const committedSearch = useRef<string | undefined>(undefined);
  useEffect(() => {
    setSearchDraft((draft) => searchDraftAfterUrlChange(draft, search, committedSearch.current));
    committedSearch.current = undefined;
  }, [search]);
  useEffect(() => {
    const next = searchDraft.trim();
    if (next === search) return;
    const timeout = setTimeout(() => {
      committedSearch.current = next;
      onFilters({ ...filters, search: next || undefined });
    }, 300);
    return () => clearTimeout(timeout);
  }, [filters, onFilters, search, searchDraft]);
  // A shared or old link may still carry overdue on a closed-only status; it can never match there.
  const overdueActive = Boolean(overdue) && taskOverdueApplies(status);
  const withStatus = (next: TaskListStatus): TaskPageFilters => ({
    ...filters,
    status: next,
    overdue: overdueActive && taskOverdueApplies(next) ? true : undefined,
  });
  const dateRange = createdFrom && createdUntil ? { start: createdFrom, end: createdUntil } : null;
  const list = useQuery({
    ...taskPageQueryOptions(client, sessionScope, accommodationId, {
      page,
      size: 20,
      ...taskStatusFilters(status),
      ...(category ? { category } : {}),
      ...(search ? { search } : {}),
      ...(source ? { source } : {}),
      ...(ownerStaffId ? { ownerStaffId } : {}),
      ...(roomId ? { roomId } : {}),
      ...(createdFrom ? { createdFrom: zonedDayStart(createdFrom, timeZone) } : {}),
      ...(createdUntil ? { createdUntil: zonedDayStart(addDays(createdUntil, 1), timeZone) } : {}),
      ...(overdueActive ? { overdue: true } : {}),
      sort: taskListSort(status),
    }),
    enabled: allowed,
    retry: false,
    refetchInterval: (query) => (query.state.status === 'error' ? false : 30000),
  });
  const rooms = useQuery({
    ...roomCollectionQueryOptions({ client, sessionScope, accommodationId }, { includeInactive: true }),
    enabled: allowed && can('property.room.read'),
  });
  const staff = useQuery({
    ...staffCollectionQueryOptions({ client, sessionScope, accommodationId }),
    enabled: allowed && can('staff.account.read'),
  });
  const roomLabel = (id: string | null) =>
    rooms.data?.find((room) => room.id === id)?.code ?? t('Không có thông tin phòng');
  const ownerLabel = (id: string | null) =>
    id ? (staff.data?.find((person) => person.id === id)?.name ?? t('Đã có người nhận')) : t('Chưa có người nhận');
  const staffLabel = (id: string) => staff.data?.find((person) => person.id === id)?.name ?? t('Nhân viên');
  const sourceLabel = (task: Task) => {
    const source = taskSource(task);
    return source === 'guest' ? t('Khách yêu cầu') : source === 'internal' ? t('Nội bộ') : t('Hệ thống');
  };
  const contextLabel = (task: Task) => task.guestName ?? sourceLabel(task);
  if (!allowed) return <Text role="status">{t('Bạn không có quyền xem công việc.')}</Text>;
  const title = t('Công việc');
  const exactStatus = concreteTaskStatuses.includes(status as Task['status']) ? status : '';
  const availableStatuses = taskStatusOptions(status);
  const hasActiveFilters = Boolean(
    category ||
    search ||
    source ||
    exactStatus ||
    ownerStaffId ||
    roomId ||
    createdFrom ||
    createdUntil ||
    overdueActive,
  );
  const emptyCopy = t(taskEmptyStateKey(status, hasActiveFilters, page));
  return (
    <YStack gap={16} minWidth={0}>
      <Tabs
        label={t('Phạm vi công việc')}
        value={taskStatusTab(status)}
        items={[
          { value: 'open', label: t('Đang mở') },
          { value: 'history', label: t('Đã kết thúc') },
          { value: 'all', label: t('Tất cả') },
        ]}
        onChange={(value) => onFilters(withStatus(value as 'open' | 'history' | 'all'))}
      />
      <div className={styles.searchRow}>
        <SearchFilterBar
          value={searchDraft}
          onChange={setSearchDraft}
          searchLabel={t('Tìm theo nội dung công việc')}
          clearLabel={t('Xóa tìm kiếm công việc')}
          appearance="quiet"
        />
        <Button intent="outline" disabled={list.isFetching} onPress={() => void list.refetch()}>
          <RefreshCw size={16} aria-hidden />
          {t('Làm mới')}
        </Button>
      </div>
      <div className={`${surface.toolbarRow} ${styles.filters}`} data-console-toolbar="true">
        <div className={`${surface.filter} ${styles.filter}`}>
          <Text muted fontSize={13}>
            {t('Loại công việc')}
          </Text>
          <SelectField
            appearance="popover"
            accessibilityLabel={t('Loại công việc')}
            value={category ?? ''}
            onValueChange={(value) => {
              const parsed = taskCategorySchema.safeParse(value);
              onFilters({ ...filters, category: parsed.success ? parsed.data : undefined });
            }}
            options={[
              { value: '', label: t('Mọi loại công việc') },
              ...taskCategorySchema.options.map((value) => ({ value, label: message(taskCategoryLabels[value]) })),
            ]}
          />
        </div>
        <div className={`${surface.filter} ${styles.filter}`}>
          <Text muted fontSize={13}>
            {t('Trạng thái cụ thể')}
          </Text>
          <SelectField
            appearance="popover"
            accessibilityLabel={t('Trạng thái cụ thể')}
            value={exactStatus}
            onValueChange={(value) =>
              onFilters(
                withStatus(
                  concreteTaskStatuses.includes(value as Task['status'])
                    ? (value as Task['status'])
                    : taskStatusTab(status),
                ),
              )
            }
            options={[
              { value: '', label: t('Mọi trạng thái trong mục này') },
              ...availableStatuses.map((value) => ({ value, label: message(taskStatusLabel({ status: value })) })),
            ]}
          />
        </div>
        <div className={`${surface.filter} ${styles.filter}`}>
          <Text muted fontSize={13}>
            {t('Nguồn công việc')}
          </Text>
          <SelectField
            appearance="popover"
            accessibilityLabel={t('Nguồn công việc')}
            value={source ?? ''}
            onValueChange={(value) => {
              onFilters({
                ...filters,
                source: value === 'guest' || value === 'internal' || value === 'system' ? value : undefined,
              });
            }}
            options={[
              { value: '', label: t('Mọi nguồn') },
              { value: 'guest', label: t('Khách yêu cầu') },
              { value: 'internal', label: t('Nội bộ') },
              { value: 'system', label: t('Hệ thống') },
            ]}
          />
        </div>
        <div className={`${surface.filter} ${styles.filter}`}>
          <Text muted fontSize={13}>
            {t('Người phụ trách')}
          </Text>
          <SelectField
            appearance="popover"
            accessibilityLabel={t('Người phụ trách')}
            value={ownerStaffId ?? ''}
            onValueChange={(value) => onFilters({ ...filters, ownerStaffId: value || undefined })}
            options={[
              { value: '', label: t('Mọi người phụ trách') },
              ...(staff.data ?? []).map((person) => ({ value: person.id, label: person.name })),
            ]}
          />
        </div>
        <div className={`${surface.filter} ${styles.filter}`}>
          <Text muted fontSize={13}>
            {t('Phòng')}
          </Text>
          <SelectField
            appearance="popover"
            accessibilityLabel={t('Phòng')}
            value={roomId ?? ''}
            onValueChange={(value) => onFilters({ ...filters, roomId: value || undefined })}
            options={[
              { value: '', label: t('Mọi phòng') },
              ...(rooms.data ?? []).map((room) => ({ value: room.id, label: room.code })),
            ]}
          />
        </div>
        <div className={`${surface.filter} ${styles.filter} ${styles.dateFilter}`}>
          <Text muted fontSize={13}>
            {t('Ngày tạo')}
          </Text>
          <div className={styles.dateControl}>
            <div className={styles.datePicker}>
              <DateRangePicker
                label={t('Ngày tạo')}
                value={dateRange}
                selectionLabels={{ start: t('Từ ngày'), end: t('Đến ngày'), reset: t('Bỏ lọc ngày') }}
                onValueChange={(range) =>
                  onFilters({
                    ...filters,
                    createdFrom: range.start,
                    createdUntil: range.end,
                  })
                }
                onClear={() => onFilters({ ...filters, createdFrom: undefined, createdUntil: undefined })}
              />
            </div>
            {dateRange && (
              <Button
                iconOnly
                intent="outline"
                aria-label={t('Bỏ lọc ngày')}
                onPress={() => onFilters({ ...filters, createdFrom: undefined, createdUntil: undefined })}
              >
                <X size={16} aria-hidden />
              </Button>
            )}
          </div>
        </div>
        {taskOverdueApplies(status) && (
          <div className={`${surface.filter} ${styles.filter}`}>
            <Text muted fontSize={13}>
              {t('Tiến độ')}
            </Text>
            <SelectField
              appearance="popover"
              accessibilityLabel={t('Tiến độ')}
              value={overdueActive ? 'overdue' : ''}
              onValueChange={(value) => onFilters({ ...filters, overdue: value === 'overdue' || undefined })}
              options={[
                { value: '', label: t('Mọi tiến độ') },
                { value: 'overdue', label: t('Đã quá hạn') },
              ]}
            />
          </div>
        )}
      </div>
      {list.isPending && (
        <Text muted role="status">
          {t('Đang tải công việc…')}
        </Text>
      )}
      {list.isError ? (
        <LoadFailedState message={message(requestError(list.error))} onRetry={() => void list.refetch()} />
      ) : (
        list.data && (
          <>
            <div className={styles.desktopTable}>
              <DataTable
                fit
                appearance="flat"
                label={title}
                rows={list.data.items}
                current={(task) => task.id === taskId}
                rowKey={(task) => task.id}
                emptyMessage={emptyCopy}
                columns={[
                  {
                    key: 'content',
                    title: t('Công việc'),
                    width: 300,
                    render: (task: Task) => (
                      <div className={styles.taskCell}>
                        <Button intent="link" onPress={() => onOpen(task.id)}>
                          {task.content}
                        </Button>
                        <Text muted fontSize={12}>
                          {contextLabel(task)} · {message(taskTitleLabel(task))}
                        </Text>
                      </div>
                    ),
                  },
                  {
                    key: 'room',
                    title: t('Phòng'),
                    width: 100,
                    render: (task: Task) => <Text fontWeight="600">{roomLabel(task.roomId)}</Text>,
                  },
                  {
                    key: 'owner',
                    title: t('Người phụ trách'),
                    width: 170,
                    render: (task: Task) => <Text muted={!task.ownerStaffId}>{ownerLabel(task.ownerStaffId)}</Text>,
                  },
                  {
                    key: 'status',
                    title: t('Trạng thái'),
                    width: 170,
                    render: (task: Task) => (
                      <div className={styles.statusCell}>
                        <TaskStatusChip status={message(taskStatusLabel(task))} tone={taskStatusTones[task.status]} />
                        {taskIsOverdue(task) && (
                          <StatusPill compact tone="danger">
                            {t('Quá hạn')}
                          </StatusPill>
                        )}
                      </div>
                    ),
                  },
                  {
                    key: 'updated',
                    title: t('Cập nhật'),
                    width: 160,
                    render: (task: Task) => (
                      <div className={styles.timeCell}>
                        <Text>{formatDateTime(task.updatedAt, intl, timeZone, false)}</Text>
                        {task.processingDeadlineAt && !isTaskTerminal(task) && (
                          <Text
                            muted={!taskIsOverdue(task)}
                            fontSize={12}
                            color={taskIsOverdue(task) ? '$danger' : undefined}
                          >
                            {t('Hạn {0}', formatDateTime(task.processingDeadlineAt, intl, timeZone, false))}
                          </Text>
                        )}
                      </div>
                    ),
                  },
                ]}
              />
            </div>
            <div className={styles.mobileList} role="list" aria-label={title}>
              {list.data.items.length ? (
                list.data.items.map((task) => (
                  <div key={task.id} role="listitem">
                    <button type="button" className={styles.taskCard} onClick={() => onOpen(task.id)}>
                      <span className={styles.cardTopline}>
                        <span className={styles.cardRoom}>{roomLabel(task.roomId)}</span>
                        <TaskStatusChip status={message(taskStatusLabel(task))} tone={taskStatusTones[task.status]} />
                      </span>
                      <span className={styles.cardTitle}>{task.content}</span>
                      <span className={styles.cardMeta}>
                        {contextLabel(task)} · {message(taskTitleLabel(task))}
                      </span>
                      <span className={styles.cardFooter}>
                        <span>{ownerLabel(task.ownerStaffId)}</span>
                        <span className={taskIsOverdue(task) ? styles.overdue : undefined}>
                          {taskIsOverdue(task) ? t('Quá hạn') : formatDateTime(task.updatedAt, intl, timeZone, false)}
                        </span>
                      </span>
                    </button>
                  </div>
                ))
              ) : (
                <Text muted>{emptyCopy}</Text>
              )}
            </div>
            {(list.data.items.length > 0 || page > 0) && (
              <div className={styles.pagination}>
                <Text muted>{t('Trang {0}', page + 1)}</Text>
                <div className={styles.pageActions}>
                  <Button intent="ghost" disabled={page === 0 || list.isFetching} onPress={() => onPage(page - 1)}>
                    {t('Trang trước')}
                  </Button>
                  <Button
                    intent="ghost"
                    disabled={!list.data.hasNext || list.isFetching}
                    onPress={() => onPage(page + 1)}
                  >
                    {t('Trang sau')}
                  </Button>
                </div>
              </div>
            )}
          </>
        )
      )}
      {taskId && (
        <TaskReadDetail
          key={taskId}
          {...props}
          taskId={taskId}
          roomLabel={roomLabel}
          ownerLabel={ownerLabel}
          staffLabel={staffLabel}
          sourceLabel={sourceLabel}
          onClose={onClose}
        />
      )}
    </YStack>
  );
}

function TaskReadDetail({
  client,
  sessionScope,
  accommodationId,
  timeZone,
  taskId,
  onClose,
  roomLabel,
  ownerLabel,
  staffLabel,
  sourceLabel,
}: Props & {
  taskId: string;
  roomLabel: (id: string | null) => string;
  ownerLabel: (id: string | null) => string;
  staffLabel: (id: string) => string;
  sourceLabel: (task: Task) => string;
}) {
  const { t, message, intl } = useConsoleText();
  const detail = useQuery({
    ...taskDetailQueryOptions(client, sessionScope, accommodationId, taskId),
    retry: false,
    refetchInterval: (query) => (query.state.status === 'error' ? false : 30000),
  });
  // History and evidence change with the task (completion note, proof photos), so they refresh on its cadence.
  const activities = useQuery({
    ...taskActivitiesQueryOptions(client, sessionScope, accommodationId, taskId, { page: 0, size: 8 }),
    enabled: detail.isSuccess,
    retry: false,
    refetchInterval: (query) => (query.state.status === 'error' ? false : 30000),
  });
  const attachments = useQuery({
    ...taskAttachmentsQueryOptions(client, sessionScope, accommodationId, taskId),
    enabled: detail.isSuccess,
    retry: false,
    refetchInterval: (query) => (query.state.status === 'error' ? false : 30000),
  });
  const [downloadingId, setDownloadingId] = useState<string>();
  const [downloadError, setDownloadError] = useState(false);
  const activityActorLabel = (staffId: string | null, reservationId: string | null) =>
    staffId ? staffLabel(staffId) : reservationId ? t('Khách lưu trú') : t('Hệ thống');
  const completionNote = taskCompletionNote(activities.data?.items ?? []);
  const cancellation = activities.data?.items.find((item) => item.action === 'withdraw' || item.action === 'cancel');
  const cancellationReason = cancellation ? taskHandoverReason(cancellation) : null;
  return (
    <DesktopOverlay
      label={t('Chi tiết công việc')}
      title={t('Chi tiết công việc')}
      size="record"
      showClose
      onClose={onClose}
    >
      <YStack gap={16}>
        {detail.isPending && (
          <Text muted role="status">
            {t('Đang tải công việc…')}
          </Text>
        )}
        {detail.isError ? (
          <LoadFailedState message={message(requestError(detail.error))} onRetry={() => void detail.refetch()} />
        ) : (
          detail.data && (
            <>
              <div className={styles.detailHeading}>
                <Text muted>{message(taskTitleLabel(detail.data))}</Text>
                <h3 className={styles.detailTitle}>{detail.data.content}</h3>
                <div className={styles.statusCell}>
                  <TaskStatusChip
                    status={message(taskStatusLabel(detail.data))}
                    tone={taskStatusTones[detail.data.status]}
                  />
                  {taskIsOverdue(detail.data) && <StatusPill tone="danger">{t('Quá hạn')}</StatusPill>}
                </div>
              </div>
              <dl className={styles.metadata}>
                <div>
                  <dt>{t('Phòng')}</dt>
                  <dd>{roomLabel(detail.data.roomId)}</dd>
                </div>
                <div>
                  <dt>{t('Khách / nguồn')}</dt>
                  <dd>{detail.data.guestName ?? sourceLabel(detail.data)}</dd>
                </div>
                <div>
                  <dt>{t('Người phụ trách')}</dt>
                  <dd>{ownerLabel(detail.data.ownerStaffId)}</dd>
                </div>
                <div>
                  <dt>{t('Trạng thái')}</dt>
                  <dd>{message(taskStatusLabel(detail.data))}</dd>
                </div>
                <div>
                  <dt>{t('Ngày tạo')}</dt>
                  <dd>{formatDateTime(detail.data.createdAt, intl, timeZone)}</dd>
                </div>
                <div>
                  <dt>{t('Cập nhật lần cuối')}</dt>
                  <dd>{formatDateTime(detail.data.updatedAt, intl, timeZone)}</dd>
                </div>
                {detail.data.processingDeadlineAt && (
                  <div>
                    <dt>{t('Hạn xử lý')}</dt>
                    <dd className={taskIsOverdue(detail.data) ? styles.overdue : undefined}>
                      {formatDateTime(detail.data.processingDeadlineAt, intl, timeZone)}
                    </dd>
                  </div>
                )}
              </dl>
              {(completionNote || cancellationReason) && (
                <section className={styles.outcomeSection} aria-label={t('Kết quả công việc')}>
                  <Text fontWeight="600">{t('Kết quả công việc')}</Text>
                  {completionNote && (
                    <div>
                      <Text muted fontSize={12}>
                        {t('Ghi chú hoàn thành')}
                      </Text>
                      <Text>{completionNote}</Text>
                    </div>
                  )}
                  {cancellationReason && (
                    <div>
                      <Text muted fontSize={12}>
                        {t('Lý do hủy')}
                      </Text>
                      <Text>{cancellationReason}</Text>
                    </div>
                  )}
                </section>
              )}
              <section className={styles.attachmentSection} aria-label={t('Tệp đính kèm và bằng chứng')}>
                <Text fontWeight="600">{t('Tệp đính kèm và bằng chứng')}</Text>
                {attachments.isPending && <Text muted>{t('Đang tải tệp đính kèm…')}</Text>}
                {attachments.isError && <Text muted>{t('Chưa tải được tệp đính kèm.')}</Text>}
                {attachments.data?.length === 0 && <Text muted>{t('Không có tệp đính kèm.')}</Text>}
                {attachments.data?.map((attachment) => (
                  <div key={attachment.id} className={styles.attachmentItem}>
                    <div className={styles.attachmentCopy}>
                      <Text>{attachment.filename ?? t('Tệp đính kèm')}</Text>
                      <Text muted fontSize={12}>
                        {attachment.purpose === 'evidence' ? t('Bằng chứng hoàn thành') : t('Tệp yêu cầu')} ·{' '}
                        {formatFileSize(attachment.sizeBytes, intl)}
                      </Text>
                    </div>
                    <Button
                      intent="ghost"
                      disabled={downloadingId === attachment.id}
                      onPress={() => {
                        setDownloadingId(attachment.id);
                        setDownloadError(false);
                        void downloadAttachment(
                          { client, accommodationId },
                          { kind: 'task', taskId, attachmentId: attachment.id },
                        )
                          .then((blob) => saveConsoleFile(blob, attachment.filename ?? attachment.id))
                          .catch(() => setDownloadError(true))
                          .finally(() => setDownloadingId(undefined));
                      }}
                    >
                      {downloadingId === attachment.id ? t('Đang tải…') : t('Tải xuống')}
                    </Button>
                  </div>
                ))}
                {downloadError && <Text color="$danger">{t('Không tải được tệp. Vui lòng thử lại.')}</Text>}
              </section>
              <section className={styles.activitySection} aria-label={t('Lịch sử hoạt động')}>
                <Text fontWeight="600">{t('Lịch sử hoạt động')}</Text>
                {activities.isPending && <Text muted>{t('Đang tải lịch sử…')}</Text>}
                {activities.isError && <Text muted>{t('Chưa tải được lịch sử hoạt động.')}</Text>}
                {activities.data?.items.length === 0 && <Text muted>{t('Chưa có hoạt động nào.')}</Text>}
                {activities.data?.items.map((activity) => (
                  <div key={activity.id} className={styles.activityItem}>
                    <Text>{message(taskActivityLabel(activity))}</Text>
                    <Text muted fontSize={12}>
                      {activityActorLabel(activity.actorStaffId, activity.actorReservationId)} ·{' '}
                      {formatDateTime(activity.occurredAt, intl, timeZone)}
                    </Text>
                    {taskHandoverReason(activity) && (
                      <Text muted fontSize={12}>
                        {t('Lý do: {0}', taskHandoverReason(activity)!)}
                      </Text>
                    )}
                  </div>
                ))}
              </section>
              <Button
                intent="ghost"
                disabled={detail.isFetching || activities.isFetching || attachments.isFetching}
                onPress={() => void Promise.all([detail.refetch(), activities.refetch(), attachments.refetch()])}
              >
                {t('Làm mới')}
              </Button>
            </>
          )
        )}
      </YStack>
    </DesktopOverlay>
  );
}
