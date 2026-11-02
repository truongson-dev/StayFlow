import { Button, Text, XStack } from '@di/ui';
import { useConsoleText } from '@/shared/i18n';

/**
 * Footer of one settings section (R5-15). Each section is its own resource with its own permission and, for
 * policies, its own email confirmation, so it saves on its own. The caller mounts the bar only while the section
 * has unsaved changes: it says so, offers to undo them and to save. A value that cannot be saved is explained
 * under its own field when Save is pressed (the section's `useForm`); the bar never locks for it.
 */
export function SectionSaveBar({
  busy = false,
  saveLabel,
  onDiscard,
  onSave,
}: {
  busy?: boolean;
  saveLabel?: string;
  onDiscard: () => void;
  onSave: () => void;
}) {
  const { t } = useConsoleText();
  return (
    <XStack flex={1} minWidth={0} alignItems="center" justifyContent="flex-end" gap={16} flexWrap="wrap">
      <Text flex={1} minWidth={200} fontSize={13} role="status" color="$muted">
        {t('Có thay đổi chưa lưu.')}
      </Text>
      <XStack gap={12}>
        <Button intent="outline" disabled={busy} onPress={onDiscard}>
          {t('Hoàn tác')}
        </Button>
        <Button disabled={busy} onPress={onSave}>
          {saveLabel ?? t('Lưu thay đổi')}
        </Button>
      </XStack>
    </XStack>
  );
}
