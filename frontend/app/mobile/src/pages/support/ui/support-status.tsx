import { Badge } from '@di/ui';
import { supportStatusLabels, type TicketStatus } from '@repo/entities/support';
import { useMobileText } from '../../../shared/lib';
export function SupportStatus({ status }: { status: TicketStatus }) {
  const { message } = useMobileText();
  return (
    <Badge
      alignSelf="center"
      fontSize={12}
      lineHeight={16}
      fontWeight="600"
      paddingHorizontal={9}
      paddingVertical={4}
      borderRadius={999}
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
      {message(supportStatusLabels[status])}
    </Badge>
  );
}
