import { Pagination } from '@di/ui/pager.native';
import { SupportChat } from './support-chat';
import { useCallback, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ToastNotice,
  Button,
  LoadFailedState,
  LoadingSkeleton,
  Stack,
  Text,
  XStack,
  ContentActionCard,
  StatusPill,
  EmptyState,
  Headphones,
} from '@di/ui';
import { ContentDialog } from '@di/ui/option-dialog.native';
import { supportCategoryLabels, supportStatusLabels, ticketsQueryOptions } from '@repo/entities/support';
import type { SupportDependencies } from '@repo/features/manage-support-ticket';
import { mobileDarkCardFrame, useMobileText } from '../../../shared/lib';
import { SupportComposer } from './support-composer';
export function SupportPage({
  dependencies: d,
  onClose,
  actorId,
  actorType,
  baseUrl,
  headers,
}: {
  dependencies: SupportDependencies;
  onClose(): void;
  actorId: string;
  actorType: string;
  baseUrl: string;
  headers: Record<string, string>;
}) {
  const { t, message, errorText } = useMobileText();
  const [view, setView] = useState<'list' | 'create' | 'detail'>('list');
  const [id, setId] = useState('');
  const [page, setPage] = useState(0);
  const state = useRef({ dirty: false, busy: false });
  const onState = useCallback((dirty: boolean, busy: boolean) => {
    state.current = { dirty, busy };
  }, []);
  const [discard, setDiscard] = useState(false);
  const pendingExit = useRef<() => void>(() => undefined);
  function navigate(action: () => void) {
    if (state.current.busy) return;
    if (state.current.dirty) {
      pendingExit.current = action;
      setDiscard(true);
    } else action();
  }
  const list = useQuery({
    ...ticketsQueryOptions(d.client, d.sessionScope, d.accommodationId, page),
    enabled: view === 'list',
  });
  const query = list;
  const back = () => {
    state.current = { dirty: false, busy: false };
    setView('list');
  };
  if (view === 'detail')
    return (
      <SupportChat
        d={d}
        id={id}
        actorId={actorId}
        actorType={actorType}
        baseUrl={baseUrl}
        headers={headers}
        onBack={() => navigate(back)}
        onState={onState}
        discard={
          discard && (
            <ContentDialog title={t('Bỏ nội dung chưa gửi?')} onClose={() => setDiscard(false)}>
              <Button intent="outline" onPress={() => setDiscard(false)}>
                {t('Tiếp tục chỉnh sửa')}
              </Button>
              <Button
                intent="danger"
                onPress={() => {
                  state.current = { dirty: false, busy: false };
                  setDiscard(false);
                  pendingExit.current();
                }}
              >
                {t('Bỏ thay đổi')}
              </Button>
            </ContentDialog>
          )
        }
      />
    );
  return (
    <ContentDialog
      scrollResetKey={`${view}:${page}`}
      title={view === 'list' ? t('Yêu cầu hỗ trợ') : t('Tạo yêu cầu hỗ trợ')}
      footer={
        view === 'list' ? <Button onPress={() => setView('create')}>{t('Tạo yêu cầu hỗ trợ')}</Button> : undefined
      }
      onClose={() => navigate(onClose)}
    >
      {discard && (
        <Stack gap={8}>
          <Text>{t('Bỏ nội dung chưa gửi?')}</Text>
          <Button intent="outline" onPress={() => setDiscard(false)}>
            {t('Tiếp tục chỉnh sửa')}
          </Button>
          <Button
            intent="danger"
            onPress={() => {
              state.current = { dirty: false, busy: false };
              setDiscard(false);
              pendingExit.current();
            }}
          >
            {t('Bỏ thay đổi')}
          </Button>
        </Stack>
      )}
      {view !== 'list' && (
        <Button intent="ghost" alignSelf="flex-start" onPress={() => navigate(back)}>
          {t('Quay lại danh sách')}
        </Button>
      )}
      {view === 'list' && (
        <>
          <Text fontWeight="600">{t('Yêu cầu của khách sạn')}</Text>
          {list.data?.items.length === 0 && (
            <EmptyState icon={<Headphones size={28} color="$primary" />} message={t('Chưa có yêu cầu hỗ trợ.')} />
          )}
          {list.data?.items.map((item) => (
            <Stack
              key={item.id}
              padding={12}
              borderRadius={12}
              borderWidth={1}
              borderColor="$operationsBorderThemed"
              backgroundColor="$surfaceWhiteThemed"
              $theme-dark={mobileDarkCardFrame}
            >
              <ContentActionCard
                appearance="plain"
                accessibilityLabel={`${item.code}: ${item.content}`}
                onPress={() => {
                  setId(item.id);
                  setView('detail');
                }}
              >
                <Stack flex={1} minWidth={0} gap={4}>
                  <XStack justifyContent="space-between" gap={8}>
                    <Text fontSize={12}>{message(supportCategoryLabels[item.category])}</Text>
                    <StatusPill
                      compact
                      tone={item.status === 'COMPLETED' ? 'success' : item.status === 'ACCEPTED' ? 'warning' : 'info'}
                    >
                      {message(supportStatusLabels[item.status])}
                    </StatusPill>
                  </XStack>
                  <Text fontSize={14} lineHeight={20} textAlign="left" numberOfLines={2}>
                    {item.content}
                  </Text>
                  <Text fontSize={12} color="$muted">
                    {item.code}
                  </Text>
                </Stack>
              </ContentActionCard>
            </Stack>
          ))}
          {list.data && (
            <Stack paddingBottom={48}>
              <Pagination page={page} hasNext={list.data.hasNext} disabled={list.isFetching} onPage={setPage} />
            </Stack>
          )}
        </>
      )}
      {view !== 'create' && query.isPending && <LoadingSkeleton />}
      {view !== 'create' && query.isError && (
        <ToastNotice
          tone="error"
          eventKey={query.error}
          action={{ label: t('Thử lại'), onPress: () => void query.refetch() }}
        >
          {errorText(query.error)}
        </ToastNotice>
      )}
      {view !== 'create' && query.isError && !query.data && (
        <LoadFailedState message={t('Chưa tải được yêu cầu hỗ trợ.')} onRetry={() => void query.refetch()} />
      )}
      {view === 'create' && (
        <SupportComposer
          d={d}
          onState={onState}
          onSent={(ticketId) => {
            setId(ticketId);
            setView('detail');
          }}
        />
      )}
    </ContentDialog>
  );
}
