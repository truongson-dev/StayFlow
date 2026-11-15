import { useState } from 'react';
import { XStack, YStack } from '../primitives';
import { Button } from '@di/ui';
import { Text } from '@di/ui';
import { useUiText } from '@di/ui';
import { CheckCircle, CircleAlert, Download, FileDown, RefreshCw, X } from '../icons';

/**
 * What the update notice shows, one state at a time: `available` while a newer build is known (even if the latest
 * check failed), `failed` when the latest check could not read the policy, `checking` while it reads, `current` after a
 * successful read without a newer build, `idle` before the first check.
 */
export type AppUpdateStatus = 'idle' | 'checking' | 'current' | 'available' | 'failed';
export function appUpdateStatus(state: {
  notice: unknown;
  check: 'idle' | 'checking' | 'done' | 'failed';
}): AppUpdateStatus {
  if (state.notice) return 'available';
  return state.check === 'failed'
    ? 'failed'
    : state.check === 'checking'
      ? 'checking'
      : state.check === 'done'
        ? 'current'
        : 'idle';
}

/** `0.1.13 (bản dựng 1932)`; the build is left out when unknown. */
function useReleaseLabel() {
  const t = useUiText();
  return (version: string | undefined, build: string | undefined) =>
    [version, build ? t('(bản dựng {0})', build) : undefined].filter(Boolean).join(' ');
}

/** Compact version/build label for the constrained mobile Settings card: `v0.1.15 · #2611`. */
export function compactReleaseLabel(version: string | undefined, build: string | undefined) {
  const normalizedVersion = version ? `v${version.replace(/^v/i, '')}` : undefined;
  return [normalizedVersion, build ? `#${build}` : undefined].filter(Boolean).join(' · ');
}

function errorCopy(t: ReturnType<typeof useUiText>, error: 'busy' | 'failed' | null | undefined) {
  return error === 'busy'
    ? t('Hãy kết thúc thao tác đang chạy rồi thử lại.')
    : error
      ? t('Chưa thể cập nhật. Vui lòng thử lại.')
      : null;
}

/**
 * Slim, non-blocking bar above the content while a newer build exists. It never opens anything by itself and the user
 * closes it for this release only; the Settings card keeps offering the update.
 */
export function AppUpdateBanner({
  title,
  actionLabel,
  busy = false,
  error,
  hint,
  onAction,
  onDismiss,
}: {
  title: string;
  actionLabel: string;
  busy?: boolean;
  /** The last "Cập nhật" press failed or was refused while work was running. */
  error?: 'busy' | 'failed' | null;
  /** What happens next after a press that only starts the platform's own delivery, e.g. a store download. */
  hint?: string;
  onAction: () => void;
  onDismiss: () => void;
}) {
  const t = useUiText();
  const errorText = errorCopy(t, error);
  return (
    <XStack
      role="status"
      flexShrink={0}
      alignItems="center"
      gap={12}
      paddingLeft={16}
      paddingRight={4}
      paddingVertical={6}
      minHeight={56}
      borderRadius="$radius.surface"
      backgroundColor="$operationsInfoSurfaceThemed"
    >
      <Download size={20} color="$actionTextThemed" />
      <YStack flex={1} minWidth={0} gap={2}>
        <Text fontWeight="600" numberOfLines={2}>
          {title}
        </Text>
        {errorText ? (
          <Text variant="caption" color="$operationsDangerTextThemed" role="alert">
            {errorText}
          </Text>
        ) : (
          hint && (
            <Text variant="caption" color="$operationsTextMutedThemed">
              {hint}
            </Text>
          )
        )}
      </YStack>
      <Button compactAction disabled={busy} onPress={onAction}>
        {actionLabel}
      </Button>
      <Button intent="ghost" compactIcon aria-label={t('Ẩn thông báo cập nhật')} onPress={onDismiss}>
        <X size={20} />
      </Button>
    </XStack>
  );
}

/**
 * The persistent "Phiên bản & cập nhật" card of Settings: the running build, exactly one state, and an explicit check.
 * A failed check is said so ("Chưa kiểm tra được"), never shown as up to date.
 */
