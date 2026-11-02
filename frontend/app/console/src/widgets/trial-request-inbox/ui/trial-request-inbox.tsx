import { ConsoleDataWorkspace as DataWorkspace } from '@/shared/ui';
import { ConsoleFilterFields } from '@/shared/ui';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQueryClient, useIsFetching } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import {
  trialRequestKeys,
  type TrialRequest,
  type TrialRequestStatus,
  type TrialRequestFilters,
} from '@repo/entities/trial-request';
import {
  manageTrialRequestMutationOptions,
  type TrialRequestAction,
  type TrialRequestActor,
} from '@repo/features/manage-trial-request';
import { Button, RefreshCw, Text, ToastNotice } from '@di/ui';
import { useConsoleText } from '@/shared/i18n';
import { requestError, useHotelToday } from '@/shared/lib';
import { trialStatusOrder, trialTimeRange } from '../model/time-filter';
import { useTrialPreferences } from '../model/use-trial-preferences';
import { CancelTrialRequestDialog } from './cancel-trial-request-dialog';
import { TrialTimeFilter } from './trial-time-filter';
import { TrialRequestList } from './trial-request-list';
import { TrialRequestKanban } from './trial-request-kanban';
import { TrialRequestActions } from './trial-request-actions';
import styles from './trial-request-board.module.css';
type Props = {
  client: HttpClient;
  sessionScope: string;
  getScope(): string | null;
  actor: TrialRequestActor;
  statuses: Record<TrialRequestStatus, string>;
  renderContext?: (request: TrialRequest) => ReactNode;
};
export function TrialRequestInbox(props: Props) {
  return <Inbox key={props.sessionScope + props.actor.id} {...props} />;
}
function Inbox({ client, sessionScope, getScope, actor, statuses, renderContext }: Props) {
  const { t, message } = useConsoleText();
  const agency = actor.type === 'AGENCY';
  const { preferences, save, ready } = useTrialPreferences(`${actor.type}:${actor.id}`, agency);
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const today = useHotelToday(timeZone);
  const queryClient = useQueryClient();
  const fetching = useIsFetching({ queryKey: trialRequestKeys.all(sessionScope) });
  const [cancelling, setCancelling] = useState<TrialRequest | null>(null);
  const action = useMutation(manageTrialRequestMutationOptions({ client, queryClient, sessionScope, getScope }));
  const actionLock = useRef(false);
  const run = (next: TrialRequestAction) => {
    if (actionLock.current || action.isPending) return;
    actionLock.current = true;
    setCancelling(null);
    action.mutate(next, {
      onSettled: () => {
        actionLock.current = false;
      },
    });
  };
  const renderActions = (request: TrialRequest) => (
    <TrialRequestActions request={request} actor={actor} busy={action.isPending} run={run} onCancel={setCancelling} />
  );
  const common = trialTimeRange(preferences.common, preferences.common, today, timeZone);
  const listFilters = { search: debounced || undefined, ...common };
  if (!ready) return <Text muted>{t('Đang tải…')}</Text>;
  return (
    <DataWorkspace
      label={t('Chế độ hiển thị')}
      value={agency ? preferences.view : 'list'}
      onValueChange={(view) => save({ ...preferences, view })}
      search={{
        label: t('Tìm đăng ký dùng thử'),
        placeholder: t('Tìm theo mã, tên, điện thoại, email'),
        value: search,
        onChange: setSearch,
      }}
      filters={
        agency ? (
          <ConsoleFilterFields>
            <div className={styles.common}>
              <TrialTimeFilter
                label={t('Thời gian chung')}
                value={preferences.common}
                onChange={(common) => save({ ...preferences, common })}
                today={today}
                timeZone={timeZone}
              />
            </div>
          </ConsoleFilterFields>
        ) : undefined
      }
      actions={
        <>
          <Button
            intent="ghost"
            className={styles.refresh}
            aria-label={t('Làm mới')}
            disabled={!!fetching}
            onPress={() => void queryClient.invalidateQueries({ queryKey: trialRequestKeys.all(sessionScope) })}
          >
            <RefreshCw size={16} color="$actionTextThemed" />
            <span className={styles.refreshLabel}>
              <Text fontSize={14}>{t('Làm mới')}</Text>
            </span>
          </Button>
        </>
      }
      views={[
        {
          value: 'list',
          kind: 'list',
          label: t('Danh sách'),
          keepMounted: true,
          render: (active) => (
            <TrialRequestList
              active={active}
              client={client}
              sessionScope={sessionScope}
              filters={listFilters}
              actorId={agency ? actor.id : ''}
              statuses={statuses}
              renderActions={renderActions}
              renderContext={renderContext}
            />
          ),
        },
        ...(agency
          ? [
              {
                value: 'kanban' as const,
                kind: 'kanban' as const,
                label: t('Kanban'),
                keepMounted: true,
                render: (active: boolean) => (
                  <TrialRequestKanban
                    active={active}
                    client={client}
                    sessionScope={sessionScope}
                    actor={actor}
                    busy={action.isPending || !!cancelling}
                    run={run}
                    onCancel={setCancelling}
                    renderActions={renderActions}
                    renderContext={renderContext}
                    filters={
                      Object.fromEntries(
                        trialStatusOrder.map((status) => [
                          status,
                          {
                            status,
                            search: debounced || undefined,
                            ...trialTimeRange(preferences.columns[status], preferences.common, today, timeZone),
                          },
                        ]),
                      ) as Record<TrialRequestStatus, TrialRequestFilters>
                    }
                    controls={(status) => (
                      <TrialTimeFilter
                        label={t('Thời gian {0}', t(statuses[status]))}
                        inherit
                        value={preferences.columns[status]}
                        onChange={(value) =>
                          save({ ...preferences, columns: { ...preferences.columns, [status]: value } })
                        }
                        today={today}
                        timeZone={timeZone}
                      />
                    )}
                  />
                ),
              },
            ]
          : []),
      ]}
    >
      {action.isError && (
        <ToastNotice eventKey={action.error} onDismiss={() => action.reset()}>
          {message(requestError(action.error))}
        </ToastNotice>
      )}
      {cancelling && (
        <CancelTrialRequestDialog
          request={cancelling}
          busy={action.isPending}
          onClose={() => {
            if (!action.isPending) setCancelling(null);
          }}
          onConfirm={(cancelReason, cancelNote) =>
            run({ kind: 'status', id: cancelling.id, status: 'CANCELLED', cancelReason, cancelNote })
          }
        />
      )}
    </DataWorkspace>
  );
}
