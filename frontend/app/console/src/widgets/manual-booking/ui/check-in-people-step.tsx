import { Button, FieldGroup, Plus, Text, Trash2, XStack, YStack } from '@di/ui';
import { manualPersonFields, useManualEntries } from '@repo/features/check-in-stay';
import { useConsoleText } from '@/shared/i18n';
import { OccupantFields } from '@/shared/ui';
import { CheckInStepHeading } from './check-in-step-parts';

/** Step 2: everyone staying in the room. The first block is the primary guest; "Làm đại diện" changes who that is. */
export function CheckInPeopleStep({
  manual,
  today,
  capacity,
  overCapacity,
  pending,
}: {
  manual: ReturnType<typeof useManualEntries>;
  today: string;
  capacity: { maxAdult: number; maxChildren: number } | undefined;
  /** Over capacity with no error of the form saying so yet. */
  overCapacity: boolean;
  pending: boolean;
}) {
  const { t } = useConsoleText();
  return (
    <YStack gap={20} minWidth={0}>
      <CheckInStepHeading
        title={t('Những ai sẽ ở phòng này?')}
        helper={
          capacity
            ? t('Sức chứa tối đa: {0} người lớn · {1} trẻ em', capacity.maxAdult, capacity.maxChildren)
            : undefined
        }
      />
      {manual.entries.map((entry, index) => (
        <OccupantFields
          key={entry.key}
          title={t(index === 0 ? 'Người ở {0} · Khách đại diện' : 'Người ở {0}', index + 1)}
          description={index === 0 ? t('Khai báo mọi người lưu trú, kể cả trẻ em. Địa chỉ từ 5 ký tự.') : undefined}
          action={
            (index > 0 || manual.canRemove) && (
              <XStack gap={8} alignItems="center">
                {index > 0 && (
                  <Button intent="link" disabled={pending} onPress={() => manual.promote(entry.key)}>
                    {t('Làm đại diện')}
                  </Button>
                )}
                {manual.canRemove && (
                  <Button
                    intent="link"
                    aria-label={t('Xóa người ở {0}', index + 1)}
                    disabled={pending}
                    onPress={() => manual.remove(entry.key)}
                  >
                    <Trash2 size={14} />
                    {t('Xóa')}
                  </Button>
                )}
              </XStack>
            )
          }
          disabled={pending}
          fields={manualPersonFields(entry, today, (person) => manual.change(entry.key, person))}
        />
      ))}
      <FieldGroup name="people" label={t('Người lưu trú')}>
        {manual.canAdd ? (
          <XStack>
            <Button intent="link" disabled={pending} onPress={manual.add}>
              <Plus size={16} />
              {t('Thêm người ở khác')}
            </Button>
          </XStack>
        ) : (
          <Text muted>{t('Mỗi phòng nhận tối đa 20 người ở.')}</Text>
        )}
        {overCapacity && (
          <Text color="$operationsDangerTextThemed">{t('Số người vượt sức chứa tối đa của phòng.')}</Text>
        )}
      </FieldGroup>
    </YStack>
  );
}
