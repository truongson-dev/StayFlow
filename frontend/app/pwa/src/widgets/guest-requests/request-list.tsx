import { useLayoutEffect, useRef, useState, type ComponentRef, type Ref } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  LoadFailedState,
  ToastNotice,
  Button,
  ContentActionCard,
  ChevronRight,
  SoftPagination,
  History,
  Plus,
  UnderlineChoice,
  Spinner,
  Text,
  XStack,
  YStack,
} from '@di/ui';
import { ServiceStateIllustration } from '@di/ui/service-state.web';
import { guestOrderCollectionQueryOptions, guestOrderOfTask } from '@repo/entities/guest-minimart';
import { taskCollectionQueryOptions, isTaskTerminal } from '@repo/entities/task';
import { formatTime, useGuestText } from '@/shared/lib';
import { useElementSize } from '@/shared/platform';
import { categoryLabel, statusLabel } from './labels';
import { categoryIcons } from './category-presentation';
import { requestSummary } from './request-summary';
import type { GuestRequestDependencies } from './types';

export function RequestList({
  dependencies,
  onOpen,
  onCreate,
  compact = false,
  active = true,
  headingLevel = 1,
  unreadTasks = {},
}: {
  dependencies: GuestRequestDependencies;
  onOpen: (id: string) => void;
  onCreate?: () => void;
  compact?: boolean;
  active?: boolean;
  headingLevel?: 1 | 2;
  unreadTasks?: Readonly<Record<string, number>>;
}) {
  const { t, locale, message } = useGuestText();
  const tasks = useQuery({ ...taskCollectionQueryOptions(dependencies), refetchInterval: 15000 });
  // Shares the minimart's cache: an order's request is told from the order itself.
  const orders = useQuery({ ...guestOrderCollectionQueryOptions(dependencies), refetchInterval: 15000 });
  const [tab, setTab] = useState<'current' | 'history'>('current');
  const [page, setPage] = useState(0);
  const body = useElementSize();
  const rowsElement = useRef<HTMLElement | null>(null);
  const pager = useElementSize();
  const [rowGeometry, setRowGeometry] = useState({ width: -1, height: 104, gap: 8 });
  const taskRows = (tasks.data ?? [])
    .filter((task) => (compact && tab === 'current') || isTaskTerminal(task) === (tab === 'history'))
    .map((task) => ({ kind: 'task' as const, id: task.id, createdAt: task.createdAt, task }));
  const filtered = taskRows.sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || a.id.localeCompare(b.id),
  );
  const rowHeight = rowGeometry.width === body.width ? rowGeometry.height : 104;
  const rowGap = rowGeometry.gap;
  const withoutPager = Math.max(1, Math.floor((body.height + rowGap) / (rowHeight + rowGap)));
  const needsPager = filtered.length > withoutPager;
  const pageSize = Math.max(
    1,
    Math.floor((body.height - (needsPager ? (pager.height || 44) + rowGap : 0) + rowGap) / (rowHeight + rowGap)),
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const visible = filtered.slice(currentPage * pageSize, (currentPage + 1) * pageSize);

  const visibleKey = visible.map((entry) => entry.id).join('|');
  useLayoutEffect(() => {
    const element = rowsElement.current;
    if (!element) return;
    const cards = Array.from(element.children).filter((child) => child.hasAttribute('data-testid'));
    if (!cards.length) return;
    const measure = () => {
      const height = Math.ceil(Math.max(...cards.map((card) => card.getBoundingClientRect().height)));
      const gap = Number.parseFloat(getComputedStyle(element).rowGap) || 0;
      if (!height) return;
      setRowGeometry((previous) => {
        const largest = previous.width === body.width ? Math.max(previous.height, height) : height;
        return previous.width === body.width && previous.height === largest && previous.gap === gap
          ? previous
          : { width: body.width, height: largest, gap };
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    cards.forEach((card) => observer.observe(card));
    return () => observer.disconnect();
  }, [body.width, visibleKey]);

  return (
    <YStack flex={1} minHeight={0} role="region" gap="$sm">
      <XStack alignItems="center" justifyContent="space-between" gap="$sm" flexShrink={0}>
        <Text
          flex={1}
          minWidth={0}
          role="heading"
          aria-level={headingLevel}
          variant={compact ? 'subtitle' : 'hero'}
          fontWeight="700"
        >
          {t(tab === 'history' ? 'Lịch sử yêu cầu' : 'Yêu cầu của bạn')}
        </Text>
        <XStack gap={8} alignItems="center">
          <Button
            borderRadius={16}
            intent="secondary"
            iconOnly
            aria-label={t(tab === 'history' ? 'Yêu cầu của bạn' : 'Lịch sử yêu cầu')}
            icon={History}
            onPress={() => {
              setTab(tab === 'history' ? 'current' : 'history');
              setPage(0);
              void tasks.refetch();
            }}
          />
          {onCreate && (
            <Button iconOnly icon={Plus} aria-label={t('Gọi dịch vụ')} borderRadius={16} onPress={onCreate} />
          )}
        </XStack>
      </XStack>
      {!compact && (
        <UnderlineChoice
          label={t('Danh sách yêu cầu')}
          value={tab}
          options={[
            { value: 'current', label: t('Đang xử lý') },
            { value: 'history', label: t('Lịch sử') },
          ]}
          onValueChange={(value) => {
            setTab(value);
            setPage(0);
          }}
        />
      )}
      {tasks.isPending && <Spinner aria-label={t('Đang tải yêu cầu')} />}
      {active && tasks.isError && (
        <>
          {tasks.data && (
            <ToastNotice
              tone="error"
              eventKey={tasks.error}
              action={{ label: t('Thử lại'), onPress: () => void tasks.refetch() }}
            >
              {t('Chưa tải được yêu cầu.')}
            </ToastNotice>
          )}
          {!tasks.data && (
            <LoadFailedState message={t('Chưa tải được yêu cầu.')} onRetry={() => void tasks.refetch()} />
          )}
        </>
      )}
      <YStack ref={body.ref as unknown as Ref<ComponentRef<typeof YStack>>} flex={1} minHeight={0} gap="$sm">
        <YStack
          ref={rowsElement as unknown as Ref<ComponentRef<typeof YStack>>}
          flex={1}
          minHeight={0}
          gap="$sm"
          data-testid="service-request-rows"
        >
          {!tasks.isPending && !tasks.isError && visible.length === 0 && (
            <YStack flex={1} minHeight={0} gap="$sm" alignItems="center" justifyContent="center">
              {body.height >= 220 ? (
                <ServiceStateIllustration kind="request" compact />
              ) : (
                <History size={32} color="$actionTextThemed" aria-hidden />
              )}
              <Text fontWeight="600" textAlign="center">
                {compact && tab === 'current'
                  ? t('Bạn chưa gửi yêu cầu nào.')
                  : tab === 'current'
                    ? t('Chưa có yêu cầu đang xử lý')
                    : t('Chưa có lịch sử yêu cầu')}
              </Text>
              <Text muted fontSize={14} lineHeight={20} textAlign="center">
                {t('Các yêu cầu của lượt lưu trú này sẽ hiển thị tại đây.')}
              </Text>
            </YStack>
          )}
          {visible.map((entry) => {
            const task = entry.task;
            const Icon = categoryIcons[task.category];
            const [headline] = requestSummary(task, guestOrderOfTask(orders.data, task.id), message, locale);
            return (
              <ContentActionCard
                key={task.id}
                testID={`request-${task.id}`}
                accessibilityLabel={t('Xem chi tiết: {0}', t(categoryLabel(task.category)))}
                density="compact"
                onPress={() => onOpen(task.id)}
              >
                <YStack
                  width={32}
                  height={32}
                  flexShrink={0}
                  alignItems="center"
                  justifyContent="center"
                  backgroundColor="$subtle"
                  borderRadius="$radius.surface"
                  aria-hidden
                >
                  <Icon size={20} color={task.category === 'emergency' ? '$mobileDanger' : '$actionTextThemed'} />
                </YStack>
                <YStack flex={1} minWidth={0} gap={2}>
                  <Text fontSize={14} lineHeight={20} fontWeight="700" textAlign="left" numberOfLines={1}>
                    {t(categoryLabel(task.category))}
                  </Text>
                  <Text fontSize={14} lineHeight={20} textAlign="left" muted numberOfLines={1}>
                    {headline}
                  </Text>
                  <XStack gap={4} flexWrap="wrap" alignItems="center">
                    <Text fontSize={12} lineHeight={16} color="$actionTextThemed">
                      {t(statusLabel(task.status))}
                    </Text>
                    <Text fontSize={12} lineHeight={16} muted>
                      {formatTime(task.createdAt, locale)}
                    </Text>
                  </XStack>
                </YStack>
                <YStack alignSelf="center">
                  {(unreadTasks[task.id] ?? 0) > 0 && (
                    <Text
                      color="$actionDangerTextThemed"
                      fontWeight="700"
                      aria-label={t('Tin nhắn mới: {0}', unreadTasks[task.id])}
                    >
                      {unreadTasks[task.id]}
                    </Text>
                  )}
                  <ChevronRight size={20} color="$muted" aria-hidden />
                </YStack>
              </ContentActionCard>
            );
          })}
        </YStack>
        {needsPager && (
          <YStack ref={pager.ref as unknown as Ref<ComponentRef<typeof YStack>>} flexShrink={0}>
            <SoftPagination
              presentation="icons"
              previousLabel={t('Trang trước')}
              nextLabel={t('Trang sau')}
              pageLabel={`${currentPage + 1} / ${pageCount}`}
              previousDisabled={currentPage === 0}
              nextDisabled={currentPage + 1 >= pageCount}
              onPrevious={() => setPage(currentPage - 1)}
              onNext={() => setPage(currentPage + 1)}
            />
          </YStack>
        )}
      </YStack>
    </YStack>
  );
}
