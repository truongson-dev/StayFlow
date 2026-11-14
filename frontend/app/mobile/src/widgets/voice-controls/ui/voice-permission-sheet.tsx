import { Modal } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Bell,
  Button,
  Check,
  Mic,
  ScrollView,
  Smartphone,
  Spinner,
  Stack,
  Text,
  ToastNotice,
  ToastScope,
  XStack,
} from '@di/ui';
import type { VoicePermission, VoicePermissionState } from '@repo/shared/platform';
import { markText, useMobileText } from '../../../shared/lib';

const copy = {
  microphone: { icon: Mic, label: markText('Micro'), reason: markText('Để nói trong kênh') },
  notifications: {
    icon: Bell,
    label: markText('Thông báo'),
    reason: markText('Để giữ bộ đàm khi tắt màn hình'),
  },
  background: { icon: Smartphone, label: markText('Chạy nền'), reason: markText('Để không bị ngắt khi khoá máy') },
} as const;

/**
 * The least width a row's text keeps for itself, in dp. A row is the icon, this text and the action; the text takes
 * what the action leaves but never less than this, so when the action's label is long (English, Korean, a larger
 * system font) the row wraps and the action drops under the text, to the right, rather than leaving the text a
 * column of a few letters. The floor, not a flex basis, is what makes the row break: the basis alone is shrunk.
 */
const textMinWidth = 140;

/**
 * Bottom sheet listing what the walkie-talkie still needs from the device. Each row grants just its own permission,
 * and the join continues by itself once none is missing, so the sheet has no "continue" action. On a short screen
 * the sheet stops below the top of the window and its content scrolls, so no row or action is ever cut off.
 */
export function VoicePermissionSheet({
  rows,
  pending,
  error,
  onRequest,
  onSkip,
  onLeave,
}: {
  rows: readonly VoicePermissionState[];
  /** The permission being answered; every row waits for it. */
  pending: VoicePermission | null;
  error: unknown;
  onRequest: (permission: VoicePermission) => void;
  /** Goes on without an optional permission nobody has answered yet. */
  onSkip: (permission: VoicePermission) => void;
  onLeave: () => void;
}) {
  const { t, errorText } = useMobileText();
  return (
    <Modal visible transparent animationType="slide" statusBarTranslucent onRequestClose={onLeave}>
      <ToastScope placement="top">
        <Stack flex={1} justifyContent="flex-end" backgroundColor="$shadowColor">
          <Stack
            backgroundColor="$surfaceWhiteThemed"
            borderTopLeftRadius={22}
            borderTopRightRadius={22}
            maxHeight="92%"
            accessibilityViewIsModal
          >
            <SafeAreaView edges={['bottom']} style={{ flexShrink: 1 }}>
              <ScrollView bounces={false}>
                <Stack paddingHorizontal={20} paddingTop={10} paddingBottom={16} gap={8}>
                  <Stack alignSelf="center" width={40} height={4} borderRadius={2} backgroundColor="$borderColor" />
                  <Text accessibilityRole="header" fontSize={20} lineHeight={28} fontWeight="700" paddingTop={8}>
                    {t('Cần cấp quyền để dùng bộ đàm')}
                  </Text>
                  <Stack>
                    {rows.map(({ permission, status, required, asked }, index) => {
                      const { icon: Icon, label, reason } = copy[permission];
                      return (
                        <XStack
                          key={permission}
                          gap={14}
                          alignItems="center"
                          flexWrap="wrap"
                          paddingVertical={12}
                          borderTopWidth={index === 0 ? 0 : 1}
                          borderColor="$borderColor"
                        >
                          <Icon size={24} color="$mobileMessageMeta" />
                          <Stack flex={1} minWidth={textMinWidth}>
                            <Text fontSize={17} lineHeight={24} fontWeight="700">
                              {t(label)}
                            </Text>
                            <Text fontSize={14} lineHeight={20} color="$mobileMessageMeta">
                              {required ? t(reason) : `${t(reason)} · ${t('Không bắt buộc')}`}
                            </Text>
                          </Stack>
                          {status === 'granted' ? (
                            <XStack gap={6} alignItems="center" marginLeft="auto">
                              <Check size={16} color="$mobileProgressSuccess" />
                              <Text fontSize={15} lineHeight={20} color="$mobileProgressSuccess">
                                {t('Đã cấp')}
                              </Text>
                            </XStack>
                          ) : (
                            <Stack gap={4} alignItems="stretch" marginLeft="auto">
                              <Button
                                intent="outline"
                                borderColor="$primary"
                                disabled={pending !== null}
                                aria-label={`${t(label)}: ${status === 'blocked' ? t('Mở cài đặt') : t('Cấp quyền')}`}
                                onPress={() => onRequest(permission)}
                              >
                                {pending === permission ? (
                                  <Spinner />
                                ) : (
                                  <Text color="$primary" fontSize={15} fontWeight="600">
                                    {status === 'blocked' ? t('Mở cài đặt') : t('Cấp quyền')}
                                  </Text>
                                )}
                              </Button>
                              {!required && status === 'denied' && !asked && (
                                <Button
                                  intent="ghost"
                                  disabled={pending !== null}
                                  aria-label={`${t(label)}: ${t('Để sau')}`}
                                  onPress={() => onSkip(permission)}
                                >
                                  <Text color="$mobileMessageMeta" fontSize={15} fontWeight="500">
                                    {t('Để sau')}
                                  </Text>
                                </Button>
                              )}
                            </Stack>
                          )}
                        </XStack>
                      );
                    })}
                  </Stack>
                  {error !== null && (
                    <ToastNotice tone="error" eventKey={error}>
                      {errorText(error)}
                    </ToastNotice>
                  )}
                  <Button intent="ghost" onPress={onLeave}>
                    <Text color="$actionDangerTextThemed" fontSize={17} fontWeight="500">
                      {t('Rời kênh')}
                    </Text>
                  </Button>
                  <Text fontSize={14} lineHeight={22} color="$mobileMessageMeta" textAlign="center">
                    {t('Cấp đủ quyền bắt buộc là tự vào kênh. Quyền không bắt buộc chỉ hỏi một lần.')}
                  </Text>
                </Stack>
              </ScrollView>
            </SafeAreaView>
          </Stack>
        </Stack>
      </ToastScope>
    </Modal>
  );
}
