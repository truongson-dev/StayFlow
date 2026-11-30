import { ToastNotice, CheckCircle, Text, YStack, type ToastTone } from '@di/ui';
import { LayoutButton } from '@di/ui/marketing.web';

/** Replaces the form once a registration is stored; the customer never needs the internal request code. */
export function TrialRequestSuccess({
  title,
  text,
  again,
  onAgain,
}: {
  title: string;
  text: string;
  again: string;
  onAgain: () => void;
}) {
  return (
    <YStack alignItems="center" gap={16} paddingVertical={24}>
      <YStack
        width={64}
        height={64}
        borderRadius={999}
        alignItems="center"
        justifyContent="center"
        backgroundColor="$operationsSuccessSurfaceThemed"
      >
        <CheckCircle size={36} color="$operationsSuccessTextThemed" />
      </YStack>
      <Text render="h3" fontSize={22} lineHeight={28} fontWeight="700" textAlign="center">
        {title}
      </Text>
      <Text muted fontSize={15} lineHeight={24} textAlign="center" maxWidth={420}>
        {text}
      </Text>
      <YStack width="100%" maxWidth={260} paddingTop={8}>
        <LayoutButton noTextWrap intent="outline" onPress={onAgain}>
          {again}
        </LayoutButton>
      </YStack>
    </YStack>
  );
}

/**
 * Toast for the form's current state. Render one instance outside the form/thank-you switch: each state then replaces
 * the previous toast instead of stacking under it.
 */
export function TrialRequestNotice({ tone, text }: { tone: ToastTone; text: string }) {
  return <ToastNotice tone={tone}>{text}</ToastNotice>;
}
