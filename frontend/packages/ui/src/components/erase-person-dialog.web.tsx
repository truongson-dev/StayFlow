import type { ReactNode } from 'react';
import { EraseGuestIllustration } from '../assets/illustrations/erase-guest.web';
import { TriangleAlert } from '../icons';
import { XStack } from 'tamagui';
import { Button } from './button';
import { ContentDialog } from './option-dialog.web';
import { Text } from './typography';

/**
 * Asks the desk to confirm erasing a person's personal data at their own request. The caller words every line; the
 * dialog owns only the layout: illustration, title, who this is for, the one-way warning, and the two actions.
 * Dismissing is the Cancel action, so the dialog has no X, and it stays put while the erasure is in flight.
 */
export function ErasePersonDialog({
  title,
  description,
  warning,
  confirmLabel,
  busyLabel,
  cancelLabel,
  busy,
  notice,
  onConfirm,
  onCancel,
}: {
  title: string;
  description: string;
  warning: string;
  confirmLabel: string;
  busyLabel: string;
  cancelLabel: string;
  busy: boolean;
  /** A failed erasure's toast: it must live inside this dialog, since a modal hides everything outside it. */
  notice?: ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <ContentDialog
      title={title}
      closeLabel={cancelLabel}
      onClose={onCancel}
      closePlacement="none"
      closeDisabled={busy}
      maxWidth={440}
      hero={<EraseGuestIllustration />}
      footer={
        <XStack gap={12} justifyContent="flex-end" flexWrap="wrap">
          <Button intent="outline" disabled={busy} onPress={onCancel}>
            {cancelLabel}
          </Button>
          <Button intent="danger" disabled={busy} onPress={onConfirm}>
            {busy ? busyLabel : confirmLabel}
          </Button>
        </XStack>
      }
    >
      <Text muted textAlign="center">
        {description}
      </Text>
      {notice}
      <XStack gap={8} alignItems="center" justifyContent="center">
        <TriangleAlert size={18} color="$actionDangerTextThemed" />
        <Text color="$actionDangerTextThemed">{warning}</Text>
      </XStack>
    </ContentDialog>
  );
}
