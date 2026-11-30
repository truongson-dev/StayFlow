import type { ReactNode } from 'react';
import { Bell, Button, Clock, Globe, Info, ListChecks, MessageSquareText, Stack, Text, XStack } from '@di/ui';
import { hasPermission, type MyAccess } from '@repo/entities/access';
import { takesTasks } from '@repo/entities/task';
import { useMobileIconFrame, useMobileText } from '../../../shared/lib';

type GuideSection = { id: string; icon: ReactNode; title: string; steps: string[]; note?: string };

/**
 * The in-app summary of the website's staff-app guide: only the parts this account can use, in the app's own
 * labels. The website keeps the full guide with screenshots and troubleshooting.
 */
export function SettingsGuide({
  access,
  staff,
  busy,
  onOpenWeb,
}: {
  access: MyAccess | undefined;
  /** Shifts belong to staff accounts only. */
  staff: boolean;
  busy: boolean;
  onOpenWeb: () => void;
}) {
  const { t } = useMobileText();
  const { darkFrame } = useMobileIconFrame();
  const voice = staff && hasPermission(access, 'communication.voice.use');
  const sections: GuideSection[] = [
    ...(staff
      ? [
          {
            id: 'shift',
            icon: <Clock size={20} color="$actionTextThemed" />,
            title: t('Ca làm việc'),
            steps: [
              t('Sau khi nhập mã xác minh, chọn thời lượng ca rồi bấm xác nhận.'),
              t('Mở lại ứng dụng giữa ca thì chọn tiếp tục ca hiện tại, không tạo ca mới.'),
              t('Hết ca, vào Cài đặt và chọn “Kết thúc ca làm”.'),
            ],
            note: t(
              'Đăng xuất khi đang trong ca có thể kết thúc luôn ca đó. Xem lại các việc đang phụ trách trước khi kết ca.',
            ),
          },
        ]
      : []),
    ...(hasPermission(access, 'task.task.read') && takesTasks(access?.roleCodes ?? [])
      ? [
          {
            id: 'tasks',
            icon: <ListChecks size={20} color="$actionTextThemed" />,
            title: t('Nhận và hoàn thành việc'),
            steps: [
              t('Mở Công việc › Chờ nhận, đọc kỹ nội dung và phòng rồi bấm “Nhận việc”.'),
              t('Việc đã nhận chuyển sang “Đang xử lý”, chỉ bạn phụ trách việc đó.'),
              t(
                'Làm xong, thêm ảnh hoặc video bằng chứng nếu cơ sở yêu cầu, chờ tải lên xong rồi bấm “Hoàn thành công việc”.',
              ),
              t('Xem lại việc đã xong theo ngày ở “Đã hoàn thành”.'),
            ],
            note: t('Hoàn thành việc dọn phòng không tự chuyển phòng sang “Sẵn sàng”.'),
          },
        ]
      : []),
    ...(hasPermission(access, 'communication.channel.read')
      ? [
          {
            id: 'channels',
            icon: <MessageSquareText size={20} color="$actionTextThemed" />,
            title: voice ? t('Kênh liên lạc và bộ đàm') : t('Kênh liên lạc'),
            steps: [
              t('Mở Kênh liên lạc ở Trang chủ để vào kênh nội bộ của bộ phận.'),
              ...(voice
                ? [
                    t('Bộ đàm: cho phép dùng micro, kết nối rồi nhấn giữ nút micro khi nói, thả ra khi nói xong.'),
                    t('Không nghe được: kiểm tra quyền micro, cùng kênh với đồng nghiệp và kết nối mạng.'),
                  ]
                : []),
            ],
          },
        ]
      : []),
    {
      id: 'notifications',
      icon: <Bell size={20} color="$actionTextThemed" />,
      title: t('Thông báo'),
      steps: [
        t('Bấm chuông để xem việc mới, việc được giao và tin nhắn mới trong kênh.'),
        t('Chỉ thông báo bạn bấm mở mới được tính là đã đọc.'),
        t('Âm thanh tùy theo cài đặt thông báo của Android, chỉnh trong “Âm thanh thông báo”.'),
      ],
    },
  ];

  return (
    <Stack gap={12}>
      {sections.map((section, index) => (
        <Stack
          key={section.id}
          gap={8}
          paddingTop={index ? 16 : 0}
          borderTopWidth={index ? 1 : 0}
          borderColor="$operationsBorderThemed"
        >
          <XStack gap={8} alignItems="center">
            <Stack
              aria-hidden
              width={34}
              height={34}
              borderRadius={8}
              backgroundColor="$operationsInfoSurfaceThemed"
              $theme-dark={darkFrame}
              alignItems="center"
              justifyContent="center"
            >
              {section.icon}
            </Stack>
            <Text flex={1} minWidth={0} fontSize={15} lineHeight={20} fontWeight="600" color="$operationsTextThemed">
              {section.title}
            </Text>
          </XStack>
          <Stack gap={6} role="list">
            {section.steps.map((step, number) => (
              <XStack key={step} gap={8} role="listitem">
                <Text width={18} fontSize={14} lineHeight={18} fontWeight="600" color="$actionTextThemed">
                  {number + 1}.
                </Text>
                <Text flex={1} minWidth={0} fontSize={14} lineHeight={18} color="$operationsTextThemed">
                  {step}
                </Text>
              </XStack>
            ))}
          </Stack>
          {section.note && (
            <XStack
              gap={8}
              padding={10}
              paddingHorizontal="$md"
              backgroundColor="$subtle"
              borderRadius="$surface"
              alignItems="flex-start"
            >
              <Info size={18} color="$operationsTextMutedThemed" />
              <Text flex={1} minWidth={0} fontSize={13} lineHeight={18} color="$operationsTextMutedThemed">
                {section.note}
              </Text>
            </XStack>
          )}
        </Stack>
      ))}
      <Button intent="outline" disabled={busy} onPress={onOpenWeb}>
        <Globe size={18} color="$actionTextThemed" />
        <Text color="$actionTextThemed">{t('Xem hướng dẫn đầy đủ trên web')}</Text>
      </Button>
    </Stack>
  );
}