export function AppUpdateCard({
  version,
  build,
  status,
  update,
  actionLabel,
  busy = false,
  error,
  hint,
  grouped = false,
  onApply,
  onCheck,
}: {
  version?: string;
  build?: string;
  status: AppUpdateStatus;
  update?: { version?: string; build?: string; notes?: string };
  actionLabel: string;
  busy?: boolean;
  error?: 'busy' | 'failed' | null;
  /** See {@link AppUpdateBanner}. */
  hint?: string;
  /** Mobile Settings groups this status surface with the other large rounded setting groups. */
  grouped?: boolean;
  onApply: () => void;
  onCheck: () => void;
}) {
  const t = useUiText();
  const release = useReleaseLabel();
  const errorText = errorCopy(t, error);
  if (grouped) {
    const installedVersion = version?.replace(/^v/i, '');
    const installed = installedVersion ? t('Phiên bản: {0}', installedVersion) : undefined;
    return (
      <YStack
        role="region"
        aria-label={t('Phiên bản & cập nhật')}
        gap={12}
        padding={14}
        borderWidth={1}
        borderColor="$operationsCardBorderThemed"
        borderRadius={16}
        backgroundColor="$surfaceWhiteThemed"
      >
        <XStack gap={10} alignItems="center">
          <YStack width={36} height={36} flexShrink={0} alignItems="center" justifyContent="center">
            <FileDown size={20} color="$actionTextThemed" />
          </YStack>
          <YStack flex={1} minWidth={0} gap={3}>
            <XStack gap={8} alignItems="center" flexWrap="wrap">
              <Text fontSize={16} lineHeight={21} fontWeight="700" color="$operationsTextThemed">
                {installed || t('Phiên bản & cập nhật')}
              </Text>
              {status === 'current' && (
                <XStack gap={4} alignItems="center">
                  <CheckCircle size={15} color="$operationsSuccessTextThemed" />
                  <Text fontSize={12} lineHeight={16} fontWeight="600" color="$operationsSuccessTextThemed">
                    {t('Mới nhất')}
                  </Text>
                </XStack>
              )}
            </XStack>
            {status === 'checking' && (
              <Text fontSize={12} lineHeight={16} color="$operationsTextMutedThemed" role="status">
                {t('Đang kiểm tra cập nhật…')}
              </Text>
            )}
            {status === 'failed' && (
              <XStack gap={5} alignItems="center">
                <CircleAlert size={15} color="$operationsWarningTextThemed" />
                <Text fontSize={12} lineHeight={16} fontWeight="600" color="$operationsWarningTextThemed" role="alert">
                  {t('Chưa kiểm tra được')}
                </Text>
              </XStack>
            )}
          </YStack>
          {status !== 'available' && (
            <Button
              intent="outline"
              compactAction
              disabled={status === 'checking'}
              aria-label={status === 'failed' ? t('Thử lại') : t('Kiểm tra cập nhật')}
              onPress={onCheck}
            >
              <RefreshCw size={15} color="$actionTextThemed" />
              {status === 'failed' ? t('Thử lại') : t('Kiểm tra')}
            </Button>
          )}
        </XStack>
        {status === 'available' && update && (
          <YStack gap={8} padding={12} borderRadius={12} backgroundColor="$operationsInfoSurfaceThemed">
            <Text color="$actionTextThemed" fontWeight="700" fontSize={15} lineHeight={20}>
              {t('Có bản mới {0}', compactReleaseLabel(update.version, update.build))}
            </Text>
            {update.notes && <Text fontSize={13}>{update.notes}</Text>}
            <Button compactAction alignSelf="flex-start" disabled={busy} onPress={onApply}>
              {actionLabel}
            </Button>
            {hint && !errorText && (
              <Text fontSize={12} lineHeight={16} color="$operationsTextMutedThemed">
                {hint}
              </Text>
            )}
          </YStack>
        )}
        {errorText && (
          <Text fontSize={12} lineHeight={16} color="$operationsDangerTextThemed" role="alert">
            {errorText}
          </Text>
        )}
      </YStack>
    );
  }
  return (
    <YStack
      role="region"
      aria-label={t('Phiên bản & cập nhật')}
      gap={12}
      padding={16}
      borderWidth={1}
      borderColor="$operationsCardBorderThemed"
      borderRadius="$radius.surface"
      backgroundColor="$background"
    >
      <XStack gap={12} alignItems="flex-start">
        <RefreshCw size={22} color="$actionTextThemed" />
        <YStack flex={1} minWidth={0} gap={2}>
          <Text role="heading" fontWeight="700" fontSize={16} lineHeight={22}>
            {t('Phiên bản & cập nhật')}
          </Text>
          {version && <Text color="$operationsTextMutedThemed">{t('Bản đang dùng {0}', release(version, build))}</Text>}
        </YStack>
      </XStack>
      {status === 'current' && (
        <XStack gap={8} alignItems="center">
          <CheckCircle size={20} color="$operationsSuccessTextThemed" />
          <Text color="$operationsSuccessTextThemed" fontWeight="600">
            {t('Đã là bản mới nhất')}
          </Text>
        </XStack>
      )}
      {status === 'checking' && <Text color="$operationsTextMutedThemed">{t('Đang kiểm tra cập nhật…')}</Text>}
      {status === 'failed' && (
        <XStack gap={8} alignItems="center" flexWrap="wrap">
          <CircleAlert size={20} color="$operationsWarningTextThemed" />
          <Text flex={1} minWidth={160} color="$operationsWarningTextThemed" fontWeight="600" role="alert">
            {t('Chưa kiểm tra được, thử lại')}
          </Text>
          <Button intent="outline" compactAction onPress={onCheck}>
            {t('Thử lại')}
          </Button>
        </XStack>
      )}
      {status === 'available' && update && (
        <YStack gap={8}>
          <Text color="$actionTextThemed" fontWeight="700" fontSize={16} lineHeight={22}>
            {t('Có bản mới {0}', release(update.version, update.build))}
          </Text>
          {update.notes && <Text>{update.notes}</Text>}
          <Button disabled={busy} onPress={onApply}>
            {actionLabel}
          </Button>
          {hint && !errorText && <Text color="$operationsTextMutedThemed">{hint}</Text>}
        </YStack>
      )}
      {errorText && (
        <Text color="$operationsDangerTextThemed" role="alert">
          {errorText}
        </Text>
      )}
      <Button intent="outline" disabled={status === 'checking'} onPress={onCheck}>
        <RefreshCw size={16} color="$actionTextThemed" />
        {t('Kiểm tra cập nhật')}
      </Button>
    </YStack>
  );
}

