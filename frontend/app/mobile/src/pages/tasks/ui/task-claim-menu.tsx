import { useState } from 'react';
import { Button, Stack, Text, XStack } from '@di/ui';
import { useMobileText } from '../../../shared/lib';
import { MobileDialog } from '../../../shared/ui';
import { TaskActionButtons, type TaskActionItem } from '../../../widgets/task-card';

/** Checkout inspection self-assignment keeps its confirmation before the supplied claim mutation. */
export function TaskClaimMenu({
  disabled,
  onClaim,
  actions,
}: {
  disabled: boolean;
  onClaim: () => void;
  actions?: readonly TaskActionItem[];
}) {
  const [open, setOpen] = useState(false);
  const { t } = useMobileText();
  const items: readonly TaskActionItem[] = actions ?? [{ kind: 'claim', label: t('Giao cho tôi') }];
  return (
    <>
      <TaskActionButtons
        actions={items.map((action) =>
          action.kind === 'claim'
            ? {
                ...action,
                disabled: disabled || action.disabled,
                hasPopup: 'dialog',
                expanded: open,
                onPress: () => setOpen(true),
              }
            : action,
        )}
      />
      {open && (
        <MobileDialog
          title={t('Giao cho tôi')}
          appearance="assignment"
          onClose={() => setOpen(false)}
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
                disabled={disabled}
                onPress={() => setOpen(false)}
              >
                <Text fontSize={14} lineHeight={20} fontWeight="bold" color="$mobileTextSecondary">
                  {t('Đóng')}
                </Text>
              </Button>
              <Stack flex={1.9} minWidth={0}>
                <TaskActionButtons
                  actions={[
                    {
                      kind: 'claim',
                      label: t('Giao cho tôi'),
                      disabled,
                      onPress: () => {
                        setOpen(false);
                        onClaim();
                      },
                    },
                  ]}
                />
              </Stack>
            </XStack>
          }
        >
          <Text fontSize={14} lineHeight={20} color="$mobileTextSecondary">
            {t('Bạn muốn nhận công việc kiểm tra trả phòng này?')}
          </Text>
        </MobileDialog>
      )}
    </>
  );
}
