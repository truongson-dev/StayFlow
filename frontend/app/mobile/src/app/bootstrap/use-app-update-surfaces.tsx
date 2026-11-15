import { useState, useSyncExternalStore } from 'react';
import { AppUpdateBanner, AppUpdateCard, AppUpdateFooter, appUpdateStatus } from '../../shared/mobile-ui';
import type { AppUpdateController } from '@repo/features/monitor-app-update';
import { AppUpdateSheet } from '../../widgets/app-update-sheet';
import { useMobileText } from '../../shared/lib';
import { appVersion } from '../../shared/platform';
import { appUpdateCopy, appUpdateStep } from './app-update-flow';

/**
 * The update surfaces of one screen, all driven by the runtime's update monitor: the Home banner (closed per release),
 * the Settings card, the sign-in footer and the Play download/restart sheet. Render `sheet` once per screen.
 */
export function useAppUpdateSurfaces(updates: AppUpdateController) {
  const { t } = useMobileText();
  const state = useSyncExternalStore(updates.subscribe, updates.getSnapshot);
  // The sheet follows a Play update only after the user asked for it, and "Để sau" hides it again.
  const [following, setFollowing] = useState(false);
  const notice = state.notice;
  const status = appUpdateStatus(state);
  const copy = notice ? appUpdateCopy(notice, state.progress) : null;
  const request = () => {
    if (!notice) return;
    const step = appUpdateStep(notice.action);
    updates.clearError();
    if (step.follow) setFollowing(true);
    if (step.apply) void updates.apply();
  };
  const check = () => void updates.check({ manual: true });
  const version = state.installed?.version || appVersion;
  const phase = notice?.action === 'restart' ? 'restart' : notice?.action === 'downloading' ? 'downloading' : null;
  return {
    /** A newer build is known: the Settings tab shows its dot. */
    available: Boolean(notice),
    banner:
      notice && copy && state.dismissed !== notice.id ? (
        <AppUpdateBanner
          title={t(copy.title.key, copy.title.value)}
          actionLabel={t(copy.banner)}
          busy={state.applying}
          error={state.error}
          onAction={request}
          onDismiss={updates.dismiss}
        />
      ) : null,
    card: (
      <AppUpdateCard
        grouped
        version={version}
        build={state.installed?.build}
        status={status}
        update={notice ?? undefined}
        actionLabel={copy ? t(copy.card) : ''}
        busy={state.applying}
        error={state.error}
        onApply={request}
        onCheck={check}
      />
    ),
    footer: (
      <AppUpdateFooter
        version={version}
        status={status}
        update={notice ?? undefined}
        onCheck={check}
        onApply={request}
      />
    ),
    sheet:
      following && phase ? (
        <AppUpdateSheet
          phase={phase}
          version={notice?.version}
          progress={state.progress}
          busy={state.applying}
          error={state.error}
          onRestart={() => {
            updates.clearError();
            void updates.apply();
          }}
          onClose={() => setFollowing(false)}
        />
      ) : null,
  };
}
