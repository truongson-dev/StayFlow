import { HotelCheckinQr } from '@/widgets/hotel-checkin-qr';
import { NotificationPreferences, type NotificationPreferencesProps } from './notification-preferences';
import { useRef, useState, type ReactNode } from 'react';
import { ContentDialog, ContentDialogActions } from '@di/ui/option-dialog.web';
import type { BusinessPolicyDependencies } from '@repo/features/configure-business-policy';
import { AccessPermissions } from './access-permissions';
import { OperationError } from '@/widgets/operation-feedback';
import { translateUi, useUiLanguage, useNavigationState, type NavigationReporter } from '@/shared/lib';
import {
  Button,
  Text,
  XStack,
  YStack,
  Building,
  Settings,
  ChevronRight,
  HelpCircle,
  Shield,
  UserRound,
  MessageSquareText,
} from '@di/ui';
import type { Accommodation } from '@repo/entities/property';

interface SettingsItem {
  id: string;
  label: string;
  description?: string;
  onOpen: () => void;
}
export function SettingsPage({
  notificationSettings,
  items,
  accommodation,
  updateCard,
  onPreferences,
  onHelp,
  onShowGuide,
  onPrivacy,
  onTerms,
  onSupport,
  dependencies,
  onSignOut,
  onNavigationState,
  canShareCheckinLink = false,
}: {
  canShareCheckinLink?: boolean;
  notificationSettings?: NotificationPreferencesProps;
  dependencies: BusinessPolicyDependencies;
  onSignOut: () => Promise<void>;
  onNavigationState?: NavigationReporter;
  onPreferences: () => void;
  onHelp: () => void;
  onShowGuide?: () => void;
  onPrivacy: () => void;
  onTerms: () => void;
  onSupport: () => void;
  items: SettingsItem[];
  accommodation?: Accommodation;
  /** "Phiên bản & cập nhật": the running build, the latest check outcome and the explicit check. */
  updateCard?: ReactNode;
}) {
  useUiLanguage();
  const [qrOpen, setQrOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [accessOpen, setAccessOpen] = useState(false);
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const lock = useRef(false);
  useNavigationState(false, busy, onNavigationState);
  async function execute() {
    if (!confirm || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    try {
      await onSignOut();
      setConfirm(false);
    } catch (cause) {
      setError(cause);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const groups = [
    {
      label: translateUi('KHÁCH SẠN'),
      items: [
        ...items.filter((item) => item.id !== 'profile'),
        ...(canShareCheckinLink
          ? [
              {
                id: 'hotel-qr',
                label: translateUi('Mã QR khai báo'),
                description: translateUi('In mã QR để khách khai báo trước khi nhận phòng'),
                onOpen: () => setQrOpen(true),
              },
            ]
          : []),
      ],
    },
    {
      label: translateUi('CÁ NHÂN'),
      items: [
        ...items.filter((item) => item.id === 'profile'),
        {
          id: 'access',
          label: translateUi('Quyền truy cập'),
          description: translateUi('Xem các quyền hiện tại của bạn'),
          onOpen: () => setAccessOpen(true),
        },
        {
          id: 'preferences',
          label: translateUi('Tùy chọn hiển thị'),
          description: translateUi('Giao diện và chế độ hiển thị trên thiết bị này'),
          onOpen: onPreferences,
        },
        ...(notificationSettings
          ? [
              {
                id: 'notification-sound',
                label: translateUi('Âm thanh thông báo'),
                description: translateUi(notificationSettings.enabled ? 'Âm thanh: Bật' : 'Âm thanh: Tắt'),
                onOpen: () => setNotificationOpen(true),
              },
            ]
          : []),
      ],
    },
    {
      label: translateUi('TIỆN ÍCH'),
      items: [
        ...(onShowGuide ? [{ id: 'guide', label: translateUi('Xem hướng dẫn nhanh'), onOpen: onShowGuide }] : []),
        {
          id: 'support',
          label: translateUi('Yêu cầu hỗ trợ'),
          description: translateUi('Gửi yêu cầu và theo dõi phản hồi'),
          onOpen: onSupport,
        },
        {
          id: 'help',
          label: translateUi('Hướng dẫn sử dụng'),
          description: translateUi('Tìm hiểu cách sử dụng ứng dụng'),
          onOpen: onHelp,
        },
        {
          id: 'privacy',
          label: translateUi('Chính sách bảo mật'),
          description: translateUi('Tìm hiểu cách bảo vệ và sử dụng dữ liệu của bạn'),
          onOpen: onPrivacy,
        },
        {
          id: 'terms',
          label: translateUi('Điều khoản sử dụng'),
          description: translateUi('Xem các điều kiện và quy định khi sử dụng StayFlow'),
          onOpen: onTerms,
        },
      ],
    },
  ];
  return (
    <YStack gap={16} flexGrow={1}>
      {accommodation && (
        <XStack
          minHeight={76}
          padding={14}
          gap={12}
          alignItems="center"
          borderWidth={1}
          borderColor="$operationsBorderThemed"
          borderRadius={12}
          backgroundColor="$surfaceWhiteThemed"
        >
          <YStack
            width={40}
            height={40}
            flexShrink={0}
            borderRadius={10}
            backgroundColor="$operationsInfoSurfaceThemed"
            alignItems="center"
            justifyContent="center"
          >
            <Building size={22} color="$actionTextThemed" />
          </YStack>
          <YStack gap={4} flex={1} minWidth={0}>
            <Text variant="subtitle" fontWeight="700" style={{ overflowWrap: 'anywhere' }}>
              {accommodation.name}
            </Text>
            <Text variant="body" color="$operationsTextMutedThemed">
              {[
                accommodation.address,
                accommodation.status === 'active' ? translateUi('Đang hoạt động') : translateUi('Tạm ngưng'),
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </YStack>
        </XStack>
      )}
      {groups
        .filter((group) => group.items.length > 0)
        .map((group) => (
          <YStack key={translateUi(group.label)} gap={8}>
            <Text variant="caption" fontWeight="600" color="$operationsTextMutedThemed" paddingHorizontal={4}>
              {translateUi(group.label)}
            </Text>
            <YStack
              gap={2}
              padding={4}
              borderWidth={1}
              borderColor="$operationsBorderThemed"
              borderRadius={12}
              backgroundColor="$surfaceWhiteThemed"
            >
              {group.items.map((item) => (
                <Button
                  key={item.id}
                  intent="ghost"
                  width="100%"
                  minHeight={64}
                  height="auto"
                  paddingHorizontal={10}
                  paddingVertical={10}
                  borderRadius={10}
                  disabled={busy}
                  onPress={item.onOpen}
                  aria-haspopup={['access', 'notification-sound'].includes(item.id) ? 'dialog' : undefined}
                  aria-label={translateUi(item.label)}
                >
                  <XStack gap={10} width="100%" alignItems="center">
                    <YStack
                      width={36}
                      height={36}
                      flexShrink={0}
                      borderRadius={8}
                      backgroundColor="$operationsInfoSurfaceThemed"
                      alignItems="center"
                      justifyContent="center"
                    >
                      {item.id === 'support' ? (
                        <MessageSquareText size={20} color="$actionTextThemed" />
                      ) : item.id === 'profile' ? (
                        <UserRound size={20} color="$actionTextThemed" />
                      ) : item.id === 'help' ? (
                        <HelpCircle size={20} color="$actionTextThemed" />
                      ) : item.id === 'privacy' || item.id === 'terms' ? (
                        <Shield size={20} color="$actionTextThemed" />
                      ) : item.id === 'hotel' ? (
                        <Building size={20} color="$actionTextThemed" />
                      ) : (
                        <Settings size={20} color="$actionTextThemed" />
                      )}
                    </YStack>
                    <YStack flex={1} minWidth={0} gap={2}>
                      <Text variant="subtitle" fontWeight="700" textAlign="left">
                        {translateUi(item.label)}
                      </Text>
                      {item.description && (
                        <Text variant="caption" color="$operationsTextMutedThemed" textAlign="left">
                          {translateUi(item.description)}
                        </Text>
                      )}
                    </YStack>
                    <ChevronRight size={18} color="$operationsTextMutedThemed" />
                  </XStack>
                </Button>
              ))}
            </YStack>
          </YStack>
        ))}
      {qrOpen && (
        <ContentDialog
          title={translateUi('Mã QR khai báo')}
          closeLabel={translateUi('Đóng')}
          closePlacement="header"
          onClose={() => setQrOpen(false)}
        >
          <HotelCheckinQr dependencies={dependencies} hotelName={accommodation?.name ?? 'StayFlow'} />
        </ContentDialog>
      )}
      {notificationSettings && notificationOpen && (
        <NotificationPreferences {...notificationSettings} onClose={() => setNotificationOpen(false)} />
      )}
      {updateCard}
      <YStack gap={8} paddingTop={4}>
        <Button
          intent="outline"
          aria-haspopup="dialog"
          disabled={busy}
          onPress={() => {
            setError(null);
            setConfirm(true);
          }}
        >
          {translateUi('Đăng xuất')}
        </Button>
      </YStack>
      {confirm && (
        <ContentDialog
          title={translateUi('Đăng xuất')}
          closeLabel={translateUi('Đóng')}
          closePlacement="header"
          onClose={() => {
            if (lock.current) return;
            setConfirm(false);
            setError(null);
          }}
        >
          <Text>{translateUi('Đăng xuất khỏi phiên này? Ca làm việc vẫn được giữ nguyên.')}</Text>
          <OperationError error={error} />
          <XStack gap={8} flexWrap="wrap" justifyContent="flex-end">
            <ContentDialogActions>
              <Button
                intent="ghost"
                disabled={busy}
                onPress={() => {
                  setConfirm(false);
                  setError(null);
                }}
              >
                {translateUi('Quay lại')}
              </Button>
            </ContentDialogActions>
            <ContentDialogActions>
              <Button intent="danger" disabled={busy} onPress={() => void execute()}>
                {busy ? translateUi('Đang đăng xuất…') : translateUi('Đăng xuất')}
              </Button>
            </ContentDialogActions>
          </XStack>
        </ContentDialog>
      )}
      {accessOpen && (
        <ContentDialog
          title={translateUi('Bạn được phép')}
          closeLabel={translateUi('Đóng')}
          onClose={() => setAccessOpen(false)}
        >
          <AccessPermissions dependencies={dependencies} />
        </ContentDialog>
      )}
    </YStack>
  );
}
