import { Button, XStack } from '@di/ui';
import { CardActionsMenu } from '@di/ui/desktop.web';
import type { TrialRequest } from '@repo/entities/trial-request';
import {
  canClaimTrialRequest,
  canCompleteTrialRequest,
  canCancelTrialRequest,
  canReleaseTrialRequest,
  type TrialRequestActor,
  type TrialRequestAction,
} from '@repo/features/manage-trial-request';
import { useConsoleText } from '@/shared/i18n';
export function TrialRequestActions({
  request: r,
  actor,
  busy,
  run,
  onCancel,
}: {
  request: TrialRequest;
  actor: TrialRequestActor;
  busy: boolean;
  run(action: TrialRequestAction): void;
  onCancel(r: TrialRequest): void;
}) {
  const { t } = useConsoleText();
  const options = [
    ...(canCompleteTrialRequest(actor, r)
      ? [{ label: t('Hoàn thành'), onSelect: () => run({ kind: 'status', id: r.id, status: 'COMPLETED' }) }]
      : []),
    ...(canReleaseTrialRequest(actor, r)
      ? [{ label: t('Trả lại'), onSelect: () => run({ kind: 'release', id: r.id }) }]
      : []),
    ...(canCancelTrialRequest(actor, r)
      ? [{ label: t('Hủy đăng ký'), destructive: true, onSelect: () => onCancel(r) }]
      : []),
  ];
  return (
    <XStack gap={8} justifyContent="flex-end" alignItems="center">
      {canClaimTrialRequest(actor, r) && (
        <Button compactAction disabled={busy} onPress={() => run({ kind: 'claim', id: r.id })}>
          {t('Nhận')}
        </Button>
      )}
      {options.length > 0 && (
        <CardActionsMenu
          label={t('Thao tác cho {0}', r.fullName)}
          options={options.map((o) => ({
            ...o,
            onSelect: () => {
              if (!busy) o.onSelect();
            },
          }))}
        />
      )}
    </XStack>
  );
}
