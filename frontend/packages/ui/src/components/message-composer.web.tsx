import { useId, useRef, useLayoutEffect, useState } from 'react';
import { ScrollView, Spinner, XStack, YStack } from 'tamagui';
import { Button } from './button';
import { Input } from './input';
import { ContentActionCard } from './content-action-card';
import { Text } from './typography';
import { Plus, Send, X, Play, Paperclip } from '../icons';
import { activeMention, matchingMentions, retainedMentions, type ComposerMention } from './message-composer-mentions';
import { useUiText } from '../i18n/use-ui-text';

/** Browser composer; file validation, previews and sending belong to the caller. */
export function MessageComposer({
  value,
  disabled: disabledProp,
  loading = false,
  empty,
  accept,
  hint,
  attachments,
  onChange,
  onFiles,
  onRemove,
  onPreview,
  onSend,
  placeholder,
  labels,
  alignment = 'default',
  inputHeight = 56,
  presentation = 'default',
  sendDisabled,
  mentionOptions = [],
  mentionedIds = [],
  mentionListLabel,
}: {
  mentionOptions?: readonly ComposerMention[];
  mentionedIds?: readonly string[];
  mentionListLabel?: string;
  alignment?: 'default' | 'flush';
  presentation?: 'default' | 'guest' | 'compact' | 'desktop';
  /** Lets a caller retain a saved-content attachment retry while the editor stays frozen. */
  sendDisabled?: boolean;
  /** Keep complete text lines visible when an application's body typography is larger. */
  inputHeight?: number;
  labels?: { input: string; attach: string; send: string; sending: string; remove(name: string): string };
  placeholder: string;
  value: string;
  disabled: boolean;
  loading?: boolean;
  /** Nothing typed and nothing attached: Send stays disabled, the one validity lock forms keep (owner Q2). */
  empty?: boolean;
  accept: string;
  hint: string;
  attachments: readonly { name: string; url?: string; mediaType: string }[];
  onChange: (value: string, mentionedIds?: string[]) => void;
  onFiles: (files: FileList | null) => void;
  onRemove: (index: number) => void;
  onPreview?: (index: number) => void;
  onSend: () => void;
}) {
  const canSend = !empty;
  const guest = presentation === 'guest';
  const compact = presentation === 'compact';
  const desktop = presentation === 'desktop';
  const editor = useRef<HTMLTextAreaElement>(null);
  const pendingSelection = useRef<{ value: string; caret: number } | null>(null);
  const [caret, setCaret] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const [focused, setFocused] = useState(false);
  const [selected, setSelected] = useState(0);
  const trigger = activeMention(value, caret);
  const options =
    !disabledProp && !loading && focused && !dismissed && trigger && mentionedIds.length < 50
      ? matchingMentions(mentionOptions, trigger.query)
      : [];
  const selectedIndex = Math.min(selected, Math.max(0, options.length - 1));
  const choose = (option: ComposerMention) => {
    const currentValue = editor.current?.value ?? value;
    const currentTrigger = activeMention(currentValue, editor.current?.selectionStart ?? caret);
    if (!currentTrigger) return;
    const inserted = `@${option.label} `;
    const next = currentValue.slice(0, currentTrigger.start) + inserted + currentValue.slice(currentTrigger.end);
    if (next.length > 10000) return;
    pendingSelection.current = { value: next, caret: currentTrigger.start + inserted.length };
    onChange(next, Array.from(new Set([...retainedMentions(next, mentionedIds, mentionOptions), option.id])));
    setDismissed(true);
  };
  // Restore the caret with this controlled value's commit, before another edit can arrive.
  // A delayed animation frame can otherwise overwrite the selection of a newer draft.
  useLayoutEffect(() => {
    const selection = pendingSelection.current;
    if (!selection) return;
    pendingSelection.current = null;
    if (value !== selection.value) return;
    editor.current?.focus();
    editor.current?.setSelectionRange(selection.caret, selection.caret);
    setCaret(selection.caret);
  }, [value]);
  useLayoutEffect(() => {
    const node = editor.current;
    if ((!compact && !desktop) || !node) return;
    const resize = () => {
      const min = desktop ? 44 : 40;
      const max = desktop ? Math.max(min, Math.min(200, window.innerHeight * 0.3)) : 120;
      node.style.height = `${min}px`;
      const height = Math.max(min, node.scrollHeight);
      node.style.height = `${Math.min(max, height)}px`;
      node.style.overflowY = height > max ? 'auto' : 'hidden';
    };
    resize();
    let width = node.clientWidth;
    const observer = new ResizeObserver(() => {
      if (width !== node.clientWidth) {
        width = node.clientWidth;
        resize();
      }
    });
    observer.observe(node);
    window.addEventListener('resize', resize);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, [compact, desktop, value]);
  const t = useUiText();
  const disabled = disabledProp || loading;
  const id = useId();
  const picker = useRef<HTMLInputElement>(null);
  return (
    <YStack
      borderTopWidth={guest || desktop ? 0 : 1}
      borderColor="$borderColor"
      backgroundColor="$background"
      padding={guest || compact ? 8 : desktop ? 0 : '$md'}
      paddingHorizontal={alignment === 'flush' || desktop ? 0 : guest || compact ? 8 : '$md'}
      gap="$sm"
      flexShrink={0}
    >
      {attachments.length > 0 && (
        <ScrollView horizontal maxHeight={88}>
          <XStack gap="$sm">
            {attachments.map((attachment, index) => {
              if (desktop)
                return (
                  <XStack
                    key={`${attachment.name}-${index}`}
                    alignItems="center"
                    gap="$xs"
                    paddingHorizontal="$sm"
                    borderWidth={1}
                    borderColor="$borderColor"
                    borderRadius="$radius.surface"
                    backgroundColor="$surfaceWhiteThemed"
                  >
                    <Paperclip size={14} color="$actionTextThemed" />
                    <Text variant="caption" numberOfLines={1} maxWidth={180}>
                      {attachment.name}
                    </Text>
                    <Button
                      intent="ghost"
                      iconOnly
                      aria-label={labels?.remove(attachment.name) ?? t('Bỏ tệp {0}', attachment.name)}
                      disabled={disabled}
                      onPress={() => onRemove(index)}
                    >
                      <X size={14} color="$actionTextThemed" />
                    </Button>
                  </XStack>
                );
              const thumbnail = (
                <YStack
                  width={72}
                  height={72}
                  borderRadius={guest || attachment.mediaType.startsWith('image/') ? '$field' : undefined}
                  overflow="hidden"
                  backgroundColor="$subtle"
                >
                  {attachment.url && attachment.mediaType.startsWith('image/') ? (
                    <img
                      src={attachment.url}
                      alt={attachment.name}
                      width={72}
                      height={72}
                      style={{ display: 'block', objectFit: 'cover' }}
                    />
                  ) : (
                    <YStack
                      width={72}
                      height={72}
                      justifyContent="center"
                      alignItems={guest ? 'center' : undefined}
                      padding={guest ? 4 : '$sm'}
                    >
                      {guest && attachment.mediaType.startsWith('video/') && (
                        <Play size={20} aria-hidden color="$actionTextThemed" />
                      )}
                      <Text variant="caption" numberOfLines={guest ? 2 : 3}>
                        {attachment.name}
                      </Text>
                    </YStack>
                  )}
                </YStack>
              );
              return (
                <XStack
                  key={`${attachment.name}-${index}`}
                  alignItems={guest ? 'flex-end' : 'center'}
                  gap="$xs"
                  position="relative"
                  {...(guest ? { width: 88, height: 88, flexShrink: 0 } : {})}
                >
                  {onPreview ? (
                    <ContentActionCard
                      appearance="plain"
                      accessibilityLabel={attachment.name}
                      disabled={disabled || !attachment.url}
                      onPress={() => onPreview(index)}
                    >
                      {thumbnail}
                    </ContentActionCard>
                  ) : (
                    thumbnail
                  )}
                  <Button
                    intent="ghost"
                    iconOnly
                    compactIcon={guest}
                    // Intentional corner overlay: the 88px tile keeps the 44px remove target clear of the 72px preview center.
                    {...(guest ? { position: 'absolute' as const, top: 0, right: 0 } : {})}
                    aria-label={labels?.remove(attachment.name) ?? t('Bỏ tệp {0}', attachment.name)}
                    disabled={disabled}
                    onPress={() => onRemove(index)}
                  >
                    {guest ? (
                      <YStack backgroundColor="$background" borderRadius="$radius.circle" padding={3}>
                        <X size={18} color="$actionTextThemed" />
                      </YStack>
                    ) : (
                      <X color="$actionTextThemed" />
                    )}
                  </Button>
                </XStack>
              );
            })}
          </XStack>
        </ScrollView>
      )}
      {attachments.length > 0 && (
        <Text variant="caption" muted>
          {hint}
        </Text>
      )}
      <input
        ref={picker}
        id={`${id}-files`}
        type="file"
        multiple
        accept={accept}
        aria-label={labels?.attach ?? t('Ảnh hoặc video')}
        disabled={disabled}
        style={{ display: 'none' }}
        onChange={(event) => {
          onFiles(event.currentTarget.files);
          event.currentTarget.value = '';
        }}
      />
      {desktop ? (
        <YStack gap="$sm" minWidth={0}>
          {options.length > 0 && (
            <YStack
              id={`${id}-mentions`}
              // React Native's role union omits listbox; the web DOM receives the actual role.
              role={'listbox' as 'list'}
              aria-label={mentionListLabel}
              maxHeight={220}
              overflow="scroll"
              borderWidth={1}
              borderColor="$borderColor"
              borderRadius="$radius.surface"
              padding={4}
            >
              {options.map((option, index) => (
                <Button
                  key={option.id}
                  id={`${id}-mention-${index}`}
                  role="option"
                  aria-selected={index === selectedIndex}
                  intent="ghost"
                  justifyContent="flex-start"
                  height="auto"
                  minHeight={44}
                  backgroundColor={index === selectedIndex ? '$subtle' : undefined}
                  onPointerDown={(event) => event.preventDefault()}
                  onPress={() => choose(option)}
                >
                  <YStack alignItems="flex-start" minWidth={0}>
                    <Text numberOfLines={1}>@{option.label}</Text>
                    {option.description && (
                      <Text variant="caption" muted>
                        {option.description}
                      </Text>
                    )}
                  </YStack>
                </Button>
              ))}
            </YStack>
          )}
          <XStack gap="$sm" alignItems="flex-end" minWidth={0}>
            <Button
              intent="ghost"
              iconOnly
              aria-label={labels?.attach ?? t('Thêm ảnh hoặc video')}
              disabled={disabled}
              onPress={() => picker.current?.click()}
            >
              <Paperclip color="$actionTextThemed" />
            </Button>
            <Input
              render="textarea"
              ref={(node) => {
                editor.current = node as HTMLTextAreaElement | null;
              }}
              rows={1}
              id={`${id}-body`}
              aria-label={labels?.input ?? t('Tin nhắn')}
              aria-autocomplete={mentionOptions.length ? 'list' : undefined}
              aria-controls={options.length ? `${id}-mentions` : undefined}
              aria-activedescendant={options.length ? `${id}-mention-${selectedIndex}` : undefined}
              flex={1}
              minWidth={0}
              minHeight={44}
              height={44}
              maxHeight={200}
              borderRadius="$radius.surface"
              maxLength={10000}
              style={{ resize: 'none', boxSizing: 'border-box', lineHeight: '20px', padding: '11px 12px' }}
              value={value}
              disabled={disabled}
              placeholder={placeholder}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              onSelect={() => setCaret(editor.current?.selectionStart ?? 0)}
              onChangeText={(next) => {
                pendingSelection.current = null;
                setCaret(editor.current?.selectionStart ?? next.length);
                setDismissed(false);
                setSelected(0);
                onChange(next, retainedMentions(next, mentionedIds, mentionOptions));
              }}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
                if (options.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
                  event.preventDefault();
                  setSelected((selectedIndex + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length);
                } else if (options.length && event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  choose(options[selectedIndex]!);
                } else if (event.key === 'Escape') {
                  if (options.length) {
                    event.preventDefault();
                    event.stopPropagation();
                    setDismissed(true);
                  }
                } else if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  if (!(sendDisabled ?? (disabled || !canSend))) onSend();
                }
              }}
            />
            <Button
              iconOnly
              aria-busy={loading}
              aria-label={loading ? (labels?.sending ?? t('Đang gửi tin nhắn')) : (labels?.send ?? t('Gửi tin nhắn'))}
              disabled={sendDisabled ?? (disabled || !canSend)}
              onPress={onSend}
            >
              {loading ? <Spinner size="small" color="$primaryForeground" /> : <Send color="$primaryForeground" />}
            </Button>
          </XStack>
        </YStack>
      ) : (
        <XStack gap="$sm" alignItems={guest || compact || alignment === 'flush' ? 'center' : 'flex-end'}>
          <Button
            intent={compact ? 'ghost' : guest ? 'secondary' : 'outline'}
            compactIcon={guest}
            iconOnly
            aria-label={labels?.attach ?? t('Thêm ảnh hoặc video')}
            disabled={disabled}
            onPress={() => picker.current?.click()}
          >
            <Plus color="$actionTextThemed" />
          </Button>
          <Input
            render="textarea"
            ref={
              compact
                ? (node) => {
                    editor.current = node as HTMLTextAreaElement | null;
                  }
                : undefined
            }
            rows={compact ? 1 : 2}
            style={
              compact
                ? { resize: 'none', boxSizing: 'border-box', lineHeight: '20px', padding: '10px 12px' }
                : guest
                  ? { resize: 'none' }
                  : undefined
            }
            id={`${id}-body`}
            aria-label={labels?.input ?? t('Tin nhắn')}
            flex={1}
            minHeight={compact ? 40 : 44}
            height={compact ? 40 : inputHeight}
            maxHeight={120}
            borderRadius={compact ? 20 : '$radius.surface'}
            {...(compact ? { borderWidth: 0, backgroundColor: '$mobileMessageDateSurface' } : {})}
            maxLength={10000}
            value={value}
            disabled={disabled}
            placeholder={placeholder}
            onChangeText={onChange}
          />
          <Button
            intent={compact ? 'ghost' : undefined}
            compactIcon={guest}
            iconOnly
            aria-busy={loading}
            aria-label={loading ? (labels?.sending ?? t('Đang gửi tin nhắn')) : (labels?.send ?? t('Gửi tin nhắn'))}
            disabled={sendDisabled ?? (disabled || !canSend)}
            onPress={onSend}
          >
            {loading ? (
              <Spinner size="small" color={compact ? '$primary' : '$primaryForeground'} />
            ) : (
              <Send color={compact ? '$primary' : '$primaryForeground'} />
            )}
          </Button>
        </XStack>
      )}
    </YStack>
  );
}
