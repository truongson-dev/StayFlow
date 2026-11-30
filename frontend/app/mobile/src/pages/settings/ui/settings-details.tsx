import { useEffect, useState, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ToastNotice,
  Button,
  ContentActionCard,
  InteractionRow,
  Check,
  ChevronRight,
  Moon,
  ShieldCheck,
  Sun,
  LoadFailedState,
  LoadingSkeleton,
  Stack,
  Text,
  XStack,
  useUiText,
} from '@di/ui';
import { MobileDialog as ContentDialog } from '../../../shared/ui';
import type { Accommodation } from '@repo/entities/property';
import type { Identity } from '@repo/entities/session';
import { staffProfileQueryOptions } from '@repo/entities/staff';
import {
  myAccessQueryOptions,
  hasPermission,
  permissionLabel,
  permissionPresentation,
  groupPermissionsByResource,
  type MyAccess,
} from '@repo/entities/access';
import type { HttpClient } from '@repo/shared/api';
import { localeLabels, locales } from '@repo/shared/i18n';
import { formatPhone } from '@repo/shared/lib';
import { markText, subscribeAppForeground, useMobileText } from '../../../shared/lib';
import {
  getAppearanceTheme,
  subscribeAppearanceTheme,
  setAppearanceTheme,
  openFontSettings,
  getNotificationSoundState,
  openNotificationSoundSettings,
  openHotelContact,
  getAppLanguage,
  subscribeAppLanguage,
  setAppLanguage,
  openUserGuide,
} from '../../../shared/platform';
import { SettingsGuide } from './settings-guide';

