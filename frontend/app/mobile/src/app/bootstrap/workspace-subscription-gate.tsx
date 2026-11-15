import { SubscriptionGateDialog } from '@di/ui';
import type { Identity } from '@repo/entities/session';
import { accommodationConfig } from '../config';
import { canSwitchOwnerAccommodation } from './owner-accommodation';
import type { useSubscriptionGate } from './use-subscription-gate';
import type { useWorkspaceAccount } from './use-workspace-account';
import type { useWorkspaceSignOut } from './use-workspace-sign-out';
import type { WorkspaceText } from './workspace-context';

type SubscriptionGate = ReturnType<typeof useSubscriptionGate>;

/** The blocking plan dialog: choose a plan (Owner, not on iOS), switch to another owned hotel, or sign out. */
export function WorkspaceSubscriptionGate({
  gate,
  choosePlan,
  settingsSignOut,
  identity,
  ownedAccommodations,
  onSwitchAccommodation,
  text: { t, errorText },
}: {
  gate: NonNullable<SubscriptionGate['gate']>;
  choosePlan: SubscriptionGate['choosePlan'];
  settingsSignOut: ReturnType<typeof useWorkspaceSignOut>['settingsSignOut'];
  identity: Identity | undefined;
  ownedAccommodations: ReturnType<typeof useWorkspaceAccount>['ownedAccommodations'];
  onSwitchAccommodation: () => void;
  text: WorkspaceText;
}) {
  return (
    <SubscriptionGateDialog
      title={t(gate.title)}
      body={t(gate.body)}
      hint={gate.hint ? t(gate.hint) : undefined}
      chooseLabel={t('Chọn gói')}
      switchLabel={t('Đổi cơ sở')}
      signOutLabel={t('Đăng xuất')}
      busy={settingsSignOut.isPending || choosePlan.isPending}
      onChoose={gate.canChoosePlan ? () => choosePlan.mutate() : undefined}
      onSwitch={
        identity?.type === 'OWNER' &&
        canSwitchOwnerAccommodation(ownedAccommodations, identity.id, accommodationConfig.id)
          ? onSwitchAccommodation
          : undefined
      }
      onSignOut={() => settingsSignOut.mutate()}
      error={
        settingsSignOut.isError || choosePlan.isError ? errorText(settingsSignOut.error ?? choosePlan.error) : undefined
      }
      errorEvent={settingsSignOut.error ?? choosePlan.error}
    />
  );
}
