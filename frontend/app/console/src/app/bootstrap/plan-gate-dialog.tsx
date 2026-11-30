import { SubscriptionGateDialog } from '@di/ui';
import type { subscriptionGate } from '@repo/entities/access';
import { useConsoleText } from '@/shared/i18n';
import type { SignOut } from './use-sign-out';

/**
 * A hotel without a usable plan blocks the workspace: an Owner may go choose a plan for that hotel, anyone may sign
 * out.
 */
export function PlanGateDialog({
  gate,
  accommodationId,
  signOut,
  onNavigate,
}: {
  gate: NonNullable<ReturnType<typeof subscriptionGate>>;
  accommodationId: string;
  signOut: SignOut;
  onNavigate: (path: string) => void;
}) {
  const { t, message } = useConsoleText();
  const { logout } = signOut;
  return (
    <SubscriptionGateDialog
      title={t(gate.title)}
      body={t(gate.body)}
      chooseLabel={t('Chọn gói')}
      signOutLabel={t('Đăng xuất')}
      busy={logout.isPending}
      onChoose={
        gate.canChoosePlan
          ? () => onNavigate(`/owner/subscriptions?accommodationId=${encodeURIComponent(accommodationId)}`)
          : undefined
      }
      onSignOut={() => logout.mutate()}
      error={logout.isError ? message({ key: 'Chưa thể đăng xuất. Vui lòng thử lại.' }) : undefined}
      errorEvent={logout.error}
    />
  );
}
