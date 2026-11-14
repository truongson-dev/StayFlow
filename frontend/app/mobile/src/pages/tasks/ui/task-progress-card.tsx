import {
  ArrowRight,
  Bell,
  Card,
  Check,
  Circle,
  Clipboard,
  ClipboardPen,
  DoorOpen,
  History,
  LoadFailedState,
  LoadingSkeleton,
  Pause,
  Play,
  RefreshCw,
  Stack,
  Text,
  ToastNotice,
  TriangleAlert,
  UserRound,
  Users,
  X,
  XStack,
} from '@di/ui';
import {
  taskActivityLabel,
  taskHandoverReason,
  taskRoutingTimelineReason,
  type TaskActivity,
} from '@repo/entities/task';
import { mobileDarkCardFrame, useMobileIconFrame, useMobileText } from '../../../shared/lib';
import { TaskReleaseIcon } from '../../../widgets/task-card';

const tones = {
  primary: { foreground: '$actionTextThemed', surface: '$mobileIconSurface', border: '$primary' },
  success: { foreground: '$primaryForeground', surface: '$primary', border: '$primary' },
  warning: {
    foreground: '$actionWarningTextThemed',
    surface: '$operationsWarningSurfaceThemed',
    border: '$actionWarningTextThemed',
  },
  danger: {
    foreground: '$actionDangerTextThemed',
    surface: '$operationsDangerSurfaceThemed',
    border: '$actionDangerTextThemed',
  },
  muted: {
    foreground: '$mobileTextSecondary',
    surface: '$operationsInactiveSurfaceThemed',
    border: '$mobileBorderMuted',
  },
} as const;

const appearances: Record<string, { Icon: typeof Clipboard; tone: keyof typeof tones }> = {
  created: { Icon: Clipboard, tone: 'primary' },
  edited: { Icon: ClipboardPen, tone: 'primary' },
  claim: { Icon: UserRound, tone: 'primary' },
  assign: { Icon: UserRound, tone: 'primary' },
  reassign: { Icon: Users, tone: 'primary' },
  complete: { Icon: Check, tone: 'success' },
  cancel: { Icon: X, tone: 'danger' },
  withdraw: { Icon: X, tone: 'danger' },
  escalated: { Icon: ArrowRight, tone: 'warning' },
  reminded: { Icon: Bell, tone: 'muted' },
  processing_reminded: { Icon: Bell, tone: 'muted' },
  processing_overdue: { Icon: TriangleAlert, tone: 'danger' },
  release: { Icon: TaskReleaseIcon, tone: 'warning' },
  deferred: { Icon: Pause, tone: 'warning' },
  resumed: { Icon: Play, tone: 'primary' },
  inspection_requested: { Icon: Clipboard, tone: 'primary' },
  inspection_rejected: { Icon: RefreshCw, tone: 'danger' },
  room_moved: { Icon: DoorOpen, tone: 'primary' },
};

/** Mobile activity history; query order remains unchanged for task ownership/completion helpers. */
export function TaskProgressCard({
  items,
  pending,
  failed,
  error,
  onRetry,
}: {
  items?: readonly TaskActivity[];
  pending: boolean;
  failed: boolean;
  error: unknown;
  onRetry: () => void;
}) {
  const { t, errorText } = useMobileText();
  const rows = [...(items ?? [])].sort(
    (a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt) || b.id.localeCompare(a.id),
  );
  return (
    <Card
      paddingHorizontal={14}
      paddingTop={10}
      paddingBottom={14}
      gap={16}
      borderRadius={16}
      borderWidth={0.5}
      borderColor="$mobileBorderMuted"
      backgroundColor="$surfaceWhiteThemed"
      shadowOpacity={0}
      elevation={0}
      $theme-dark={mobileDarkCardFrame}
    >
      <XStack alignItems="center" paddingBottom={10} borderBottomWidth={0.5} borderColor="$mobileBorderMuted" gap={8}>
        <History size={18} color="$primary" />
        <Text flex={1} fontSize={16} lineHeight={22} fontWeight="bold" color="$mobileTextPrimary">
          {t('Tiến trình xử lý')}
        </Text>
      </XStack>
      <Stack>
        {pending && <LoadingSkeleton rows={2} />}
        {failed && (
          <ToastNotice tone="error" eventKey={error}>
            {errorText(error)}
          </ToastNotice>
        )}
        {failed && !items && <LoadFailedState message={t('Chưa tải được tiến trình xử lý.')} onRetry={onRetry} />}
        {rows.map((item, index) => (
          <ProgressRow key={item.id} item={item} last={index === rows.length - 1} />
        ))}
        {items?.length === 0 && (
          <Text fontSize={14} lineHeight={20} color="$mobileTextSecondary">
            {t('Chưa có hoạt động.')}
          </Text>
        )}
      </Stack>
    </Card>
  );
}

