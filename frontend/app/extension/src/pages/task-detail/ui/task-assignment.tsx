import { ContentDialogActions } from '@di/ui/option-dialog.web';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Badge,
  Button,
  Check,
  CompactChatAvatar,
  FieldGroup,
  Form,
  Input,
  InteractionRow,
  MultilineInput,
  Text,
  XStack,
  YStack,
  useForm,
} from '@di/ui';
import {
  taskCollectionQueryOptions,
  taskEligibleStaffQueryOptions,
  isStaffTaskInProgress,
  MAX_HANDOVER_REASON,
} from '@repo/entities/task';
import { onDutyStaffCollectionQueryOptions } from '@repo/entities/staff';
import {
  assignTaskInputSchema,
  taskAssignmentFieldErrors,
  taskAssignmentFieldOrder,
  type AssignTaskDependencies,
} from '@repo/features/assign-task';
import { reassignTaskInputSchema } from '@repo/features/reassign-task';
import { translateFieldErrors } from '@repo/shared/lib';
import { QueryFeedback } from '@/widgets/operation-feedback';
import { translateMessage, translateUi, useUiLanguage } from '@/shared/lib';

/**
 * `assign` gives an escalated task its first holder. `handover` moves a held task: to another eligible staff
 * member, or back to the pool; reception must say why either way (TASK_REASON_REQUIRED).
 */
export type TaskAssignmentMode =
  | { kind: 'assign'; onAssign: (staffId: string) => Promise<unknown> }
  | {
      kind: 'handover';
      onReassign: ((staffId: string, reason: string) => Promise<unknown>) | null;
      onRelease: ((reason: string) => Promise<unknown>) | null;
    };

