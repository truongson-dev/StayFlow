import { useState } from 'react';
import { Button, Text, Tooltip, TriangleAlert } from '@di/ui';
import { useConsoleText } from '@/shared/i18n';

/** The warning with the number of room stays that still have no room number; it opens the list of them. */
export function UnassignedRoomsIndicator({
  count,
  onPress,
}: {
  /** `undefined` while the read has not answered. */
  count: number | undefined;
  onPress: () => void;
}) {
  const { t } = useConsoleText();
  const [open, setOpen] = useState(false);
  const warned = !!count;
  const unassignedDescription = count
    ? t('Đã có hạng phòng và ngày lưu trú nhưng chưa gán số phòng cụ thể. Số lượng tính trên mọi tuần và mọi bộ lọc.')
    : t('Không có lượt phòng nào chưa xếp.');
  return (
    <Tooltip
      open={open}
      onOpenChange={setOpen}
      focus={{ enabled: true, visibleOnly: true }}
      placement="bottom-end"
      delay={{ open: 200, close: 0 }}
      offset={8}
    >
      <Tooltip.Trigger asChild aria-expanded={undefined}>
        <Button
          intent="muted"
          compactAction
          borderWidth={0}
          gap={6}
          aria-label={t('Chưa xếp phòng · {0}', count ?? 0)}
          aria-description={unassignedDescription}
          aria-haspopup="dialog"
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onPress={() => {
            setOpen(false);
            onPress();
          }}
        >
          <TriangleAlert size={18} strokeWidth={1.6} color={warned ? '$operationsWarningTextThemed' : '$muted'} />
          <Text fontSize={13} fontWeight="600" color={warned ? '$operationsWarningTextThemed' : '$muted'}>
            {count ?? '–'}
          </Text>
        </Button>
      </Tooltip.Trigger>
      <Tooltip.Content maxWidth={300} padding={12} gap={6} borderRadius={8} borderWidth={0} backgroundColor="$color">
        <Text fontSize={12} fontWeight="600" color="$background">
          {t('Chưa xếp phòng · {0}', count ?? 0)}
        </Text>
        <Text fontSize={12} lineHeight={18} color="$background">
          {unassignedDescription}
        </Text>
        <Text fontSize={11} color="$background" opacity={0.75}>
          {t('Nhấn để xem danh sách.')}
        </Text>
      </Tooltip.Content>
    </Tooltip>
  );
}
