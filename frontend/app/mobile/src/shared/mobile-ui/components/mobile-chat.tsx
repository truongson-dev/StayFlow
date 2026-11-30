import type { ReactNode } from 'react';
import { ScrollView, Spinner, XStack, YStack } from '../primitives';
import { mobilePhotoAsset, mobileSendAsset } from '../assets/index';
import { Button } from '@di/ui';
import { MobileChatInput } from '@di/ui';
import { MobileSubHeader } from './mobile-sub-header';
import { SvgAsset } from '@di/ui';
import { Text } from '@di/ui';

/** Mobile chat geometry; callers retain scrolling, queries and permissions. */
export const mobileChatLayout = { gutter: 16, messageGap: 18 } as const;

export function MobileChatHeader({
  title,
  subtitle,
  action,
  onBack,
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  action?: ReactNode;
  onBack?: () => void;
  children?: ReactNode;
}) {
  return (
    <YStack
      paddingTop={2}
      paddingHorizontal={12}
      gap={4}
      flexShrink={0}
      borderBottomWidth={0.5}
      borderColor="$borderColor"
      backgroundColor="$surfaceWhiteThemed"
    >
      <MobileSubHeader compact title={title} subtitle={subtitle} action={action} onBack={onBack} />
      {children}
    </YStack>
  );
}

export function MobileChatText({ children, selectable }: { children: ReactNode; selectable?: boolean }) {
  return (
    <Text fontSize={15} lineHeight={22} color="$mobileTextPrimary" selectable={selectable}>
      {children}
    </Text>
  );
}

/** Presentation only: file picking, upload retries and sending stay with each caller. */
export function MobileChatComposer({
  value,
  onChangeText,
  onSend,
  onAttach,
  attachDisabled = false,
  disabled = false,
  sending = false,
  empty,
  sendDisabled = false,
  editable = true,
  readOnlyMessage,
  placeholder,
  labels,
  children,
}: {
  value: string;
  onChangeText: (value: string) => void;
  onSend: () => void;
  onAttach?: () => void;
  attachDisabled?: boolean;
  disabled?: boolean;
  sending?: boolean;
  /** Nothing typed and nothing attached: Send stays disabled, the one validity lock forms keep (owner Q2). */
  empty?: boolean;
  /** Hold sending while keeping the local draft editable. */
  sendDisabled?: boolean;
  editable?: boolean;
  readOnlyMessage?: string;
  placeholder: string;
  labels: { input: string; attach: string; send: string };
  children?: ReactNode;
}) {
  const canSend = !empty && !sendDisabled;
  const busy = disabled || sending;
  return (
    <YStack
      paddingHorizontal={12}
      paddingVertical={4}
      gap={8}
      flexShrink={0}
      backgroundColor="$surfaceWhiteThemed"
      borderTopWidth={1}
      borderColor="$borderColor"
    >
      {children}
      {editable ? (
        <XStack gap={6} alignItems="center">
          {onAttach && (
            <Button
              intent="ghost"
              iconOnly
              disabled={busy || attachDisabled}
              accessibilityLabel={labels.attach}
              onPress={onAttach}
            >
              <SvgAsset asset={mobilePhotoAsset} width={20} height={20} />
            </Button>
          )}
          <MobileChatInput
            flex={1}
            value={value}
            onChangeText={onChangeText}
            placeholder={placeholder}
            accessibilityLabel={labels.input}
            disabled={busy}
          />
          <Button
            compactIcon
            backgroundColor="$mobileActionLink"
            borderWidth={0}
            disabled={busy || !canSend}
            accessibilityLabel={labels.send}
            accessibilityState={{ disabled: busy || !canSend, busy: sending }}
            hoverStyle={{ backgroundColor: '$mobileActionLink', opacity: 0.92 }}
            pressStyle={{ backgroundColor: '$operationsActionPressed', opacity: 1, scale: 0.96 }}
            onPress={onSend}
          >
            {sending ? <Spinner color="$surfaceWhite" /> : <SvgAsset asset={mobileSendAsset} width={24} height={24} />}
          </Button>
        </XStack>
      ) : readOnlyMessage ? (
        <Text fontSize={12} lineHeight={18} color="$muted" textAlign="center">
          {readOnlyMessage}
        </Text>
      ) : null}
    </YStack>
  );
}

/** A horizontal draft rail; callers own media previews, validation and removal. */
export function MobileChatAttachments({
  items,
  disabled,
  onRemove,
}: {
  items: readonly {
    name: string;
    preview?: ReactNode;
    detail: string;
    error?: string;
    removeLabel: string;
    removeAccessibilityLabel: string;
  }[];
  disabled: boolean;
  onRemove: (index: number) => void;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={{ gap: 10 }}>
      {items.map((item, index) => (
        <YStack key={index} width={112} gap={4}>
          {item.preview}
          <Text fontSize={12} numberOfLines={2}>
            {item.name}
          </Text>
          <Text fontSize={12} color="$muted">
            {item.detail}
          </Text>
          {item.error && (
            <Text fontSize={12} color="$actionDanger" accessibilityRole="alert">
              {item.error}
            </Text>
          )}
          <Button
            intent="outline"
            disabled={disabled}
            accessibilityLabel={item.removeAccessibilityLabel}
            onPress={() => onRemove(index)}
          >
            {item.removeLabel}
          </Button>
        </YStack>
      ))}
    </ScrollView>
  );
}
