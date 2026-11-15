import {
  Button,
  Check,
  FieldGroup,
  InteractionRow,
  LoadFailedState,
  LoadingSkeleton,
  Stack,
  Text,
  ToastNotice,
  UserRound,
  X,
  XStack,
} from '@di/ui';
import { useMobileText } from '../../../shared/lib';
import { MobileDialog } from '../../../shared/ui';
import { MobileEmptyCard } from '../../../widgets/mobile-empty-card';

export function TaskAssignmentDialog({
  people,
  pending,
  failed,
  error,
  selectedId,
  busy,
  submitting,
  submitFailed,
  submitError,
  onSelect,
  onRetry,
  onClose,
  onConfirm,
}: {
  people: readonly { id: string; name: string }[] | undefined;
  pending: boolean;
  failed: boolean;
  error: unknown;
  selectedId: string | null;
  busy: boolean;
  submitting: boolean;
  submitFailed: boolean;
  submitError: unknown;
  onSelect: (id: string) => void;
  onRetry: () => void;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const { t, errorText } = useMobileText();
  const canConfirm = !busy && !pending && !failed && Boolean(people?.some((person) => person.id === selectedId));
  return (
    <MobileDialog
      title={t('Phân công công việc')}
      subtitle={t('Chọn nhân viên đang đủ điều kiện nhận yêu cầu này.')}
      appearance="assignment"
      onClose={onClose}
      footer={
        <XStack gap={10} alignItems="stretch">
          <Button
            intent="secondary"
            flex={1}
            minWidth={0}
            minHeight={50}
            height="auto"
            borderRadius={16}
            paddingHorizontal={10}
            paddingVertical={12}
            backgroundColor="$operationsSurfaceSubtleThemed"
            disabled={busy}
            onPress={onClose}
          >
            <Text fontSize={14} lineHeight={20} fontWeight="bold" color="$mobileTextSecondary">
              {t('Đóng')}
            </Text>
          </Button>
          <Button
            flex={1.9}
            minWidth={0}
            minHeight={50}
            height="auto"
            borderRadius={16}
            paddingHorizontal={10}
            paddingVertical={12}
            gap={6}
            disabled={!canConfirm}
            disabledStyle={{
              backgroundColor: '$operationsInactiveSurfaceThemed',
              opacity: 1,
            }}
            onPress={onConfirm}
          >
            <Check size={16} color={canConfirm ? '$primaryForeground' : '$mobileTextSecondary'} />
            <Text
              flexShrink={1}
              minWidth={0}
              fontSize={14}
              lineHeight={20}
              fontWeight="bold"
              textAlign="center"
              color={canConfirm ? '$primaryForeground' : '$mobileTextSecondary'}
            >
              {submitting ? t('Đang phân công…') : t('Xác nhận phân công')}
            </Text>
          </Button>
        </XStack>
      }
    >
      {pending && <LoadingSkeleton />}
      {failed && (
        <ToastNotice tone="error" eventKey={error} action={{ label: t('Tải lại nhân viên'), onPress: onRetry }}>
          {errorText(error)}
        </ToastNotice>
      )}
      {failed && !people && <LoadFailedState message={t('Chưa tải được danh sách nhân viên.')} onRetry={onRetry} />}
      {submitFailed && (
        <ToastNotice tone="error" eventKey={submitError}>
          {errorText(submitError)}
        </ToastNotice>
      )}
      {people && (
        <FieldGroup name="staffId" label={t('Phân công công việc')}>
          <Stack gap={8} accessibilityRole="radiogroup" accessibilityLabel={t('Phân công công việc')}>
            {!pending && !failed && people.length === 0 && (
              <MobileEmptyCard
                appearance="subtle"
                title={t('Chưa có nhân viên phù hợp trong ca')}
                hint={t('Hiện không có nhân viên đủ điều kiện nhận công việc này.')}
                icon={
                  <XStack alignItems="center">
                    <UserRound size={22} color="$actionWarningTextThemed" />
                    <Stack marginLeft={-4} marginTop={-10}>
                      <X size={11} color="$actionWarningTextThemed" />
                    </Stack>
                  </XStack>
                }
              />
            )}
            {people.map((person) => {
              const selected = selectedId === person.id;
              return (
                <InteractionRow
                  key={person.id}
                  paddingHorizontal={14}
                  paddingVertical={12}
                  minHeight={44}
                  borderRadius={16}
                  borderWidth={1}
                  borderColor={selected ? '$primary' : '$operationsBorderThemed'}
                  backgroundColor={selected ? '$operationsInfoSurfaceThemed' : '$surfaceWhiteThemed'}
                  gap={12}
                  alignItems="center"
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected, disabled: busy }}
                  disabled={busy}
                  onPress={() => onSelect(person.id)}
                >
                  <Text
                    flex={1}
                    minWidth={0}
                    fontSize={14}
                    lineHeight={20}
                    fontWeight="bold"
                    color="$mobileTextPrimary"
                  >
                    {person.name}
                  </Text>
                  <Stack
                    width={18}
                    height={18}
                    borderRadius="$circle"
                    borderWidth={1}
                    borderColor={selected ? '$primary' : '$mobileBorderMuted'}
                    backgroundColor={selected ? '$primary' : 'transparent'}
                    alignItems="center"
                    justifyContent="center"
                    flexShrink={0}
                  >
                    {selected && <Check size={12} color="$primaryForeground" />}
                  </Stack>
                </InteractionRow>
              );
            })}
          </Stack>
        </FieldGroup>
      )}
    </MobileDialog>
  );
}
