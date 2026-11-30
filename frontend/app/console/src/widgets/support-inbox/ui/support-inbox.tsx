import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { ConsoleSearchFilters as SearchFilters } from '@/shared/ui';
import { ResizablePanels, usePanelOpen } from '@/shared/ui';
import { DesktopOverlay, DesktopOverlayClose, surfaceStyles as surface } from '@di/ui/desktop.web';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { SupportTicketList } from './support-ticket-list';
import { SelectPopover } from '@di/ui/select-popover.web';
import styles from './support-inbox.module.css';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import { translateFieldErrors } from '@repo/shared/lib';
import {
  matchesTicketSearch,
  type TicketSearchScope,
  agencyCategorySchema,
  categorySchema,
  ticketCategorySchema,
  supportCategoryLabels,
  supportStatusLabels,
  ticketCollectionQueryOptions,
  ticketStatusSchema,
  type SupportTicket,
  type TicketCategory,
} from '@repo/entities/support';
import {
  manageSupportMutationOptions,
  supportTicketFieldErrors,
  supportTicketFieldOrder,
} from '@repo/features/manage-support-ticket';
import {
  LoadFailedState,
  ToastNotice,
  Button,
  Text,
  YStack,
  Input,
  StatusPill,
  RefreshCw,
  Search,
  ChevronRight,
  Plus,
  FormField,
  Form,
  useForm,
} from '@di/ui';
import { accommodationCollectionQueryOptions } from '@repo/entities/property';
import { agencyCollectionQueryOptions } from '@repo/entities/agency';
import { PAGE_SIZES, Pagination } from '@di/ui/desktop.web';
import { useConsoleText } from '@/shared/i18n';
import { accountTypeLabel, contentColumnWidth, formatDateTime, formatLoadedAt, requestError } from '@/shared/lib';
/**
 * `accommodationId` scopes the inbox: a hotel id lists that hotel's tickets, null lists the signed-in Agency's own
 * tickets to Admin, and omitted lists every ticket the actor may see.
 */
