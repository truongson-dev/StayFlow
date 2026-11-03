import { useEffect, useState, type ReactNode } from 'react';
import {
  Button,
  Card,
  CheckCircle,
  Clipboard,
  Clock,
  KeyRound,
  ClipboardPen,
  UnderlineChoice,
  Send,
  Text,
  UserRound,
  XStack,
  YStack,
} from '@di/ui';
import { ProgressSteps } from '@di/ui/progress-steps.web';
import { ServiceStateIllustration } from '@di/ui/service-state.web';
import { guestCheckoutProgressSteps, type GuestCheckoutStatus } from '@repo/entities/booking';
import { formatTime, useGuestText } from '@/shared/lib';

const presentation = {
  requested: { label: 'Đã gửi', icon: Send, description: 'Yêu cầu trả phòng đã được gửi đến lễ tân.' },
  inspection: {
    label: 'Kiểm tra phòng',
    icon: Clipboard,
    description: 'Kết quả kiểm phòng sẽ được cập nhật tại đây.',
  },
  charges: {
    label: 'Chốt chi phí',
    icon: ClipboardPen,
    description: 'Lễ tân đang tổng hợp chi phí lưu trú và dịch vụ của bạn.',
  },
  key: { label: 'Trả chìa khóa', icon: KeyRound, description: 'Vui lòng gửi lại chìa khóa hoặc thẻ phòng cho lễ tân.' },
  reception: {
    label: 'Lễ tân xác nhận',
    icon: UserRound,
    description: 'Lễ tân đang hoàn tất thủ tục trả phòng cho bạn.',
  },
  completed: {
    label: 'Hoàn tất',
    icon: CheckCircle,
    description: 'Thủ tục trả phòng đã hoàn tất. Cảm ơn bạn đã lưu trú!',
  },
} as const;

export function CheckoutDetail({
  status,
  active,
  readError,
  refresh,
  renderConversation,
  openChatRevision = 0,
}: {
  status: GuestCheckoutStatus;
  active: boolean;
  readError?: boolean;
  refresh?: () => void;
  renderConversation?: (active: boolean) => ReactNode;
  openChatRevision?: number;
}) {
  const { t, locale } = useGuestText();
  const [tab, setTab] = useState<'detail' | 'chat'>('detail');
  useEffect(() => {
    if (openChatRevision) setTab('chat');
  }, [openChatRevision]);
  const steps = guestCheckoutProgressSteps(status);
  const current = steps.find((step) => step.state === 'current') ?? steps.at(-1);
  const finished = Boolean(status.progress?.finalizedAt);
  const recipient = status.chat?.receptionist;
  const currentCopy = current ? presentation[!finished && current.id === 'completed' ? 'reception' : current.id] : null;
  return (
    <YStack flex={1} minHeight={0} gap={8}>
      <UnderlineChoice
        label={t('Chi tiết yêu cầu')}
        value={tab}
        onValueChange={setTab}
        options={[
          { value: 'detail', label: t('Chi tiết') },
          { value: 'chat', label: t('Trao đổi') },
        ]}
      />
      <YStack flex={1} minHeight={0} gap={12} display={tab === 'detail' ? 'flex' : 'none'}>
        <Card padding={12} gap={12} flexShrink={0}>
          <ProgressSteps
            label={t('Tiến độ trả phòng')}
            steps={steps.map((step) => ({
              id: step.id,
              label: t(presentation[step.id].label),
              icon: presentation[step.id].icon,
              tone: step.state === 'complete' ? 'done' : step.state === 'current' ? 'current' : 'upcoming',
              animate: !finished,
            }))}
          />
        </Card>
        <Card padding={14} gap={10} flexShrink={0}>
          <Text fontSize={17} lineHeight={22} fontWeight="700" color="$actionTextThemed">
            {finished ? t('Đã trả phòng') : currentCopy ? t(currentCopy.label) : t('Đã gửi yêu cầu')}
          </Text>
          <Text role="status" fontSize={14} lineHeight={20}>
            {status.progress && currentCopy
              ? t(currentCopy.description)
              : t('Lễ tân đang làm thủ tục trả phòng cho bạn.')}
          </Text>
          <XStack gap={6} alignItems="center">
            <Clock size={14} color="$muted" aria-hidden />
            <Text fontSize={12} lineHeight={16} muted>
              {formatTime(status.initiatedAt, locale)}
            </Text>
          </XStack>
          {status.progress?.invoicePrintedAt && (
            <Text fontSize={12} lineHeight={16} muted>
              {t('Hóa đơn đã được in lúc {0}', formatTime(status.progress.invoicePrintedAt, locale))}
            </Text>
          )}
          {readError && (
            <YStack gap={4}>
              <Text fontSize={12} lineHeight={16} muted>
                {t('Chưa đọc được trạng thái trả phòng. Vui lòng thử lại.')}
              </Text>
              {refresh && (
                <Button intent="ghost" compactAction onPress={refresh}>
                  {t('Thử lại')}
                </Button>
              )}
            </YStack>
          )}
        </Card>
      </YStack>
      <YStack flex={1} minHeight={0} display={tab === 'chat' ? 'flex' : 'none'}>
        <XStack
          gap={8}
          padding={8}
          alignItems="center"
          backgroundColor="$subtle"
          borderRadius="$radius.surface"
          flexShrink={0}
        >
          <UserRound size={20} color="$actionTextThemed" aria-hidden />
          <YStack flex={1} minWidth={0}>
            <Text fontSize={14} lineHeight={20} fontWeight="600">
              {recipient ? recipient.name : t('Chờ lễ tân phụ trách')}
            </Text>
            {recipient && (
              <Text fontSize={12} lineHeight={16} muted>
                {status.chat?.readOnly
                  ? t('Yêu cầu đã đóng. Bạn có thể xem lại trao đổi.')
                  : t('Lễ tân phụ trách trả phòng')}
              </Text>
            )}
          </YStack>
        </XStack>
        {status.chat && renderConversation ? (
          renderConversation(active && tab === 'chat')
        ) : (
          <YStack flex={1} minHeight={0} alignItems="center" justifyContent="center" gap={12} padding={12}>
            <ServiceStateIllustration kind="request" compact />
            <Text fontSize={14} lineHeight={20} textAlign="center" muted>
              {t('Bạn có thể nhắn tin ngay khi lễ tân nhận yêu cầu trả phòng.')}
            </Text>
          </YStack>
        )}
      </YStack>
    </YStack>
  );
}
