import { Children, Fragment, useState, type ReactNode } from 'react';
import { Image, Modal } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import settingsHotelBanner from './assets/settings-hotel-banner.png';
import { useQuery } from '@tanstack/react-query';
import { accommodationQueryOptions } from '@repo/entities/property';
import type { MyAccess } from '@repo/entities/access';
import type { Identity } from '@repo/entities/session';
import { SettingsDetails, type SettingsDetail } from './settings-details';
import { openPrivacyPolicy, openTermsOfUse } from '../../../shared/platform';
import { useMobileText } from '../../../shared/lib';
import type { HttpClient } from '@repo/shared/api';
import {
  ToastNotice,
  Button,
  ContentActionCard,
  Clock,
  Stack,
  Text,
  UserRound,
  MessageSquareText,
  XStack,
  Building2,
  SlidersHorizontal,
  ChevronRight,
  HelpCircle,
  ShieldCheck,
  Clipboard,
  Sun,
  Volume2,
  Globe,
  LogOut,
} from '@di/ui';

export function SettingsSection({
  title,
  children,
  first = false,
}: {
  title: string;
  children: ReactNode;
  first?: boolean;
}) {
  const items = Children.toArray(children);
  return (
    <Stack gap={10} marginTop={first ? 0 : 24}>
      <Text fontSize={15} lineHeight={20} fontWeight="bold" color="$operationsTextThemed">
        {title}
      </Text>
      <Stack
        paddingHorizontal={14}
        paddingVertical={4}
        borderRadius="$radius.surface"
        borderWidth={0.5}
        borderColor="$operationsCardBorderThemed"
        backgroundColor="$surfaceWhiteThemed"
        overflow="hidden"
      >
        {items.map((item, index) => (
          <Fragment key={index}>
            {index > 0 && (
              <Stack height={0.5} marginLeft={36} backgroundColor="$operationsCardBorderThemed" aria-hidden />
            )}
            {item}
          </Fragment>
        ))}
      </Stack>
    </Stack>
  );
}

export function SettingsItem({
  label,
  subtitle,
  icon,
  disabled,
  onPress,
  roomy = false,
}: {
  label: string;
  subtitle?: string;
  icon: ReactNode;
  disabled: boolean;
  onPress: () => void;
  roomy?: boolean;
}) {
  return (
    <ContentActionCard
      appearance="plain"
      disabled={disabled}
      onPress={onPress}
      accessibilityLabel={subtitle ? `${label}. ${subtitle}` : label}
    >
      <XStack width="100%" minHeight={roomy ? 62 : 54} gap={12} alignItems="center">
        <Stack width={22} height={22} flexShrink={0} alignItems="center" justifyContent="center">
          {icon}
        </Stack>
        <Stack flex={1} minWidth={0} gap={subtitle ? 1 : 0} justifyContent="center">
          {/* Fixed size: iOS ignores minimumFontScale, so adjustsFontSizeToFit can shrink a label to 4pt. */}
          <Text
            numberOfLines={1}
            fontSize={15}
            lineHeight={20}
            fontWeight="500"
            textAlign="left"
            color="$operationsTextThemed"
          >
            {label}
          </Text>
          {subtitle && (
            <Text numberOfLines={1} fontSize={12} lineHeight={17} color="$operationsTextMutedThemed">
              {subtitle}
            </Text>
          )}
        </Stack>
        <ChevronRight size={18} strokeWidth={2} color="$operationsTextMutedThemed" />
      </XStack>
    </ContentActionCard>
  );
}