export function SupportInbox({
  client,
  sessionScope,
  getScope,
  accommodationId,
  onOpen,
  actorType,
  permissionCodes,
  compact = false,
  focused = false,
  onFocusExit,
  selectedId,
  thread,
  searchAfter,
  toolbarEnd,
}: {
  compact?: boolean;
  focused?: boolean;
  onFocusExit?: () => void;
  selectedId?: string;
  thread?: ReactNode;
  searchAfter?: ReactNode;
  toolbarEnd?: ReactNode;
  actorType: string;
  permissionCodes?: readonly string[];
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  accommodationId?: string | null;
  onOpen: (hotel: string | null, id: string) => void;
}) {
  const { t, message, intl } = useConsoleText();
  const [feedOpen, setFeedOpen] = usePanelOpen('stayflow.ticket.feed.open', true);
  const workspace = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = workspace.current;
    if (!compact || !node) return;
    const measure = () => {
      const main = node.closest('main, [role=main]');
      node.style.setProperty(
        '--inbox-top',
        `${Math.ceil(node.getBoundingClientRect().top + (main?.scrollTop ?? 0))}px`,
      );
    };
    const observer = new ResizeObserver(measure);
    observer.observe(node.parentElement!);
    window.addEventListener('resize', measure);
    measure();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [compact]);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(10);
  const [status, setStatus] = useState('ALL');
  const [search, setSearch] = useState('');
  const [searchScope, setSearchScope] = useState<TicketSearchScope>('ALL');
  const [hotelFilter, setHotelFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [partyFilter, setPartyFilter] = useState('');
  const hotels = useQuery({
    ...accommodationCollectionQueryOptions(client, sessionScope),
    enabled: actorType !== 'STAFF' && (!permissionCodes || permissionCodes.includes('admin.client.read')),
  });
  // R6-web-07: a hotel or Agency the caller cannot name shows a dash or its role, never the raw id.
  const hotelName = (id: string) => hotels.data?.find((h) => h.id === id)?.name ?? '—';
  const agencies = useQuery({ ...agencyCollectionQueryOptions(client, sessionScope), enabled: actorType === 'ADMIN' });
  const own = accommodationId === null;
  const sourceKey = (ticket: SupportTicket) => ticket.accommodationId ?? 'agency:' + ticket.agencyId;
  const sourceName = (ticket: SupportTicket) => {
    if (ticket.accommodationId) return hotelName(ticket.accommodationId);
    const agency = agencies.data?.find((a) => a.id === ticket.agencyId)?.name;
    return agency ? t('Đối tác {0}', agency) : t('Đối tác');
  };
  const createScope = actorType === 'AGENCY' ? null : accommodationId;
  const openable = (createScope === null ? agencyCategorySchema : categorySchema).options;
  const filterable = own
    ? openable
    : accommodationId === undefined && actorType === 'ADMIN'
      ? ticketCategorySchema.options
      : categorySchema.options;
  const [creating, setCreating] = useState(false);
  const [category, setCategory] = useState<TicketCategory>('BUG');
  const [content, setContent] = useState('');
  const query = useQuery(ticketCollectionQueryOptions(client, sessionScope, accommodationId));
  const queryClient = useQueryClient();
  const action = useMutation(
    manageSupportMutationOptions({
      client,
      queryClient,
      sessionScope,
      getScope,
    }),
  );
  const ticketForm = useForm({
    errors: translateFieldErrors(supportTicketFieldErrors(content), message),
    order: supportTicketFieldOrder,
    busy: action.isPending,
  });
  const closeCreate = () => {
    if (action.isPending) return;
    ticketForm.reset();
    setCreating(false);
    setContent('');
    setCategory('BUG');
    action.reset();
  };
  const send = () => {
    if (createScope === undefined) return;
    action.mutate(
      { kind: 'open', accommodationId: createScope, category, content },
      {
        onSuccess: (ticket) => {
          setCreating(false);
          setContent('');
          setCategory('BUG');
          setPage(0);
          ticketForm.reset();
          if (ticket) onOpen(createScope ?? null, ticket.id);
        },
      },
    );
  };
  const createForm = creating && createScope !== undefined && (
    <Form form={ticketForm} onSubmit={send}>
      <DesktopOverlay
        showClose
        isDirty={!!content || category !== 'BUG'}
        closeDisabled={action.isPending}
        onClose={closeCreate}
        title={t('Nội dung cần hỗ trợ')}
        footer={
          <>
            <DesktopOverlayClose intent="outline" disabled={action.isPending} onPress={closeCreate}>
              {t('Hủy')}
            </DesktopOverlayClose>
            <Form.Submit busyLabel={t('Đang xử lý…')}>{t('Gửi ticket')}</Form.Submit>
          </>
        }
      >
        <SelectPopover
          searchable={false}
          accessibilityLabel={t('Danh mục')}
          disabled={action.isPending}
          value={category}
          onValueChange={(v) => {
            const picked = openable.find((value) => value === v);
            if (picked) setCategory(picked);
          }}
          options={openable.map((value) => ({ value, label: message(supportCategoryLabels[value]) }))}
        />
        <FormField
          label={t('Nội dung')}
          name="content"
          appearance="comfortable"
          disabled={action.isPending}
          multiline
          required
          initialValue={content}
          onChange={setContent}
        />
        {action.isError && (
          <ToastNotice tone="error" eventKey={action.error}>
            {message(requestError(action.error))}
          </ToastNotice>
        )}
      </DesktopOverlay>
    </Form>
  );
  const tickets = query.data ?? [];
  const visible = tickets.filter(
    (ticket) =>
      (status === 'ALL' || ticket.status === status) &&
      (!hotelFilter || sourceKey(ticket) === hotelFilter) &&
      (!categoryFilter || ticket.category === categoryFilter) &&
      (!partyFilter || ticket.handlingParty === partyFilter) &&
      matchesTicketSearch(ticket, search, searchScope, sourceName(ticket)),
  );
  const autoOpened = useRef(false);
  useEffect(() => {
    if (!compact) {
      autoOpened.current = false;
      return;
    }
    if (autoOpened.current) return;
    if (selectedId) {
      autoOpened.current = true;
      return;
    }
    if (!query.isSuccess) return;
    autoOpened.current = true;
    setPage(0);
    const first = visible[0];
    if (first) onOpen(first.accommodationId, first.id);
  }, [compact, selectedId, query.isSuccess, visible, onOpen]);
  const currentPage = Math.min(page, Math.max(0, Math.ceil(visible.length / size) - 1));
  const pageRows = visible.slice(currentPage * size, (currentPage + 1) * size);
  const change = (set: (value: string) => void) => (value: string) => {
    set(value);
    setPage(0);
  };
  return (
    <YStack className={styles.inbox} gap={12} minWidth={0}>
      {createForm}
      <div className={surface.toolbar}>
        <div data-console-toolbar="true" className={surface.toolbarRow}>
          <div className={surface.searchGroup}>
            <label className={`${surface.search} ${surface.searchGrow}`}>
              <Search size={18} color="$muted" />
              <Input
                appearance="embedded"
                aria-label={t('Tìm ticket')}
                placeholder={
                  searchScope === 'SENDER'
                    ? t('Tìm tên, email hoặc SĐT người gửi')
                    : searchScope === 'TICKET'
                      ? t('Tìm mã hoặc nội dung ticket')
                      : t('Tìm ticket, tên, email hoặc SĐT')
                }
                value={search}
                onChangeText={change(setSearch)}
              />
            </label>
            <SearchFilters
              label={t('Lọc')}
              closeLabel={t('Đóng')}
              count={
                Number(searchScope !== 'ALL') +
                Number(Boolean(hotelFilter)) +
                Number(Boolean(categoryFilter)) +
                Number(status !== 'ALL') +
                Number(Boolean(partyFilter))
              }
            >
              {searchAfter}
              <div data-ticket-filter="true" className={surface.filter}>
                <SelectPopover
                  searchable={false}
                  accessibilityLabel={t('Tìm theo')}
                  value={searchScope}
                  onValueChange={(value) => {
                    if (value === 'ALL' || value === 'TICKET' || value === 'SENDER') {
                      setSearchScope(value);
                      setPage(0);
                    }
                  }}
                  options={[
                    { value: 'ALL', label: t('Tất cả thông tin') },
                    { value: 'TICKET', label: t('Nội dung ticket') },
                    { value: 'SENDER', label: t('Người gửi') },
                  ]}
                />
              </div>
              {accommodationId === undefined && (
                <div data-ticket-filter="true" className={surface.filter}>
                  <SelectPopover
                    searchable
                    accessibilityLabel={t('Khách sạn')}
                    value={hotelFilter}
                    onValueChange={change(setHotelFilter)}
                    options={[
                      { value: '', label: t('Tất cả khách sạn') },
                      ...[...new Map(tickets.map((ticket) => [sourceKey(ticket), ticket])).entries()].map(
                        ([value, ticket]) => ({ value, label: sourceName(ticket) }),
                      ),
                    ]}
                  />
                </div>
              )}
              <div data-ticket-filter="true" className={surface.filter}>
                <SelectPopover
                  searchable={false}
                  accessibilityLabel={t('Danh mục')}
                  value={categoryFilter}
                  onValueChange={change(setCategoryFilter)}
                  options={[
                    { value: '', label: t('Tất cả danh mục') },
                    ...filterable.map((value) => ({ value, label: message(supportCategoryLabels[value]) })),
                  ]}
                />
              </div>
              <div data-ticket-filter="true" className={surface.filter}>
                <SelectPopover
                  searchable={false}
                  accessibilityLabel={t('Trạng thái')}
                  value={status}
                  onValueChange={change(setStatus)}
                  options={[
                    { value: 'ALL', label: `${t('Tất cả trạng thái')} · ${tickets.length}` },
                    ...ticketStatusSchema.options.map((value) => ({
                      value,
                      label: `${message(supportStatusLabels[value])} · ${tickets.filter((ticket) => ticket.status === value).length}`,
                    })),
                  ]}
                />
              </div>
              {!own && actorType !== 'AGENCY' && (
                <div data-ticket-filter="true" className={surface.filter}>
                  <SelectPopover
                    searchable={false}
                    accessibilityLabel={t('Bên xử lý')}
                    value={partyFilter}
                    onValueChange={change(setPartyFilter)}
                    options={[
                      { value: '', label: t('Tất cả bên xử lý') },
                      { value: 'AGENCY', label: accountTypeLabel('AGENCY', t) },
                      { value: 'ADMIN', label: accountTypeLabel('ADMIN', t) },
                    ]}
                  />
                </div>
              )}
            </SearchFilters>
          </div>
          <div data-ticket-actions="true" data-console-toolbar="true" className={surface.toolbarActions}>
            <Button intent="ghost" disabled={query.isFetching} onPress={() => void query.refetch()}>
              <RefreshCw size={16} color="$actionTextThemed" />
              {t('Làm mới')}
            </Button>
            {createScope !== undefined && (
              <Button
                onPress={() => {
                  action.reset();
                  setCreating(true);
                }}
              >
                <Plus size={16} color="$primaryForeground" />
                {t('Tạo ticket')}
              </Button>
            )}
          </div>
          {toolbarEnd}
        </div>
      </div>
      <ResizablePanels
        containerRef={workspace}
        enabled={compact}
        className={compact ? styles.workspace : undefined}
        storageKey="stayflow.ticket.feed.width"
        label={t('Danh sách ticket')}
        open={feedOpen && !focused}
        minMain={500}
        minSide={240}
        mobileView={selectedId ? 'main' : 'side'}
        onOpenChange={(open) => {
          onFocusExit?.();
          setFeedOpen(open);
        }}
      >
        <section className={compact ? `${surface.card} ${styles.feed}` : surface.list} aria-label={t('Ticket hỗ trợ')}>
          {compact && (
            <div className={styles.feedHeader}>
              <Text fontWeight="600">
                {t('Danh sách ticket')} ({visible.length})
              </Text>
            </div>
          )}
          {query.isPending ? (
            <div className={surface.state}>
              <Text muted>{t('Đang tải ticket…')}</Text>
            </div>
          ) : query.isError ? (
            <>
              <ToastNotice
                tone="error"
                action={{ label: t('Thử lại'), onPress: () => void query.refetch() }}
                eventKey={query.error}
              >
                {t('Không tải được danh sách ticket.')}
              </ToastNotice>
              <LoadFailedState message={t('Chưa tải được danh sách ticket.')} onRetry={() => void query.refetch()} />
            </>
          ) : compact ? (
            <SupportTicketList tickets={pageRows} selectedId={selectedId} sourceName={sourceName} onOpen={onOpen} />
          ) : (
            <div className={surface.tableFlat}>
              <DataTable
                filtered={status !== 'ALL' || !!(search.trim() || hotelFilter || categoryFilter || partyFilter)}
                emptyMessage={t('Chưa có ticket hỗ trợ.')}
                fit
                appearance="flat"
                label={t('Ticket hỗ trợ')}
                rows={pageRows}
                rowKey={(ticket) => ticket.id}
                columns={[
                  {
                    key: 'ticket',
                    title: t('Ticket'),
                    // The ticket itself is the row's main column: it keeps a readable width beside the one-line columns.
                    width: 320,
                    minWidth: 200,
                    render: (ticket) => (
                      <Button
                        intent="ghost"
                        padding={0}
                        height="auto"
                        justifyContent="flex-start"
                        onPress={() => onOpen(ticket.accommodationId, ticket.id)}
                      >
                        <YStack gap={4} flex={1} minWidth={0} alignItems="flex-start">
                          <Text
                            fontSize={14}
                            fontWeight="600"
                            numberOfLines={2}
                            lineHeight={20}
                            textAlign="left"
                            alignSelf="stretch"
                          >
                            {ticket.content.split('\n')[0]}
                          </Text>
                          <Text muted fontSize={12} numberOfLines={1} textAlign="left" alignSelf="stretch">
                            {ticket.code}
                          </Text>
                        </YStack>
                      </Button>
                    ),
                  },
                  {
                    key: 'sender',
                    title: t('Người gửi'),
                    width: 180,
                    minWidth: contentColumnWidth(t('Người gửi'), pageRows.map(sourceName), { max: 220 }),
                    render: (ticket) => (
                      <YStack gap={4} minWidth={0}>
                        <Text fontSize={14} numberOfLines={2}>
                          {ticket.senderName || t('Chưa cung cấp')}
                        </Text>
                        {!own && (
                          <Text muted fontSize={12} numberOfLines={2}>
                            {sourceName(ticket)}
                          </Text>
                        )}
                      </YStack>
                    ),
                  },
                  {
                    key: 'category',
                    title: t('Danh mục'),
                    width: 160,
                    minWidth: contentColumnWidth(
                      t('Danh mục'),
                      pageRows.map((ticket) => message(supportCategoryLabels[ticket.category])),
                    ),
                    render: (ticket) => (
                      <Text fontSize={14} numberOfLines={1}>
                        {message(supportCategoryLabels[ticket.category])}
                      </Text>
                    ),
                  },
                  {
                    key: 'status',
                    title: t('Trạng thái'),
                    width: 150,
                    minWidth: contentColumnWidth(
                      t('Trạng thái'),
                      pageRows.map((ticket) => message(supportStatusLabels[ticket.status])),
                      { extra: 24 },
                    ),
                    render: (ticket) => (
                      <StatusPill
                        compact
                        tone={
                          ticket.status === 'COMPLETED' ? 'success' : ticket.status === 'ACCEPTED' ? 'warning' : 'info'
                        }
                      >
                        {message(supportStatusLabels[ticket.status])}
                      </StatusPill>
                    ),
                  },
                  {
                    key: 'party',
                    title: t('Bên xử lý'),
                    width: 110,
                    minWidth: contentColumnWidth(
                      t('Bên xử lý'),
                      pageRows.map((ticket) => accountTypeLabel(ticket.handlingParty, t)),
                    ),
                    render: (ticket) => <Text fontSize={14}>{accountTypeLabel(ticket.handlingParty, t)}</Text>,
                  },
                  {
                    key: 'updated',
                    title: t('Cập nhật'),
                    // R5-10: the full date with the time; a ticket of another day showed only its hour.
                    // R7-17: "HH:mm dd/MM/yyyy" stays on one line. At 13 px it measures 108 px, so the column keeps
                    // 128 px with the cell padding (the 14 px estimate of `contentColumnWidth` would ask for 148).
                    width: 150,
                    minWidth: Math.max(contentColumnWidth(t('Cập nhật'), []), 128),
                    render: (ticket) => (
                      <Text fontSize={13} numberOfLines={1}>
                        {formatDateTime(ticket.updatedAt, intl)}
                      </Text>
                    ),
                  },
                  {
                    key: 'open',
                    title: '',
                    width: 52,
                    render: (ticket) => (
                      <Button
                        intent="ghost"
                        aria-label={t('Xem {0}', ticket.code)}
                        iconOnly
                        onPress={() => onOpen(ticket.accommodationId, ticket.id)}
                      >
                        <ChevronRight size={18} color="$actionTextThemed" />
                      </Button>
                    ),
                  },
                ]}
              />
            </div>
          )}
          {/* A failed load leaves no stale count or pager under the failed state. */}
          {!query.isError && (
            <div data-console-toolbar="true" className={surface.footer}>
              {!compact && (
                <span>
                  {visible.length === tickets.length
                    ? t('{0} ticket', tickets.length)
                    : t('{0} kết quả trong tổng số {1} ticket', visible.length, tickets.length)}
                </span>
              )}
              <Pagination
                sizes={PAGE_SIZES}
                page={currentPage}
                size={size}
                total={visible.length}
                onPage={setPage}
                onSize={(v) => {
                  setSize(v);
                  setPage(0);
                }}
                compact={compact}
                onRefresh={compact ? () => void query.refetch() : undefined}
                disabled={query.isFetching}
                updatedAt={compact ? undefined : formatLoadedAt(query.dataUpdatedAt)}
                label={t('Phân trang ticket')}
              />
            </div>
          )}
        </section>
        {compact && (
          <div className={styles.thread}>
            {query.isSuccess && visible.length === 0 && !selectedId ? (
              <Text muted>{t('Không có kết quả phù hợp')}</Text>
            ) : (
              thread
            )}
          </div>
        )}
      </ResizablePanels>
    </YStack>
  );
}
