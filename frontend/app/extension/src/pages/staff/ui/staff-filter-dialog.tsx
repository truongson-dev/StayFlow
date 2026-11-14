import { useState } from 'react';
import { SelectField, Text, YStack } from '@di/ui';
import { FilterDialog } from '@di/ui/option-dialog.web';
import { translateUi } from '@/shared/lib';
import { defaultStaffFilters, type StaffFilters } from '../model/filter-staff';

export function StaffFilterDialog({
  value,
  onApply,
  onClose,
  canReadTasks = true,
}: {
  value: StaffFilters;
  canReadTasks?: boolean;
  onApply: (filters: StaffFilters) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<StaffFilters>({
    staffDuty: value.staffDuty,
    staffStatus: value.staffStatus,
  });
  const groups = [
    {
      key: 'staffDuty',
      label: 'Ca làm',
      options: [
        ['all', 'Tất cả'],
        ['on-duty', 'Trong ca'],
        ['off-duty', 'Ngoài ca'],
      ],
    },
  ] as const;
  return (
    <FilterDialog
      title={translateUi('Lọc nhân viên')}
      closeLabel={translateUi('Đóng')}
      resetLabel={translateUi('Đặt lại')}
      applyLabel={translateUi('Áp dụng')}
      onClose={onClose}
      onReset={() => setDraft(defaultStaffFilters)}
      onApply={() => onApply(draft)}
    >
      <YStack gap={16}>
        {groups.map((group) => (
          <YStack key={group.key} gap={6}>
            <Text fontSize={12} color="$operationsTextMutedThemed" fontWeight="500">
              {translateUi(group.label)}
            </Text>
            <SelectField
              accessibilityLabel={translateUi(group.label)}
              value={draft[group.key]}
              options={group.options.map(([value, label]) => ({ value, label: translateUi(label) }))}
              onValueChange={(option) =>
                setDraft((previous) => ({
                  ...previous,
                  [group.key]: option,
                  ...(option !== 'on-duty' ? { staffStatus: 'all' } : {}),
                }))
              }
            />
          </YStack>
        ))}
        <YStack gap={6}>
          <Text fontSize={12} color="$operationsTextMutedThemed" fontWeight="500">
            {translateUi('Trạng thái công việc')}
          </Text>
          <SelectField
            accessibilityLabel={translateUi('Trạng thái công việc')}
            value={draft.staffStatus}
            disabled={!canReadTasks || draft.staffDuty !== 'on-duty'}
            options={(
              [
                ['all', 'Tất cả'],
                ['ready', 'Sẵn sàng'],
                ['busy', 'Đang bận'],
              ] as const
            ).map(([value, label]) => ({ value, label: translateUi(label) }))}
            onValueChange={(option) =>
              setDraft((previous) => ({
                ...previous,
                staffStatus: option,
              }))
            }
          />
          {draft.staffDuty !== 'on-duty' && (
            <Text fontSize={12} muted>
              {translateUi('Chọn Trong ca để lọc Sẵn sàng hoặc Đang bận.')}
            </Text>
          )}
        </YStack>
      </YStack>
    </FilterDialog>
  );
}