function ProgressRow({ item, last }: { item: TaskActivity; last: boolean }) {
  const { message, formatDateTime } = useMobileText();
  const { Icon, tone } = appearances[item.action] ?? { Icon: Circle, tone: 'muted' as const };
  const colors = tones[tone];
  const { darkFrame } = useMobileIconFrame(
    tone === 'success'
      ? 'surfaceWhiteLiteral'
      : tone === 'warning'
        ? 'actionWarningTextThemed'
        : tone === 'danger'
          ? 'actionDangerTextThemed'
          : tone === 'muted'
            ? 'mobileTextSecondary'
            : 'actionTextThemed',
  );
  const routing = taskRoutingTimelineReason(item);
  const detail = [routing && message(routing), item.details.note ?? taskHandoverReason(item)]
    .filter(Boolean)
    .join(' · ');
  const timestamp = formatDateTime(item.occurredAt);
  const separator = timestamp.indexOf(' ');
  const time = separator < 0 ? timestamp : timestamp.slice(0, separator);
  const date = separator < 0 ? '' : timestamp.slice(separator + 1);
  return (
    <XStack gap={10} alignItems="stretch" minHeight={last ? 36 : 72}>
      <Stack width={28} flexShrink={0} alignItems="center" aria-hidden>
        <Stack
          width={28}
          height={28}
          borderRadius="$circle"
          backgroundColor={tone === 'success' ? '$mobileIconSurface' : 'transparent'}
          $theme-dark={{ backgroundColor: 'transparent' }}
          alignItems="center"
          justifyContent="center"
        >
          <Stack
            width={22}
            height={22}
            borderRadius="$circle"
            borderWidth={tone === 'success' ? 0.5 : 0}
            borderColor={colors.border}
            backgroundColor={colors.surface}
            $theme-dark={darkFrame}
            alignItems="center"
            justifyContent="center"
          >
            <Stack rotate={item.action === 'escalated' ? '-45deg' : '0deg'}>
              <Icon size={13} strokeWidth={tone === 'success' ? 2.2 : 1.6} color={colors.foreground} />
            </Stack>
          </Stack>
        </Stack>
        {!last && <Stack flex={1} width={1} minHeight={12} backgroundColor="$mobileBorderMuted" />}
      </Stack>
      <Stack flex={1} minWidth={0} gap={4} paddingTop={2} paddingBottom={last ? 0 : 24}>
        <Text fontSize={14} lineHeight={20} fontWeight="bold" color="$mobileTextPrimary">
          {message(taskActivityLabel(item))}
        </Text>
        {detail && (
          <Text fontSize={12} lineHeight={18} fontWeight="400" color="$mobileTextPrimary">
            {detail}
          </Text>
        )}
        <XStack flexWrap="wrap" gap={8} alignItems="baseline">
          <Text fontSize={12} lineHeight={18} fontWeight="400" color="$mobileTextPrimary">
            {time}
          </Text>
          {date && (
            <Text fontSize={12} lineHeight={18} fontWeight="400" color="$mobileTextPrimary">
              {date}
            </Text>
          )}
        </XStack>
      </Stack>
    </XStack>
  );
}
