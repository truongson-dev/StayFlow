import { ChoicePicker, Text, User, XStack, YStack } from '@di/ui';
import { documentTypeLabels } from '@repo/entities/checkin-group';
import type { SameGuestAnswer, SameGuestQuestion } from '@repo/features/check-in-stay';
import { translateUi, useUiLanguage } from '@/shared/lib';

const answers: readonly { value: SameGuestAnswer; label: string }[] = [
  { value: 'same', label: 'Đúng, là người này' },
  { value: 'other', label: 'Không, người khác' },
];

/**
 * The desk's question when a QR declarer may be the guest the booking names: one profile for one person. It states
 * both sides, then waits for an answer; nothing is preselected, and the form words the problem while it is open.
 * [busy] freezes the answer while the check-in is being sent.
 */
export function SameGuestQuestionCard({
  question,
  answer,
  busy,
  onAnswer,
}: {
  question: SameGuestQuestion;
  answer: SameGuestAnswer | null;
  busy: boolean;
  onAnswer: (answer: SameGuestAnswer) => void;
}) {
  useUiLanguage();
  const title = translateUi(
    question.holder === 'staying'
      ? 'Người khai báo có phải người ở không?'
      : 'Người khai báo có phải người đặt phòng không?',
  );
  const { document } = question.declared;
  return (
    <YStack gap="$md" padding="$md" borderRadius="$md" backgroundColor="$operationsInfoSurfaceThemed">
      <XStack alignItems="center" gap="$sm">
        <User size={20} color="$primary" />
        <Text flex={1} fontWeight="700">
          {title}
        </Text>
      </XStack>
      <XStack gap="$md" alignItems="flex-start" flexWrap="wrap">
        <YStack flex={1} minWidth={130} gap="$xs">
          <Text color="$muted">{translateUi('Trong đặt phòng')}</Text>
          <Text fontWeight="600">{question.bookedName}</Text>
        </YStack>
        <YStack flex={1} minWidth={130} gap="$xs">
          <Text color="$muted">{translateUi('Vừa khai báo')}</Text>
          <Text fontWeight="600">{question.declared.fullName}</Text>
          {document && (
            <Text color="$muted">{`${translateUi(documentTypeLabels[document.type])} ...${document.tail}`}</Text>
          )}
        </YStack>
      </XStack>
      <ChoicePicker
        label={title}
        value={answer ?? ''}
        disabled={busy}
        options={answers.map((choice) => ({ value: choice.value, label: translateUi(choice.label) }))}
        onValueChange={onAnswer}
      />
    </YStack>
  );
}
