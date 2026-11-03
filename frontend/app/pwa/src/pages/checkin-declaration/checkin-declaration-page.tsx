import { useEffect, useState, useRef, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  LoadFailedState,
  ToastNotice,
  Button,
  Card,
  Spinner,
  Text,
  YStack,
  MobileTabBar,
  Clipboard,
  Users,
} from '@di/ui';
import { ContentDialog } from '@di/ui/option-dialog.web';
import { ownCheckinGroupQueryOptions, type CreatedCheckinGroup } from '@repo/entities/checkin-group';
import type { DeclareCheckinGroupDependencies } from '@repo/features/declare-checkin-group';
import type { HttpClient } from '@repo/shared/api';
import { CreateGroupForm, GroupOverview, SubmittedMembersPanel } from '@/widgets/checkin-declaration';
import { describeRequestError, useGuestText } from '@/shared/lib';

export type CheckinDeclarationState =
  | { status: 'invalid-link' }
  | { status: 'restoring' }
  | { status: 'none'; lost?: boolean; publicClient: HttpClient; accommodationId: string }
  | { status: 'active'; dependencies: DeclareCheckinGroupDependencies };

export function CheckinDeclarationPage({
  state,
  onCreated,
  onExpiry,
  onForget,
  welcomeTerms,
  canStart = false,
  onStartTerms = () => undefined,
}: {
  state: CheckinDeclarationState;
  onCreated: (created: CreatedCheckinGroup) => Promise<void>;
  onExpiry: (expiresAt: string) => void;
  onForget: () => Promise<void> | void;
  welcomeTerms?: ReactNode;
  canStart?: boolean;
  onStartTerms?: () => void;
}) {
  const { t } = useGuestText();
  if (state.status === 'none')
    return (
      <YStack flex={1} minHeight={0}>
        {state.lost && (
          <ToastNotice tone="warning">
            {t('Bản khai báo trước đó đã được dùng để nhận phòng hoặc đã hết hạn nên không mở lại được.')}
          </ToastNotice>
        )}
        <CreateGroupForm
          key={state.accommodationId}
          client={state.publicClient}
          accommodationId={state.accommodationId}
          onCreated={onCreated}
          welcomeTerms={welcomeTerms}
          canStart={canStart}
          onStartTerms={onStartTerms}
        />
      </YStack>
    );
  if (state.status === 'active')
    return <DeclaredGroup dependencies={state.dependencies} onExpiry={onExpiry} onForget={onForget} />;
  return (
    <YStack flex={1} minHeight={0} justifyContent="center">
      <YStack padding="$lg" gap="$lg">
        {state.status === 'invalid-link' && (
          <Card>
            <Card.Content>
              <Text fontWeight="600">{t('Liên kết khai báo không hợp lệ')}</Text>
              <Text muted>{t('Vui lòng mở lại liên kết khách sạn đã gửi cho bạn.')}</Text>
            </Card.Content>
          </Card>
        )}
        {state.status === 'restoring' && <Spinner aria-label={t('Đang mở bản khai báo')} />}
      </YStack>
    </YStack>
  );
}

function DeclaredGroup({
  dependencies,
  onExpiry,
  onForget,
}: {
  dependencies: DeclareCheckinGroupDependencies;
  onExpiry: (expiresAt: string) => void;
  onForget: () => Promise<void> | void;
}) {
  const { t, message } = useGuestText();
  const [confirmForget, setConfirmForget] = useState(false);
  const [forgetting, setForgetting] = useState(false);
  const [forgetError, setForgetError] = useState(false);
  const [tab, setTab] = useState<'checkin' | 'members'>('checkin');
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const group = useQuery(ownCheckinGroupQueryOptions(dependencies));
  const expiresAt = group.data?.expiresAt;
  useEffect(() => {
    if (expiresAt) onExpiry(expiresAt);
  }, [expiresAt, onExpiry]);
  const detail = group.isError ? describeRequestError(group.error) : null;
  const forgetAction = (
    <Button
      intent="outline"
      borderColor="$desktopDestructiveAction"
      color="$desktopDestructiveAction"
      onPress={() => {
        setForgetError(false);
        setConfirmForget(true);
      }}
    >
      {t('Xóa dữ liệu trên thiết bị này')}
    </Button>
  );

  return (
    <YStack flex={1} minHeight={0}>
      {group.isPending && <Spinner aria-label={t('Đang tải bản khai báo')} />}
      {group.isError && group.data && (
        <ToastNotice action={{ label: t('Thử lại'), onPress: () => void group.refetch() }} eventKey={group.error}>
          {detail ? message(detail) : t('Không tải được bản khai báo.')}
        </ToastNotice>
      )}
      {group.isError && !group.data && (
        <LoadFailedState message={t('Chưa tải được bản khai báo.')} onRetry={() => void group.refetch()} />
      )}
      <YStack
        id="submitted-panel-checkin"
        role="tabpanel"
        aria-labelledby="submitted-tab-checkin"
        flex={1}
        minHeight={0}
        display={tab === 'checkin' ? 'flex' : 'none'}
      >
        <YStack flex={1} minHeight={0} paddingHorizontal="$lg" paddingTop="$sm" paddingBottom="$xs" gap="$sm">
          {group.data ? (
            <GroupOverview group={group.data} accommodationId={dependencies.accommodationId} actions={forgetAction} />
          ) : (
            forgetAction
          )}
        </YStack>
      </YStack>
      <YStack
        id="submitted-panel-members"
        role="tabpanel"
        aria-labelledby="submitted-tab-members"
        flex={1}
        minHeight={0}
        display={tab === 'members' ? 'flex' : 'none'}
      >
        <YStack flex={1} minHeight={0} padding="$lg">
          {group.data && <SubmittedMembersPanel group={group.data} />}
        </YStack>
      </YStack>
      {confirmForget && (
        <ContentDialog
          title={t('Xóa bản khai báo khỏi thiết bị?')}
          closeLabel={t('Hủy')}
          closeDisabled={forgetting}
          closePlacement="header"
          onClose={() => {
            if (!forgetting) setConfirmForget(false);
          }}
        >
          <Text>{t('Bạn sẽ mất QR và quyền mở lại bản khai báo này trên thiết bị.')}</Text>
          <Text muted>{t('Bản ở khách sạn và ảnh QR đã lưu vẫn còn.')}</Text>
          {forgetError && <Text role="alert">{t('Chưa xóa được dữ liệu trên thiết bị. Vui lòng thử lại.')}</Text>}
          <Button
            intent="danger"
            disabled={forgetting}
            onPress={async () => {
              if (forgetting) return;
              setForgetting(true);
              setForgetError(false);
              try {
                await onForget();
                if (mounted.current) setConfirmForget(false);
              } catch {
                if (mounted.current) setForgetError(true);
              } finally {
                if (mounted.current) setForgetting(false);
              }
            }}
          >
            {t(forgetting ? 'Đang xóa…' : 'Xóa bản khai báo này')}
          </Button>
        </ContentDialog>
      )}
      <MobileTabBar
        label={t('Điều hướng khai báo')}
        value={tab}
        onValueChange={setTab}
        options={[
          {
            value: 'checkin',
            label: t('Check-in'),
            icon: Clipboard,
            id: 'submitted-tab-checkin',
            panelId: 'submitted-panel-checkin',
          },
          {
            value: 'members',
            label: t('Thành viên'),
            icon: Users,
            count: group.data?.people.length,
            id: 'submitted-tab-members',
            panelId: 'submitted-panel-members',
          },
        ]}
      />
    </YStack>
  );
}
