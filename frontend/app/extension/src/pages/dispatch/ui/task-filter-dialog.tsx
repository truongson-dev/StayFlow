import { useState } from 'react';
import { DateRangePicker, FilterField, InteractionRow, Check, ChoicePicker, Text, YStack } from '@di/ui';
import { FilterDialog } from '@di/ui/option-dialog.web';
import { taskStatusLabels } from '@repo/entities/task';
import { translateMessage, translateUi } from '@/shared/lib';
import { defaultTaskFilters, selectedTaskStatuses, toggleTaskStatus, type TaskFilters } from '../model/filter-tasks';

export function TaskFilterDialog({
  value,
  onApply,
  onClose,
}: {
  value: TaskFilters;
  onApply: (filters: TaskFilters) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<TaskFilters>({
    filter: value.filter,
    status: value.status,
    taskFrom: value.taskFrom,
    taskUntil: value.taskUntil,
  });
  const [datePending, setDatePending] = useState(false);
  const selected = selectedTaskStatuses(draft.status);
  return (
    <FilterDialog
      title={translateUi('Lọc yêu cầu, công việc')}
      closeLabel={translateUi('Đóng')}
      resetLabel={translateUi('Đặt lại')}
      applyLabel={translateUi('Áp dụng')}
      onClose={onClose}
      onReset={() => {
        setDraft(defaultTaskFilters);
        setDatePending(false);
      }}
      applyDisabled={datePending}
      onApply={() => onApply(draft)}
    >
      <YStack gap={16}>
        <YStack gap={6}>
          <Text fontSize={12} color="$operationsTextMutedThemed" fontWeight="500">
            {translateUi('Nguồn yêu cầu')}
          </Text>
          <ChoicePicker
            label={translateUi('Nguồn yêu cầu')}
            value={draft.filter}
            options={(['all', 'guest', 'internal'] as const).map((value) => ({
              value,
              label: translateUi(value === 'all' ? 'Tất cả' : value === 'guest' ? 'Khách' : 'Nội bộ'),
            }))}
            onValueChange={(filter) => setDraft((previous) => ({ ...previous, filter }))}
          />
        </YStack>
        <YStack gap={12} role="group" aria-label={translateUi('Trạng thái công việc')}>
          <Text fontSize={12} color="$operationsTextMutedThemed" fontWeight="500">
            {translateUi('Trạng thái công việc')}
          </Text>
          <FilterField
            label={translateUi('Chọn trạng thái')}
            summary={statusSummary(draft.status)}
            hint={translateUi('Chọn nhiều trạng thái. Kết quả khớp một trong các trạng thái đã chọn.')}
          >
            {(
              [
                { label: 'Cần xử lý', statuses: ['broadcasted', 'escalated_to_reception'] },
                { label: 'Đang thực hiện', statuses: ['force_assigned', 'claimed'] },
                { label: 'Đã kết thúc', statuses: ['completed', 'cancelled_by_guest', 'cancelled_by_reception'] },
              ] as const
            ).map(({ label, statuses }) => (
              <YStack key={label} gap={4} paddingTop={12} borderTopWidth={1} borderColor="$operationsCardBorderThemed">
                <Text fontSize={14} fontWeight="600">
                  {translateUi(label)}
                </Text>
                {statuses.map((status) => (
                  <YStack key={status}>
                    <InteractionRow
                      role="checkbox"
                      aria-checked={selected.includes(status)}
                      onPress={() =>
                        setDraft((previous) => ({ ...previous, status: toggleTaskStatus(previous.status, status) }))
                      }
                    >
                      <YStack
                        width={18}
                        height={18}
                        borderWidth={1}
                        borderColor="$borderColor"
                        borderRadius={4}
                        backgroundColor={selected.includes(status) ? '$primary' : '$background'}
                      >
                        {selected.includes(status) && <Check size={16} color="$primaryForeground" />}
                      </YStack>
                      <Text flex={1} textAlign="left">
                        {translateMessage(taskStatusLabels[status])}
                      </Text>
                    </InteractionRow>
                  </YStack>
                ))}
              </YStack>
            ))}
          </FilterField>
        </YStack>
        <YStack gap={8}>
          <Text fontSize={12} color="$operationsTextMutedThemed" fontWeight="500">
            {translateUi('Ngày tạo')}
          </Text>
          {/* The shared range picker, as on booking search: one day is a valid range, the end is inclusive. */}
          <DateRangePicker
            label={translateUi('Ngày tạo')}
            placeholder={translateUi('Mọi ngày')}
            value={draft.taskFrom && draft.taskUntil ? { start: draft.taskFrom, end: draft.taskUntil } : null}
            previousMonthLabel={translateUi('Xem tháng trước')}
            nextMonthLabel={translateUi('Xem tháng sau')}
            onSelectionPendingChange={setDatePending}
            onValueChange={({ start, end }) =>
              setDraft((previous) => ({ ...previous, taskFrom: start, taskUntil: end }))
            }
          />
        </YStack>
      </YStack>
    </FilterDialog>
  );
}

export function statusSummary(status: TaskFilters['status']) {
  if (status === 'open') return translateUi('Đang mở');
  if (status === 'all' || (Array.isArray(status) && !status.length)) return translateUi('Tất cả');
  return selectedTaskStatuses(status)
    .map((value) => translateMessage(taskStatusLabels[value]))
    .join(', ');
}