export function TaskAssignment({
  dependencies: d,
  taskId,
  canReadStaff,
  busy,
  mode,
  showHeading = true,
}: {
  dependencies: AssignTaskDependencies;
  taskId: string;
  canReadStaff: boolean;
  busy: boolean;
  mode: TaskAssignmentMode;
  showHeading?: boolean;
}) {
  useUiLanguage();
  const [selectedId, setSelectedId] = useState('');
  const [search, setSearch] = useState('');
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState<'assign' | 'release' | null>(null);
  const submitting = useRef(false);
  const reasonInput = useRef<ComponentRef<typeof MultilineInput>>(null);
  const handover = mode.kind === 'handover' ? mode : null;
  const eligible = useQuery({
    ...taskEligibleStaffQueryOptions(d.client, d.sessionScope, d.accommodationId, taskId),
    refetchInterval: 30000,
  });
  const roster = useQuery({ ...onDutyStaffCollectionQueryOptions(d), enabled: canReadStaff, refetchInterval: 30000 });
  const tasks = useQuery({ ...taskCollectionQueryOptions(d), refetchInterval: 30000 });
  useEffect(() => {
    if (eligible.isSuccess && !eligible.data.some((person) => person.id === selectedId)) setSelectedId('');
  }, [eligible.data, eligible.isSuccess, selectedId]);
  const selected = eligible.isSuccess ? eligible.data.find((person) => person.id === selectedId) : undefined;
  const form = useForm({
    errors: translateFieldErrors(
      taskAssignmentFieldErrors(
        (handover ? reassignTaskInputSchema : assignTaskInputSchema).safeParse({ staffId: selected?.id ?? '', reason })
          .error,
      ),
      translateMessage,
    ),
    order: taskAssignmentFieldOrder,
    busy,
  });
  const people = (eligible.isSuccess ? eligible.data : []).filter((person) =>
    person.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
  );
  const roles: Record<string, string> = {
    receptionist: translateUi('Lễ tân'),
    housekeeper: translateUi('Buồng phòng'),
    accountant: translateUi('Kế toán'),
    storekeeper: translateUi('Thủ kho'),
    manager: translateUi('Quản lý'),
  };
  async function submit() {
    if (!selected || busy || submitting.current || eligible.isFetching) return;
    if (handover && !handover.onReassign) return;
    submitting.current = true;
    setPending('assign');
    try {
      if (handover) await handover.onReassign?.(selected.id, reason);
      else if (mode.kind === 'assign') await mode.onAssign(selected.id);
      setSelectedId('');
      setReason('');
      form.reset();
    } catch {
      setSelectedId('');
      await Promise.all([eligible.refetch(), tasks.refetch()]);
    } finally {
      submitting.current = false;
      setPending(null);
    }
  }
  async function release() {
    if (!handover?.onRelease || busy || submitting.current) return;
    submitting.current = true;
    setPending('release');
    try {
      await handover.onRelease(reason);
      setReason('');
      form.reset();
    } catch {
      await tasks.refetch();
    } finally {
      submitting.current = false;
      setPending(null);
    }
  }
  const heading = handover
    ? translateUi(handover.onRelease ? 'Chuyển người làm' : 'Phân công lại')
    : translateUi('Phân công nhân viên');
  return (
    <Form form={form} onSubmit={() => void submit()}>
      <YStack gap={10} role="region" aria-label={heading}>
        {showHeading && (
          <XStack alignItems="center" justifyContent="space-between" gap={8}>
            <Text variant="subtitle" fontWeight="700">
              {heading}
            </Text>
            {eligible.isSuccess && (
              <Text fontSize={12} color="$operationsTextMutedThemed">
                {translateUi('{0} kết quả', eligible.data.length)}
              </Text>
            )}
          </XStack>
        )}
        <Input
          appearance="search"
          value={search}
          onChangeText={setSearch}
          disabled={busy}
          placeholder={translateUi('Tìm nhân viên')}
          aria-label={translateUi('Tìm nhân viên')}
        />
        <QueryFeedback
          pending={eligible.isPending}
          error={eligible.error}
          loaded={!!eligible.data}
          onRetry={() => void eligible.refetch()}
        />
        <QueryFeedback
          pending={false}
          error={tasks.error ?? (canReadStaff ? roster.error : null)}
          loaded={[tasks, roster].every((query) => !query.isError || !!query.data)}
          onRetry={() => {
            void tasks.refetch();
            if (canReadStaff) void roster.refetch();
          }}
        />
        <FieldGroup name="staffId" label={translateUi('Nhân viên đủ điều kiện')}>
          <YStack
            maxHeight={320}
            minHeight={0}
            gap={8}
            style={{ overflowY: 'auto', overscrollBehavior: 'contain' }}
            role="group"
            aria-label={translateUi('Nhân viên đủ điều kiện')}
          >
            {people.map((person) => {
              const selected = person.id === selectedId;
              const working = tasks.isSuccess
                ? tasks.data.filter((task) => isStaffTaskInProgress(task, person.id))
                : [];
              const claimed = working.filter((task) => task.status === 'claimed').length;
              const assigned = working.length - claimed;
              const personRoles = canReadStaff
                ? roster.data?.find((staff) => staff.id === person.id)?.roleCodes
                : undefined;
              return (
                <InteractionRow
                  key={person.id}
                  width="100%"
                  minHeight={64}
                  flexShrink={0}
                  gap={10}
                  borderWidth={1}
                  borderColor={selected ? '$primary' : '$operationsCardBorderThemed'}
                  backgroundColor={selected ? '$operationsSelectionSurfaceThemed' : 'transparent'}
                  disabled={busy}
                  aria-label={translateUi('Chọn nhân viên {0}', person.name)}
                  aria-pressed={selected}
                  onPress={() => setSelectedId(selected ? '' : person.id)}
                >
                  <CompactChatAvatar name={person.name} size={36} />
                  <YStack flex={1} minWidth={0} gap={2}>
                    <Text fontSize={14} lineHeight={18} fontWeight="700" textAlign="left">
                      {person.name}
                    </Text>
                    <Text variant="caption" color="$operationsTextMutedThemed" textAlign="left">
                      {personRoles?.map((role) => roles[role] ?? role).join(' · ') ||
                        translateUi('Đủ điều kiện phân công')}
                    </Text>
                  </YStack>
                  <YStack flexShrink={0} alignItems="flex-end" gap={3}>
                    {claimed > 0 && (
                      <Badge
                        fontSize={11}
                        lineHeight={16}
                        backgroundColor="$operationsPendingSurfaceThemed"
                        color="$operationsWarningTextThemed"
                      >
                        {translateUi('Đang làm')} · {claimed}
                      </Badge>
                    )}
                    {assigned > 0 && (
                      <Badge
                        fontSize={11}
                        lineHeight={16}
                        backgroundColor="$operationsInfoSurfaceThemed"
                        color="$operationsAccentThemed"
                      >
                        {translateUi('Đã giao')} · {assigned}
                      </Badge>
                    )}
                    {!working.length && (
                      <Badge
                        fontSize={11}
                        lineHeight={16}
                        backgroundColor={
                          tasks.isSuccess ? '$operationsSuccessSurfaceThemed' : '$operationsTabSurfaceThemed'
                        }
                        color={tasks.isSuccess ? '$operationsSuccessTextThemed' : '$operationsTextMutedThemed'}
                      >
                        {translateUi(tasks.isSuccess ? 'Sẵn sàng' : 'Chưa rõ trạng thái')}
                      </Badge>
                    )}
                  </YStack>
                  <YStack
                    width={20}
                    height={20}
                    flexShrink={0}
                    borderWidth={1}
                    borderRadius={5}
                    borderColor={selected ? '$primary' : '$operationsInputBorderThemed'}
                    backgroundColor={selected ? '$primary' : '$background'}
                    alignItems="center"
                    justifyContent="center"
                    aria-hidden
                  >
                    {selected && <Check size={14} color="$primaryForeground" />}
                  </YStack>
                </InteractionRow>
              );
            })}
          </YStack>
        </FieldGroup>
        {eligible.isSuccess && eligible.data.length > 0 && !people.length && (
          <Text muted fontSize={12}>
            {translateUi('Không có nhân viên phù hợp với tìm kiếm.')}
          </Text>
        )}
        {eligible.isSuccess && !eligible.data.length && (
          <Text muted fontSize={12}>
            {translateUi('Chưa có nhân viên đủ điều kiện nhận công việc này.')}
          </Text>
        )}
        <Text variant="caption" color="$operationsTextMutedThemed" role="status">
          {selected
            ? translateUi('Đã chọn: {0}', selected.name)
            : handover
              ? translateUi(
                  handover.onRelease
                    ? 'Chọn người nhận việc, hoặc thu hồi về danh sách chờ.'
                    : 'Chọn một nhân viên để phân công lại.',
                )
              : translateUi('Chọn một nhân viên để phân công.')}
        </Text>
        {handover && (
          <FieldGroup
            control={reasonInput}
            name="reason"
            label={translateUi(handover.onRelease ? 'Lý do chuyển hoặc thu hồi việc' : 'Lý do phân công lại')}
          >
            <MultilineInput
              ref={reasonInput}
              value={reason}
              onChangeText={setReason}
              disabled={busy}
              maxLength={MAX_HANDOVER_REASON}
              placeholder={translateUi('Lý do (bắt buộc)')}
              aria-label={translateUi(handover.onRelease ? 'Lý do chuyển hoặc thu hồi việc' : 'Lý do phân công lại')}
            />
          </FieldGroup>
        )}
        <ContentDialogActions>
          {handover ? (
            <>
              {handover.onReassign && (
                <Form.Submit disabled={eligible.isFetching}>
                  {translateUi(
                    handover.onRelease
                      ? pending === 'assign'
                        ? 'Đang chuyển việc…'
                        : 'Chuyển việc'
                      : pending === 'assign'
                        ? 'Đang phân công…'
                        : 'Phân công lại',
                  )}
                </Form.Submit>
              )}
              {handover.onRelease && (
                <Button
                  intent="outline"
                  disabled={busy}
                  onPress={() => form.submit(() => void release(), { only: ['reason'] })}
                >
                  {translateUi(pending === 'release' ? 'Đang thu hồi…' : 'Thu hồi về danh sách chờ')}
                </Button>
              )}
            </>
          ) : (
            <Form.Submit disabled={eligible.isFetching}>
              {translateUi(busy ? 'Đang phân công…' : 'Phân công ngay')}
            </Form.Submit>
          )}
        </ContentDialogActions>
      </YStack>
    </Form>
  );
}