export type SettingsDetail = 'profile' | 'access' | 'preferences' | 'language' | 'sound' | 'help';
const titles: Record<SettingsDetail, string> = {
  profile: markText('Hồ sơ cá nhân'),
  access: markText('Quyền truy cập'),
  preferences: markText('Tùy chọn hiển thị'),
  language: markText('Ngôn ngữ'),
  sound: markText('Âm thanh thông báo'),
  help: markText('Hướng dẫn sử dụng'),
};
const roles: Record<string, string> = {
  manager: markText('Quản lý'),
  receptionist: markText('Lễ tân'),
  housekeeper: markText('Buồng phòng'),
  accountant: markText('Kế toán'),
  storekeeper: markText('Thủ kho'),
};
export function SettingsDetails({
  detail,
  identity,
  access: initialAccess,
  hotel,
  dependencies: d,
  onClose,
  operationalEnabled = false,
}: {
  detail: SettingsDetail;
  identity: Identity;
  access?: MyAccess;
  hotel?: Accommodation;
  dependencies: { client: HttpClient; sessionScope: string; accommodationId: string };
  onClose: () => void;
  operationalEnabled?: boolean;
}) {
  const access = useQuery({
    ...myAccessQueryOptions(d.client, d.sessionScope, d.accommodationId),
    enabled: detail === 'access' || detail === 'profile' || detail === 'help',
    initialData: initialAccess,
  });
  const profile = useQuery({
    ...staffProfileQueryOptions(d.client, d.sessionScope, d.accommodationId, identity.id),
    enabled:
      operationalEnabled &&
      detail === 'profile' &&
      identity.type === 'STAFF' &&
      hasPermission(access.data, 'staff.account.read'),
  });
  const { t, dateLocale, errorText } = useMobileText();
  const uiText = useUiText();
  const theme = useSyncExternalStore(subscribeAppearanceTheme, getAppearanceTheme);
  const language = useSyncExternalStore(subscribeAppLanguage, getAppLanguage);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [sound, setSound] = useState<Awaited<ReturnType<typeof getNotificationSoundState>> | null>(null);
  useEffect(() => {
    if (detail !== 'sound') return;
    let active = true;
    const refresh = () => {
      void getNotificationSoundState()
        .then((value) => {
          if (active) {
            setSound(value);
            setError(null);
          }
        })
        .catch((cause) => {
          if (active) setError(cause);
        });
    };
    refresh();
    const stopWatching = subscribeAppForeground((foreground) => {
      if (foreground) refresh();
    });
    return () => {
      active = false;
      stopWatching();
    };
  }, [detail]);
  async function run(action: () => Promise<unknown>, onSuccess?: () => void) {
    if (busy) return;
    setBusy(true);
    setError(null);
    let succeeded = false;
    try {
      await action();
      succeeded = true;
    } catch (cause) {
      setError(cause);
    } finally {
      setBusy(false);
    }
    if (succeeded) onSuccess?.();
  }
  const permissions = [...new Set(access.data?.permissionCodes ?? [])]
    .map((code) => ({ code, label: permissionLabel(code, uiText) }))
    .sort((a, b) => a.label.localeCompare(b.label, dateLocale));
  const groups = groupPermissionsByResource(permissions)
    .map((group) => {
      const resourceLabel = uiText(group.resource);
      const actions = group.members.map((item) => ({
        code: item.code,
        label: uiText(permissionPresentation(item.code).action),
      }));
      return {
        resource: group.resource,
        resourceLabel,
        actions,
      };
    })
    .sort((a, b) => a.resourceLabel.localeCompare(b.resourceLabel, dateLocale));
  return (
    <ContentDialog
      title={t(titles[detail])}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      {detail === 'profile' && (
        <Stack gap={10}>
          {operationalEnabled && profile.data && (
            <>
              <Text fontSize={14} color="$muted">
                {t('Họ tên')}
              </Text>
              <Text>{profile.data.name}</Text>
            </>
          )}
          {operationalEnabled && profile.data?.phone && (
            <>
              <Text fontSize={14} color="$muted">
                {t('Số điện thoại')}
              </Text>
              <Text selectable>{formatPhone(profile.data.phone)}</Text>
            </>
          )}
          {((operationalEnabled && profile.isError) || access.isError) && (
            <ToastNotice tone="error" eventKey={(operationalEnabled ? profile.error : null) ?? access.error}>
              {errorText((operationalEnabled ? profile.error : null) ?? access.error)}
            </ToastNotice>
          )}
          <Text fontSize={14} color="$muted">
            {t('Email')}
          </Text>
          <Text selectable>{identity.email}</Text>
          <Text fontSize={14} color="$muted">
            {t('Vai trò')}
          </Text>
          <Text>
            {identity.type === 'OWNER'
              ? t('Chủ cơ sở')
              : access.data?.roleCodes.map((role) => (roles[role] ? t(roles[role]) : role)).join(', ') ||
                t('Nhân viên')}
          </Text>
          {hotel && (
            <>
              <Text fontSize={14} color="$muted">
                {t('Khách sạn')}
              </Text>
              <Text>{hotel.name}</Text>
            </>
          )}
        </Stack>
      )}
      {detail === 'access' && (
        <Stack gap={10}>
          {access.isPending && <LoadingSkeleton />}
          {access.isError && (
            <ToastNotice
              tone="error"
              eventKey={access.error}
              action={{ label: t('Thử lại'), onPress: () => void access.refetch() }}
            >
              {errorText(access.error)}
            </ToastNotice>
          )}
          {access.isError && !access.data && (
            <LoadFailedState message={t('Chưa tải được quyền được cấp.')} onRetry={() => void access.refetch()} />
          )}
          {access.isSuccess && !permissions.length && <Text>{t('Chưa có quyền được cấp.')}</Text>}
          {Boolean(groups.length) && (
            <XStack justifyContent="space-between" alignItems="center" paddingHorizontal={2}>
              <Text fontSize={13} fontWeight="600" color="$operationsTextMutedThemed">
                {t('{0} nhóm chức năng · {1} quyền', groups.length, permissions.length)}
              </Text>
            </XStack>
          )}
          {Boolean(groups.length) && (
            <Stack
              borderWidth={1}
              borderColor="$operationsCardBorderThemed"
              borderRadius={12}
              backgroundColor="$surfaceWhiteThemed"
              overflow="hidden"
            >
              {groups.map((group, groupIndex) => (
                <XStack
                  key={group.resource}
                  minHeight={50}
                  paddingVertical={10}
                  paddingHorizontal={14}
                  alignItems="center"
                  justifyContent="space-between"
                  borderTopWidth={groupIndex ? 0.5 : 0}
                  borderColor="$operationsBorderThemed"
                  gap={12}
                >
                  <XStack gap={8} alignItems="center" flexShrink={0} maxWidth="48%">
                    <ShieldCheck size={16} color="$operationsAccentThemed" />
                    <Text
                      fontSize={14}
                      lineHeight={18}
                      fontWeight="600"
                      color="$operationsTextThemed"
                      numberOfLines={1}
                    >
                      {group.resourceLabel}
                    </Text>
                  </XStack>
                  <XStack flexWrap="wrap" justifyContent="flex-end" alignItems="center" gap={5} flex={1}>
                    {group.actions.map((item) => (
                      <Stack
                        key={item.code}
                        paddingHorizontal={8}
                        paddingVertical={3}
                        borderRadius={6}
                        backgroundColor="$operationsSurfaceSubtleThemed"
                        borderWidth={0.5}
                        borderColor="$operationsBorderThemed"
                      >
                        <Text fontSize={12} lineHeight={16} fontWeight="500" color="$operationsTextThemed">
                          {item.label}
                        </Text>
                      </Stack>
                    ))}
                  </XStack>
                </XStack>
              ))}
            </Stack>
          )}
        </Stack>
      )}
      {detail === 'preferences' && (
        <Stack gap={16}>
          <Text fontSize={14} lineHeight={18} fontWeight="600" color="$operationsTextMutedThemed">
            {t('Giao diện')}
          </Text>
          <Stack
            borderWidth={1}
            borderColor="$operationsCardBorderThemed"
            borderRadius={12}
            backgroundColor="$surfaceWhiteThemed"
            overflow="hidden"
          >
            {(['light', 'dark'] as const).map((value, index) => (
              <InteractionRow
                key={value}
                minHeight={52}
                borderRadius={0}
                borderTopWidth={index ? 1 : 0}
                borderColor="$operationsCardBorderThemed"
                intent={theme === value ? 'secondary' : 'ghost'}
                disabled={busy}
                accessibilityRole="radio"
                accessibilityState={{ checked: theme === value }}
                aria-label={value === 'light' ? t('Sáng') : t('Tối')}
                onPress={() => {
                  if (theme === value) {
                    onClose();
                    return;
                  }
                  void run(() => setAppearanceTheme(value), onClose);
                }}
              >
                <Stack
                  width={32}
                  height={32}
                  marginRight={10}
                  borderRadius={9}
                  backgroundColor="$mobileIconSurface"
                  alignItems="center"
                  justifyContent="center"
                >
                  {value === 'light' ? (
                    <Sun size={18} strokeWidth={2} color="$mobileActionLink" />
                  ) : (
                    <Moon size={18} strokeWidth={2} color="$mobileActionLink" />
                  )}
                </Stack>
                <Text flex={1} fontSize={15} lineHeight={20} fontWeight="600" color="$operationsTextThemed">
                  {value === 'light' ? t('Sáng') : t('Tối')}
                </Text>
                {theme === value && <Check size={19} strokeWidth={2.5} color="$actionTextThemed" />}
              </InteractionRow>
            ))}
          </Stack>
          <InteractionRow
            testID="device-font-size-setting"
            minHeight={60}
            paddingVertical={8}
            borderWidth={1}
            borderColor="$operationsCardBorderThemed"
            borderRadius={12}
            backgroundColor="$surfaceWhiteThemed"
            disabled={busy}
            aria-label={`${t('Cỡ chữ trên thiết bị')}. ${t('Theo thiết bị')}`}
            onPress={() => void run(openFontSettings)}
          >
            <Stack
              width={36}
              height={36}
              marginRight={12}
              borderRadius={10}
              backgroundColor="$mobileIconSurface"
              alignItems="center"
              justifyContent="center"
            >
              <Text fontSize={14} lineHeight={18} fontWeight="700" color="$mobileActionLink">
                Aa
              </Text>
            </Stack>
            <Stack flex={1} minWidth={0} gap={1}>
              <Text fontSize={15} lineHeight={20} fontWeight="600" color="$operationsTextThemed">
                {t('Cỡ chữ trên thiết bị')}
              </Text>
              <Text fontSize={12} lineHeight={16} color="$operationsTextMutedThemed">
                {t('Mở cài đặt hệ thống để thay đổi')}
              </Text>
            </Stack>
            <Text marginLeft={8} fontSize={12} lineHeight={16} color="$operationsTextMutedThemed">
              {t('Theo thiết bị')}
            </Text>
            <Stack marginLeft={4}>
              <ChevronRight size={18} strokeWidth={2} color="$operationsTextMutedThemed" />
            </Stack>
          </InteractionRow>
        </Stack>
      )}
      {detail === 'language' && (
        <Stack gap={10}>
          {locales.map((value) => (
            <InteractionRow
              key={value}
              intent={language === value ? 'secondary' : 'ghost'}
              disabled={busy}
              accessibilityRole="radio"
              accessibilityState={{ checked: language === value }}
              aria-label={localeLabels[value]}
              onPress={() => void run(() => setAppLanguage(value))}
            >
              <Text flex={1}>{localeLabels[value]}</Text>
              {language === value && <Check size={18} color="$actionTextThemed" />}
            </InteractionRow>
          ))}
        </Stack>
      )}
      {detail === 'sound' && (
        <Stack gap={10}>
          {!sound && !error && <LoadingSkeleton />}
          {sound && (
            <Text>
              {!sound.allowed
                ? t('Thông báo đang bị tắt trên thiết bị')
                : sound.enabled
                  ? t('Âm thanh: Bật')
                  : t('Âm thanh: Tắt')}
            </Text>
          )}
          <Text fontSize={14} lineHeight={18} color="$muted">
            {t(
              'Chọn và nghe thử âm thanh, hoặc tắt tiếng trong cài đặt thông báo Android. Cài đặt này cũng áp dụng khi ứng dụng chạy nền.',
            )}
          </Text>
          <Button intent="outline" disabled={busy} onPress={() => void run(openNotificationSoundSettings)}>
            {t('Cài đặt âm thanh')}
          </Button>
        </Stack>
      )}
      {detail === 'help' && (
        <Stack gap={10}>
          <Text fontSize={14} lineHeight={18} color="$operationsTextMutedThemed">
            {t(
              'Các màn hình hiển thị theo quyền của tài khoản. Liên hệ quản trị khách sạn khi cần hỗ trợ tài khoản hoặc quyền truy cập.',
            )}
          </Text>
          {access.isPending && <LoadingSkeleton />}
          {access.isError && (
            <ToastNotice
              tone="error"
              eventKey={access.error}
              action={{ label: t('Thử lại'), onPress: () => void access.refetch() }}
            >
              {errorText(access.error)}
            </ToastNotice>
          )}
          {!access.isPending && (
            <SettingsGuide
              access={access.data}
              staff={identity.type === 'STAFF'}
              busy={busy}
              onOpenWeb={() => void run(openUserGuide)}
            />
          )}
          {hotel?.hotline && (
            <ContentActionCard
              appearance="plain"
              accessibilityLabel={t('Điện thoại khách sạn: {0}', formatPhone(hotel.hotline))}
              disabled={busy}
              onPress={() => void run(() => openHotelContact('phone', hotel.hotline!))}
            >
              <Text flex={1}>{t('Điện thoại khách sạn: {0}', formatPhone(hotel.hotline))}</Text>
            </ContentActionCard>
          )}
          {hotel?.email && (
            <ContentActionCard
              appearance="plain"
              accessibilityLabel={t('Email khách sạn: {0}', hotel.email)}
              disabled={busy}
              onPress={() => void run(() => openHotelContact('email', hotel.email!))}
            >
              <Text flex={1}>{t('Email khách sạn: {0}', hotel.email)}</Text>
            </ContentActionCard>
          )}
        </Stack>
      )}
      {Boolean(error) && (
        <ToastNotice tone="error" eventKey={error}>
          {errorText(error)}
        </ToastNotice>
      )}
    </ContentDialog>
  );
}
