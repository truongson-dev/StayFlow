import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { usePagination, StatCard, surfaceStyles as surface, Pagination } from '@di/ui/desktop.web';
import { useMemo, useState } from 'react';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  LoadFailedState,
  ToastNotice,
  Button,
  Text,
  YStack,
  Input,
  StatusPill,
  Search,
  Plus,
  MessageSquareText,
  CheckCircle,
  Mic,
  Send,
} from '@di/ui';
import { DesktopOverlay, CardActionsMenu } from '@di/ui/desktop.web';
import { useReadPagesUntil, type HttpClient } from '@repo/shared/api';
import { channelFeedQueryOptions, isInternalChannel, type Channel } from '@repo/entities/conversation';
import { createChannelMutationOptions, type CreateChannelInput } from '@repo/features/create-channel';
import { updateChannelMutationOptions } from '@repo/features/update-channel';
import { archiveChannelMutationOptions } from '@repo/features/archive-channel';
import { ChannelEditor } from '@/widgets/channel-editor';
import { formatDateTime, requestError } from '@/shared/lib';
import { useConsoleText } from '@/shared/i18n';

/** Internal channels of the selected hotel. Staff talk in them on Mobile; the Owner only administers them here. */
export function OwnerChannelsPage({
  client,
  sessionScope,
  accommodationId,
  timeZone,
  canManage,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  /** The hotel's zone, for when the newest message of a channel was sent. */
  timeZone: string;
  canManage: boolean;
}) {
  const { t, message, intl } = useConsoleText();
  const queryClient = useQueryClient();
  const deps = { client, queryClient, sessionScope, accommodationId };
  const query = useInfiniteQuery(channelFeedQueryOptions(client, sessionScope, accommodationId));
  // The list endpoint pages over task chats too, so every page is read before the task chats are dropped.
  useReadPagesUntil(query, false);
  const { hasNextPage, isError, fetchNextPage } = query;
  const loaded = query.isSuccess && !hasNextPage;
  const [editing, setEditing] = useState<Channel | null | undefined>();
  const [archiving, setArchiving] = useState<Channel>();
  const create = useMutation(createChannelMutationOptions(deps));
  const update = useMutation(updateChannelMutationOptions({ ...deps, channelId: editing?.id ?? '' }));
  const archive = useMutation(archiveChannelMutationOptions({ ...deps, channelId: archiving?.id ?? '' }));
  const busy = create.isPending || update.isPending || archive.isPending;
  // Presentation-only search over the loaded list.
  const [search, setSearch] = useState('');
  const channels = useMemo(
    () =>
      (query.data?.pages ?? [])
        .flatMap((page) => page.items)
        .filter(isInternalChannel)
        .sort(
          (a, b) =>
            Number(b.active) - Number(a.active) ||
            a.sortOrder - b.sortOrder ||
            a.name.localeCompare(b.name, 'vi', { numeric: true }),
        ),
    [query.data],
  );
  const activeCount = channels.filter((channel) => channel.active).length;
  const voiceCount = channels.filter((channel) => channel.voiceOpen).length;
  // R6-web-16: how much each channel is used; absent from an older server, so the metric is shown only when known.
  const messageTotal = channels.every((channel) => channel.messageCount !== undefined)
    ? channels.reduce((sum, channel) => sum + (channel.messageCount ?? 0), 0)
    : undefined;
  const nextSortOrder = channels.reduce((highest, channel) => Math.max(highest, channel.sortOrder), 0) + 1;
  const needle = search.trim().toLocaleLowerCase('vi');
  const visible = useMemo(
    () =>
      needle
        ? channels.filter((channel) =>
            `${channel.name} ${channel.description ?? ''}`.toLocaleLowerCase('vi').includes(needle),
          )
        : channels,
    [channels, needle],
  );
  const paging = usePagination(visible);
  const begin = (action: () => void) => {
    if (busy || !canManage) return;
    create.reset();
    update.reset();
    archive.reset();
    action();
  };
  const closeEditor = () => {
    if (!busy) setEditing(undefined);
  };
  const save = (input: CreateChannelInput) => {
    if (!canManage) return;
    const done = { onSuccess: () => setEditing(undefined) };
    if (editing) update.mutate(input, done);
    else create.mutate(input, done);
  };
  const saveError = create.error ?? update.error;
  return (
    <YStack gap={20} minWidth={0}>
      {!loaded && !isError && (
        <div className={surface.state}>
          <Text muted>{t('Đang tải kênh liên lạc…')}</Text>
        </div>
      )}
      {isError && (
        <>
          <ToastNotice
            action={{ label: t('Thử lại'), onPress: () => void (query.data ? fetchNextPage() : query.refetch()) }}
            eventKey={query.error}
          >
            {t('Không tải được kênh liên lạc.')}
          </ToastNotice>
          <LoadFailedState
            message={t('Chưa tải được kênh liên lạc.')}
            onRetry={() => void (query.data ? fetchNextPage() : query.refetch())}
          />
        </>
      )}
      {loaded && !isError && (
        <>
          <div className={surface.miniStats}>
            <StatCard
              compact
              index={0}
              tone="info"
              icon={<MessageSquareText size={18} />}
              label={t('Tổng kênh')}
              value={channels.length}
            />
            <StatCard
              compact
              index={1}
              tone="success"
              icon={<CheckCircle size={18} />}
              label={t('Đang hoạt động')}
              value={activeCount}
            />
            <StatCard
              compact
              index={2}
              tone="neutral"
              icon={<Mic size={18} />}
              label={t('Đang mở đàm thoại')}
              value={voiceCount}
            />
            {messageTotal !== undefined && (
              <StatCard
                compact
                index={3}
                tone="info"
                icon={<Send size={18} />}
                label={t('Tin nhắn')}
                value={messageTotal}
              />
            )}
          </div>
          <section className={surface.list} aria-label={t('Danh sách kênh')}>
            <div data-console-toolbar="true" className={surface.toolbarRow}>
              <label className={`${surface.search} ${surface.searchWide}`}>
                <Search size={18} color="$muted" />
                <Input
                  appearance="embedded"
                  aria-label={t('Tìm theo tên hoặc mô tả kênh')}
                  placeholder={t('Tìm theo tên hoặc mô tả kênh')}
                  value={search}
                  onChangeText={setSearch}
                />
              </label>
              <div data-console-toolbar="true" className={surface.toolbarActions}>
                {canManage && (
                  <Button onPress={() => begin(() => setEditing(null))}>
                    <Plus size={16} color="$primaryForeground" />
                    {t('Thêm kênh')}
                  </Button>
                )}
              </div>
            </div>
            {channels.length === 0 ? (
              <div className={surface.state}>
                <Text fontWeight="700" fontSize={16}>
                  {t('Chưa có kênh nào')}
                </Text>
                {canManage && (
                  <Text muted textAlign="center">
                    {t('Tạo kênh để nhân viên nhắn tin và đàm thoại theo bộ phận, ví dụ Lễ tân hoặc Buồng phòng.')}
                  </Text>
                )}
              </div>
            ) : (
              <div className={surface.tableFlat}>
                <DataTable
                  fit
                  appearance="flat"
                  label={t('Danh sách kênh')}
                  rows={paging.rows}
                  rowKey={(channel) => channel.id}
                  columns={[
                    {
                      key: 'name',
                      title: t('Kênh'),
                      width: 360,
                      render: (channel) => (
                        <YStack gap={2} minWidth={0}>
                          <Text fontWeight="600" fontSize={14} numberOfLines={1}>
                            {channel.name}
                          </Text>
                          {channel.description && (
                            <Text muted fontSize={12} numberOfLines={1}>
                              {channel.description}
                            </Text>
                          )}
                        </YStack>
                      ),
                    },
                    {
                      key: 'order',
                      title: t('Thứ tự'),
                      width: 90,
                      align: 'right',
                      render: (channel) => <Text fontSize={14}>{channel.sortOrder}</Text>,
                    },
                    {
                      key: 'voice',
                      title: t('Đàm thoại'),
                      width: 160,
                      // Only an open call is news; a quiet channel reads as plain text, not a disabled-looking chip.
                      render: (channel) =>
                        channel.voiceOpen ? (
                          <StatusPill compact tone="info">
                            {t('Đang mở')}
                          </StatusPill>
                        ) : (
                          <Text muted fontSize={14}>
                            {t('Không có cuộc gọi')}
                          </Text>
                        ),
                    },
                    ...(messageTotal === undefined
                      ? []
                      : [
                          {
                            key: 'messages',
                            title: t('Tin nhắn'),
                            width: 200,
                            render: (channel: Channel) =>
                              channel.lastMessageAt ? (
                                <YStack gap={2} minWidth={0}>
                                  <Text fontSize={14}>{t('{0} tin nhắn', channel.messageCount ?? 0)}</Text>
                                  <Text muted fontSize={12} numberOfLines={1}>
                                    {t('Gần nhất {0}', formatDateTime(channel.lastMessageAt, intl, timeZone))}
                                  </Text>
                                </YStack>
                              ) : (
                                <Text muted fontSize={14}>
                                  {t('Chưa có tin nhắn')}
                                </Text>
                              ),
                          },
                        ]),
                    {
                      key: 'status',
                      title: t('Trạng thái'),
                      width: 160,
                      render: (channel) => (
                        <StatusPill compact tone={channel.active ? 'success' : 'neutral'}>
                          {channel.active ? t('Đang hoạt động') : t('Đã lưu trữ')}
                        </StatusPill>
                      ),
                    },
                    {
                      key: 'actions',
                      title: t('Thao tác'),
                      width: 120,
                      align: 'right',
                      render: (channel) =>
                        channel.active && canManage ? (
                          <span className={surface.rowMenu}>
                            <CardActionsMenu
                              label={t('Thao tác cho {0}', channel.name)}
                              width={200}
                              options={[
                                { label: t('Sửa kênh'), onSelect: () => begin(() => setEditing(channel)) },
                                {
                                  label: t('Lưu trữ kênh'),
                                  destructive: true,
                                  separatorBefore: true,
                                  onSelect: () => begin(() => setArchiving(channel)),
                                },
                              ]}
                            />
                          </span>
                        ) : null,
                    },
                  ]}
                />
              </div>
            )}
            {channels.length > 0 && (
              <div data-console-toolbar="true" className={surface.footer}>
                <span>
                  {needle
                    ? t('{0} kết quả trong tổng số {1} kênh', visible.length, channels.length)
                    : t('{0} kênh', channels.length)}
                </span>
                {needle && (
                  <Button intent="link" onPress={() => setSearch('')}>
                    {t('Xóa tìm kiếm')}
                  </Button>
                )}
                <Pagination
                  page={paging.page}
                  total={paging.total}
                  size={paging.size}
                  onPage={paging.setPage}
                  label={t('Phân trang kênh')}
                />
              </div>
            )}
          </section>
        </>
      )}
      {canManage && editing !== undefined && (
        <ChannelEditor
          key={editing?.id ?? 'new'}
          channel={editing}
          nextSortOrder={nextSortOrder}
          busy={create.isPending || update.isPending}
          error={saveError ? message(requestError(saveError)) : undefined}
          onClose={closeEditor}
          onSave={save}
        />
      )}
      {canManage && archiving && (
        <DesktopOverlay
          mode="dialog"
          title={t('Lưu trữ kênh {0}?', archiving.name)}
          onClose={() => {
            if (!archive.isPending) setArchiving(undefined);
          }}
          footer={
            <>
              <Button intent="outline" disabled={archive.isPending} onPress={() => setArchiving(undefined)}>
                {t('Hủy')}
              </Button>
              <Button
                intent="danger"
                disabled={archive.isPending}
                onPress={() => archive.mutate(undefined, { onSuccess: () => setArchiving(undefined) })}
              >
                {archive.isPending ? t('Đang xử lý…') : t('Lưu trữ')}
              </Button>
            </>
          }
        >
          <Text>
            {t(
              'Kênh sẽ đóng đàm thoại và không nhận tin nhắn mới. Tin nhắn cũ được giữ nguyên. Không thể mở lại kênh đã lưu trữ.',
            )}
          </Text>
          {archive.error && (
            <ToastNotice tone="error" eventKey={archive.error}>
              {message(requestError(archive.error))}
            </ToastNotice>
          )}
        </DesktopOverlay>
      )}
    </YStack>
  );
}
