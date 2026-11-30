import { Badge } from '@di/ui';
import { supportStatusLabels, type TicketStatus } from '@repo/entities/support';
import { translateMessage } from '@/shared/lib';
export function SupportStatus({ status }: { status: TicketStatus }) {
  return (
    <Badge
      alignSelf="center"
      flexShrink={0}
      fontSize={12}
      lineHeight={18}
      fontWeight="600"
      paddingHorizontal={9}
      paddingVertical={4}
      borderRadius={20}
      backgroundColor={
        status === 'COMPLETED'
          ? '$operationsSuccessSurfaceThemed'
          : status === 'OPEN'
            ? '$operationsWarningSurfaceThemed'
            : '$operationsInfoSurfaceThemed'
      }
      color={
        status === 'COMPLETED'
          ? '$operationsSuccessTextThemed'
          : status === 'OPEN'
            ? '$operationsWarningTextThemed'
            : '$operationsAccentThemed'
      }
    >
      {translateMessage(supportStatusLabels[status])}
    </Badge>
  );
}