export function SettingsPage({
  dependencies,
  identity,
  access,
  busy,
  error,
  onSignOut,
  onEndShift,
  onAccommodation,
  onConfiguration,
  onSupport,
  onShowGuide,
  operationalEnabled = false,
  updateCard,
}: {
  dependencies: { client: HttpClient; sessionScope: string; accommodationId: string };
  identity: Identity;
  access?: MyAccess;
  busy: boolean;
  error: string | null;
  onSignOut: () => void;
  onEndShift?: () => void;
  /** When the open shift is expected to end, shown under "Kết thúc ca làm". */
  shiftEndsAt?: string;
  onAccommodation?: () => void;
  onConfiguration?: () => void;
  onSupport?: () => void;
  onShowGuide?: () => void;
  operationalEnabled?: boolean;
  /** "Phiên bản & cập nhật": the running build, the latest check outcome and the explicit check. */
  updateCard?: ReactNode;
}) {
  const { t, errorText } = useMobileText();
  const hotel = useQuery({
    ...accommodationQueryOptions(dependencies.client, dependencies.sessionScope, dependencies.accommodationId),
    enabled: operationalEnabled && Boolean(onAccommodation),
  });
  const [confirm, setConfirm] = useState(false);
  const [detail, setDetail] = useState<SettingsDetail | null>(null);
  // A public document opens in the browser; a device without one reports here.
  const [linkError, setLinkError] = useState<unknown>(null);
  const openDocument = (open: () => Promise<unknown>) => {
    setLinkError(null);
    void open().catch(setLinkError);
  };
  const personalItems: { id: SettingsDetail; label: string }[] = [
    { id: 'profile', label: t('Hồ sơ cá nhân') },
    { id: 'access', label: t('Quyền truy cập') },
    { id: 'preferences', label: t('Tùy chọn hiển thị') },
    { id: 'language', label: t('Ngôn ngữ') },
    { id: 'sound', label: t('Âm thanh thông báo') },
  ];
  const hotelProfile = operationalEnabled ? hotel.data : undefined;
  return (
    <Stack
      paddingHorizontal="$lg"
      paddingTop="$lg"
      paddingBottom={0}
      flexGrow={1}
      backgroundColor="$operationsSurfaceSubtleThemed"
    >
      {hotelProfile && (
        <Stack testID="settings-hotel-hero">
          <Stack
            testID="settings-hotel-card"
            padding={16}
            borderRadius="$radius.surface"
            borderWidth={0.5}
            borderColor="$operationsCardBorderThemed"
            backgroundColor="$surfaceWhiteThemed"
          >
            <XStack gap={12} alignItems="flex-start">
              <Image
                source={settingsHotelBanner}
                resizeMode="cover"
                style={{ width: 76, height: 84, borderRadius: 12 }}
                accessibilityLabel={t('Ảnh khách sạn')}
              />
              <Stack flex={1} minWidth={0} gap={5}>
                <Text fontSize={20} lineHeight={25} fontWeight="600" color="$operationsTextThemed">
                  {hotelProfile.name}
                </Text>
                {hotelProfile.address && (
                  <Text numberOfLines={2} fontSize={13} lineHeight={18} color="$operationsTextMutedThemed">
                    {hotelProfile.address}
                  </Text>
                )}
                <XStack
                  alignSelf="flex-start"
                  alignItems="center"
                  gap={6}
                  paddingHorizontal={9}
                  paddingVertical={4}
                  borderRadius={999}
                  backgroundColor={
                    hotelProfile.status === 'active'
                      ? '$operationsSuccessSurfaceThemed'
                      : '$operationsWarningSurfaceThemed'
                  }
                >
                  <Stack
                    width={7}
                    height={7}
                    borderRadius={4}
                    backgroundColor={
                      hotelProfile.status === 'active' ? '$operationsSuccessTextThemed' : '$operationsWarningTextThemed'
                    }
                  />
                  <Text
                    fontSize={12}
                    lineHeight={16}
                    fontWeight="600"
                    color={
                      hotelProfile.status === 'active' ? '$operationsSuccessTextThemed' : '$operationsWarningTextThemed'
                    }
                  >
                    {hotelProfile.status === 'active' ? t('Đang hoạt động') : t('Tạm ngưng')}
                  </Text>
                </XStack>
              </Stack>
            </XStack>
            {(onAccommodation || onConfiguration) && (
              <Stack
                marginTop={16}
                paddingHorizontal={2}
                borderTopWidth={0.5}
                borderColor="$operationsCardBorderThemed"
              >
                {onAccommodation && (
                  <SettingsItem
                    label={t('Thông tin khách sạn')}
                    subtitle={t('Hồ sơ và liên hệ')}
                    icon={<Building2 size={21} strokeWidth={2} color="$mobileActionLink" />}
                    disabled={busy}
                    onPress={onAccommodation}
                    roomy
                  />
                )}
                {onAccommodation && onConfiguration && (
                  <Stack height={0.5} marginLeft={36} backgroundColor="$operationsCardBorderThemed" aria-hidden />
                )}
                {onConfiguration && (
                  <SettingsItem
                    label={t('Cấu hình khách sạn')}
                    subtitle={t('Nghiệp vụ và hệ thống')}
                    icon={<SlidersHorizontal size={21} strokeWidth={2} color="$mobileActionLink" />}
                    disabled={busy}
                    onPress={onConfiguration}
                    roomy
                  />
                )}
              </Stack>
            )}
          </Stack>
        </Stack>
      )}
      <Stack marginTop={hotelProfile ? 24 : 0} paddingBottom={24}>
        <SettingsSection title={t('Cá nhân')} first>
          {personalItems.map((item) => (
            <SettingsItem
              key={item.id}
              label={item.label}
              icon={
                item.id === 'profile' ? (
                  <UserRound size={22} strokeWidth={2} color="$mobileActionLink" />
                ) : item.id === 'access' ? (
                  <ShieldCheck size={22} strokeWidth={2} color="$mobileActionLink" />
                ) : item.id === 'preferences' ? (
                  <Sun size={22} strokeWidth={2} color="$mobileActionLink" />
                ) : item.id === 'language' ? (
                  <Globe size={22} strokeWidth={2} color="$mobileActionLink" />
                ) : (
                  <Volume2 size={22} strokeWidth={2} color="$mobileActionLink" />
                )
              }
              disabled={busy}
              onPress={() => setDetail(item.id)}
            />
          ))}
          {onEndShift && (
            <SettingsItem
              label={t('Kết thúc ca làm')}
              icon={<Clock size={22} strokeWidth={2} color="$mobileActionLink" />}
              disabled={busy}
              onPress={onEndShift}
            />
          )}
        </SettingsSection>
        <SettingsSection title={t('Tiện ích')}>
          {[
            ...(onShowGuide
              ? [
                  {
                    id: 'quick-guide',
                    label: t('Xem hướng dẫn nhanh'),
                    icon: <HelpCircle size={22} strokeWidth={2} color="$mobileActionLink" />,
                    onOpen: onShowGuide,
                  },
                ]
              : []),
            {
              id: 'support',
              label: t('Yêu cầu hỗ trợ'),
              icon: <MessageSquareText size={22} strokeWidth={2} color="$mobileActionLink" />,
              onOpen: onSupport,
            },
            {
              id: 'help',
              label: t('Hướng dẫn sử dụng'),
              icon: <HelpCircle size={22} strokeWidth={2} color="$mobileActionLink" />,
              onOpen: () => setDetail('help'),
            },
            {
              id: 'privacy',
              label: t('Chính sách bảo mật'),
              icon: <ShieldCheck size={22} strokeWidth={2} color="$mobileActionLink" />,
              onOpen: () => openDocument(openPrivacyPolicy),
            },
            {
              id: 'terms',
              label: t('Điều khoản sử dụng'),
              icon: <Clipboard size={22} strokeWidth={2} color="$mobileActionLink" />,
              onOpen: () => openDocument(openTermsOfUse),
            },
          ]
            .filter((item) => item.onOpen)
            .map((item) => (
              <SettingsItem
                key={item.id}
                label={item.label}
                icon={item.icon}
                disabled={busy}
                onPress={() => item.onOpen?.()}
              />
            ))}
        </SettingsSection>
        {updateCard && <Stack marginTop={24}>{updateCard}</Stack>}
        <Button
          intent="ghost"
          height={50}
          marginTop={24}
          borderWidth={1}
          borderColor="$operationsBorderThemed"
          borderRadius={16}
          backgroundColor="$surfaceWhiteThemed"
          disabled={busy}
          onPress={() => setConfirm(true)}
        >
          <LogOut size={20} strokeWidth={2} color="$operationsDangerTextThemed" />
          <Text fontSize={15} fontWeight="600" color="$operationsDangerTextThemed">
            {t('Đăng xuất')}
          </Text>
        </Button>
      </Stack>
      {detail && (
        <SettingsDetails
          detail={detail}
          identity={identity}
          access={access}
          hotel={operationalEnabled ? hotel.data : undefined}
          operationalEnabled={operationalEnabled}
          dependencies={dependencies}
          onClose={() => setDetail(null)}
        />
      )}
      {confirm && (
        <Modal
          visible
          transparent
          animationType="slide"
          statusBarTranslucent
          navigationBarTranslucent
          onRequestClose={() => {
            if (!busy) setConfirm(false);
          }}
        >
          <Stack flex={1} justifyContent="flex-end" backgroundColor="$shadowColor">
            <SafeAreaView edges={['bottom']}>
              <Stack
                marginHorizontal={16}
                marginBottom={24}
                borderRadius={24}
                borderTopLeftRadius={24}
                borderTopRightRadius={24}
                borderBottomLeftRadius={24}
                borderBottomRightRadius={24}
                backgroundColor="$surfaceWhiteThemed"
                accessibilityViewIsModal
                overflow="hidden"
                shadowColor="#000000"
                shadowOpacity={0.15}
                shadowOffset={{ width: 0, height: 4 }}
                shadowRadius={12}
                elevation={6}
              >
                <Stack paddingHorizontal={24} paddingTop={26} paddingBottom={28} gap={18}>
                  <Text
                    accessibilityRole="header"
                    textAlign="center"
                    fontSize={24}
                    lineHeight={30}
                    fontWeight="700"
                    color="$mobileTextPrimary"
                  >
                    {t('Đăng xuất')}
                  </Text>
                  <Stack gap={7}>
                    <Text fontSize={16} lineHeight={22} color="$mobileTextPrimary">
                      {t('Bạn có chắc chắn muốn đăng xuất?')}
                    </Text>
                    <Text fontSize={13} lineHeight={19} color="$mobileTextSecondary">
                      {onEndShift
                        ? t('Thao tác này kết thúc ca làm hiện tại và ngắt kết nối bộ đàm.')
                        : t('Bạn sẽ ngắt kết nối bộ đàm và đăng xuất trên thiết bị này.')}
                    </Text>
                  </Stack>
                  {error && <ToastNotice tone="error">{error}</ToastNotice>}
                  <XStack gap={12}>
                    <Button
                      flex={1}
                      height={54}
                      intent="outline"
                      borderRadius={12}
                      borderColor="$operationsControlBorderThemed"
                      backgroundColor="$operationsSurfaceSubtleThemed"
                      color="$mobileTextPrimary"
                      disabled={busy}
                      onPress={() => setConfirm(false)}
                    >
                      {t('Hủy')}
                    </Button>
                    <Button
                      flex={1}
                      height={54}
                      borderRadius={12}
                      borderColor="$mobileActionLink"
                      backgroundColor="$mobileActionLink"
                      color="$surfaceWhiteLiteral"
                      pressStyle={{ backgroundColor: '$operationsActionPressed' }}
                      disabled={busy}
                      onPress={onSignOut}
                    >
                      {busy ? t('Đang đăng xuất…') : t('Xác nhận')}
                    </Button>
                  </XStack>
                </Stack>
              </Stack>
            </SafeAreaView>
          </Stack>
        </Modal>
      )}
      {!confirm && error && <ToastNotice tone="error">{error}</ToastNotice>}
      {Boolean(linkError) && (
        <ToastNotice tone="error" eventKey={linkError}>
          {errorText(linkError)}
        </ToastNotice>
      )}
    </Stack>
  );
}