/**
 * Login footer line "Phiên bản 0.1.12 · Kiểm tra cập nhật". Before the user asks it offers the check; afterwards it
 * shows the outcome. A newer build is always offered.
 */
export function AppUpdateFooter({
  version,
  status,
  update,
  onCheck,
  onApply,
}: {
  version?: string;
  status: AppUpdateStatus;
  update?: { version?: string };
  onCheck: () => void;
  onApply: () => void;
}) {
  const t = useUiText();
  const [asked, setAsked] = useState(false);
  const check = () => {
    setAsked(true);
    onCheck();
  };
  const link = (label: string, onPress: () => void) => (
    <Button intent="link" fontSize={12} onPress={onPress}>
      {label}
    </Button>
  );
  return (
    <XStack gap={6} alignItems="center" justifyContent="center" flexWrap="wrap">
      {version && (
        <Text variant="caption" color="$muted">
          {t('Phiên bản {0}', version)} ·
        </Text>
      )}
      {status === 'available' ? (
        link(t('Có bản mới {0}', update?.version ?? ''), onApply)
      ) : !asked || status === 'idle' ? (
        link(t('Kiểm tra cập nhật'), check)
      ) : status === 'checking' ? (
        <Text variant="caption" color="$muted" role="status">
          {t('Đang kiểm tra cập nhật…')}
        </Text>
      ) : status === 'failed' ? (
        link(t('Chưa kiểm tra được, thử lại'), check)
      ) : (
        <Text variant="caption" color="$operationsSuccessTextThemed" role="status">
          {t('Đã là bản mới nhất')}
        </Text>
      )}
    </XStack>
  );
}
