import { isWeb, XStack, YStack } from 'tamagui';
import { ArrowRight } from '../icons';
import { BlockingDialogFrame } from './blocking-dialog-frame';
import { GateArtwork } from './gate-artwork';
import { Button } from './button';
import { Text } from './typography';
import { ToastNotice } from './toast';

/** Presentation only: apps supply translated copy, the server decision and their existing sign-out flow. */
export function SubscriptionGateDialog({
  title,
  body,
  hint,
  chooseLabel,
  switchLabel,
  signOutLabel,
  onChoose,
  onSwitch,
  onSignOut,
  busy = false,
  error,
  errorEvent,
}: {
  title: string;
  body: string;
  hint?: string;
  chooseLabel?: string;
  /** Offered only to an Owner with several hotels: returns to the hotel picker instead of dead-ending on this one. */
  switchLabel?: string;
  signOutLabel: string;
  onChoose?: () => void;
  onSwitch?: () => void;
  onSignOut: () => void;
  busy?: boolean;
  error?: string;
  errorEvent?: unknown;
}) {
  const compact = !isWeb;
  return (
    <BlockingDialogFrame title={title}>
      <XStack
        minHeight={compact ? undefined : 374}
        flexDirection={compact ? 'column' : 'row'}
        $compact={{ flexDirection: 'column', minHeight: 0 }}
      >
        <YStack
          width={compact ? '100%' : '41%'}
          flexShrink={0}
          alignItems="center"
          justifyContent="center"
          padding={compact ? 26 : 16}
          paddingTop={compact ? 28 : 16}
          paddingBottom={compact ? 8 : 16}
          backgroundColor={compact ? '$background' : '$operationsSurfaceSubtleThemed'}
          $compact={{ width: '100%', padding: 26, paddingTop: 28, paddingBottom: 8, backgroundColor: '$background' }}
        >
          <YStack
            width="100%"
            maxWidth={compact ? 264 : 320}
            aspectRatio={220 / 150}
            flexShrink={0}
            $compact={{ maxWidth: 264 }}
          >
            <GateArtwork kind="subscription" />
          </YStack>
        </YStack>
        <YStack
          flexGrow={compact ? 0 : 1}
          flexBasis={compact ? 'auto' : 0}
          flexShrink={0}
          minWidth={0}
          justifyContent="center"
          padding={compact ? 26 : 42}
          paddingTop={compact ? 12 : 42}
          paddingBottom={compact ? 28 : 42}
          gap={compact ? 0 : 20}
          $compact={{
            padding: 26,
            paddingTop: 12,
            paddingBottom: 28,
            gap: 0,
            flexGrow: 0,
            flexBasis: 'auto',
            alignItems: 'center',
          }}
        >
          <Text
            role="heading"
            aria-level={2}
            accessibilityRole="header"
            margin={0}
            fontSize={compact ? 23 : 28}
            lineHeight={compact ? 29 : 36}
            maxWidth={compact ? 180 : undefined}
            fontWeight="700"
            textAlign={compact ? 'center' : 'left'}
            $compact={{ fontSize: 23, lineHeight: 29, textAlign: 'center', maxWidth: 180 }}
          >
            {title}
          </Text>
          <YStack gap={8} marginTop={compact ? 10 : 0} $compact={{ marginTop: 10 }}>
            <Text
              fontSize={15}
              lineHeight={compact ? 23 : 25}
              muted
              textAlign={compact ? 'center' : 'left'}
              $compact={{ textAlign: 'center', lineHeight: 23 }}
            >
              {body}
            </Text>
            {hint && (
              <Text
                fontSize={15}
                lineHeight={compact ? 23 : 25}
                muted
                textAlign={compact ? 'center' : 'left'}
                $compact={{ textAlign: 'center', lineHeight: 23 }}
              >
                {hint}
              </Text>
            )}
          </YStack>
          {error && (
            <ToastNotice tone="error" eventKey={errorEvent}>
              {error}
            </ToastNotice>
          )}
          <XStack
            gap={12}
            marginTop={compact ? 24 : 10}
            flexDirection={compact ? 'column' : 'row'}
            width={compact ? '100%' : undefined}
            $compact={{ flexDirection: 'column', width: '100%', marginTop: 24 }}
          >
            {onChoose && chooseLabel && (
              <Button
                height={48}
                borderRadius={10}
                paddingHorizontal={26}
                minWidth={146}
                fontSize={15}
                fontWeight="600"
                disabled={busy}
                onPress={onChoose}
              >
                {chooseLabel}
                <ArrowRight size={18} color="$primaryForeground" />
              </Button>
            )}
            {onSwitch && switchLabel && (
              <Button
                height={48}
                borderRadius={10}
                paddingHorizontal={24}
                minWidth={124}
                fontSize={15}
                fontWeight="600"
                intent="outline"
                color="$actionMutedThemed"
                disabled={busy}
                onPress={onSwitch}
              >
                {switchLabel}
              </Button>
            )}
            <Button
              height={48}
              borderRadius={10}
              paddingHorizontal={24}
              minWidth={124}
              fontSize={15}
              fontWeight="600"
              intent={onChoose ? 'outline' : 'primary'}
              color={onChoose ? '$actionMutedThemed' : '$primaryForeground'}
              disabled={busy}
              onPress={onSignOut}
            >
              {signOutLabel}
            </Button>
          </XStack>
        </YStack>
      </XStack>
    </BlockingDialogFrame>
  );
}
