import { useState, useSyncExternalStore } from 'react';
import { AppUpdateBanner, AppUpdateCard, AppUpdateFooter, appUpdateStatus } from '@di/ui';
import { ExtensionUpdateGuide } from '@/widgets/extension-update-guide';
import { translateUi } from '@/shared/lib';
import { getAppVersion } from '@/shared/platform';
import type { AppUpdateNotice } from '@repo/entities/app-update';
import { useAppRuntime } from '../providers';
import { extensionReleaseBuild } from './release-build';

/** The press for each notice: an unpacked install opens the zip guide, a store install asks Chrome or reloads. */
function actionLabel(action: AppUpdateNotice['action']) {
  if (action === 'guide') return translateUi('Hướng dẫn cập nhật');
  if (action === 'reload') return translateUi('Tải lại để dùng bản mới');
  return translateUi('Cập nhật');
}

/**
 * The update surfaces of one extension screen, all driven by the runtime's update monitor: the banner above the
 * content (closed per release), the Settings card, the sign-in footer and the 3-step guide. Render `guide` once.
 */
export function useAppUpdateSurfaces() {
  const { updates } = useAppRuntime();
  const state = useSyncExternalStore(updates.subscribe, updates.getSnapshot);
  const [guideOpen, setGuideOpen] = useState(false);
  // The release Chrome was asked for: until its download turns the notice into "reload", say it is on its way.
  const [asked, setAsked] = useState<string | null>(null);
  const notice = state.notice;
  const status = appUpdateStatus(state);
  const request = () => {
    if (!notice) return;
    updates.clearError();
    if (notice.action === 'guide') return setGuideOpen(true);
    if (notice.action === 'fetch') setAsked(notice.id);
    void updates.apply();
  };
  const hint =
    notice?.action === 'fetch' && asked === notice.id
      ? translateUi('Chrome đang tải bản mới, thử lại sau ít phút.')
      : undefined;
  const check = () => void updates.check({ manual: true });
  const version = state.installed?.version ?? getAppVersion();
  const update = notice
    ? { ...notice, build: extensionReleaseBuild({ version: notice.version ?? '', build: notice.build }) }
    : undefined;
  const label = notice ? actionLabel(notice.action) : '';
  return {
    banner:
      notice && state.dismissed !== notice.id ? (
        <AppUpdateBanner
          title={translateUi('Có bản extension mới {0}', notice.version ?? '')}
          actionLabel={label}
          busy={state.applying}
          error={notice.action === 'guide' ? null : state.error}
          hint={hint}
          onAction={request}
          onDismiss={updates.dismiss}
        />
      ) : null,
    card: (
      <AppUpdateCard
        version={version}
        build={extensionReleaseBuild(state.installed)}
        status={status}
        update={update}
        actionLabel={label}
        busy={state.applying}
        error={notice?.action === 'guide' ? null : state.error}
        hint={hint}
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
    guide:
      guideOpen && notice?.action === 'guide' ? (
        <ExtensionUpdateGuide
          version={notice.version}
          url={notice.url}
          busy={state.applying}
          error={state.error}
          onReload={() => {
            updates.clearError();
            void updates.apply();
          }}
          onClose={() => setGuideOpen(false)}
        />
      ) : null,
  };
}
