import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Field, LoadFailedState, Text, ToastNotice, Users, XStack, YStack } from '@di/ui';
import { DesktopOverlay, DesktopOverlayClose, SelectField, useDraftChanges } from '@di/ui/desktop.web';
import { RecordSection } from '@di/ui/record-detail.web';
import {
  agencyClientAssignmentsQueryOptions,
  agencyWorkspaceQueryOptions,
  agencyResponsibilityLabels,
  agencyMemberRoleLabels,
  type AgencyClientAssignment,
  type AgencyClientKind,
  type AgencyResponsibility,
  type AgencyMember,
} from '@repo/entities/agency';
import { agencyAssignmentMutationOptions } from '@repo/features/manage-agency';
import type { HttpClient } from '@repo/shared/api';
import { useConsoleText } from '@/shared/i18n';
import { requestError } from '@/shared/lib';

type Props = {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  kind: AgencyClientKind;
  targetId: string;
  readOnly?: boolean;
};
export function AgencyClientAssignments(props: Props) {
  return <Assignments key={props.kind + ':' + props.targetId} {...props} />;
}
function Assignments({ client, sessionScope, getScope, kind, targetId, readOnly }: Props) {
  const { t } = useConsoleText();
  const team = useQuery(agencyWorkspaceQueryOptions(client, sessionScope));
  const query = useQuery(agencyClientAssignmentsQueryOptions(client, sessionScope, kind, targetId));
  const [editing, setEditing] = useState<{
    responsibility: AgencyResponsibility;
    current?: AgencyClientAssignment;
  } | null>(null);
  const canAssign = !readOnly && team.data?.canAssign === true;
  return (
    <RecordSection title={t('Người phụ trách')} icon={<Users size={18} color="$actionTextThemed" />}>
      {query.isPending || team.isPending ? (
        <Text muted>{t('Đang tải…')}</Text>
      ) : query.isError || team.isError ? (
        <LoadFailedState
          message={t('Chưa tải được người phụ trách.')}
          onRetry={() => {
            void query.refetch();
            void team.refetch();
          }}
        />
      ) : (
        <YStack gap={16} minWidth={0}>
          {(['CONSULTING', 'CUSTOMER_CARE'] as const).map((responsibility) => {
            const current = query.data.find((row) => row.responsibility === responsibility);
            return (
              <XStack
                key={responsibility}
                gap={12}
                alignItems="center"
                flexWrap="wrap"
                justifyContent="space-between"
                minWidth={0}
              >
                <YStack gap={4} flex={1} minWidth={140}>
                  <Text muted fontSize={12}>
                    {t(agencyResponsibilityLabels[responsibility])}
                  </Text>
                  <Text fontSize={14}>{current?.name ?? t('Chưa phân công')}</Text>
                </YStack>
                {canAssign && (
                  <Button intent="link" onPress={() => setEditing({ responsibility, current })}>
                    {t(current ? 'Đổi người' : 'Phân công')}
                  </Button>
                )}
              </XStack>
            );
          })}
        </YStack>
      )}
      {editing && team.data && canAssign && (
        <AssignmentEditor
          {...{ client, sessionScope, getScope, kind, targetId }}
          key={editing.responsibility}
          responsibility={editing.responsibility}
          current={editing.current}
          members={team.data.members}
          onClose={() => setEditing(null)}
        />
      )}
    </RecordSection>
  );
}
function AssignmentEditor({
  client,
  sessionScope,
  getScope,
  kind,
  targetId,
  responsibility,
  current,
  members,
  onClose,
}: Props & {
  responsibility: AgencyResponsibility;
  current?: AgencyClientAssignment;
  members: AgencyMember[];
  onClose: () => void;
}) {
  const { t, message } = useConsoleText();
  const [selected, setSelected] = useState(current?.membershipId ?? '');
  const dirty = useDraftChanges(selected);
  const action = useMutation(
    agencyAssignmentMutationOptions({ client, sessionScope, getScope, queryClient: useQueryClient() }),
  );
  const options = members
    .filter((member) => member.active || member.id === current?.membershipId)
    .map((member) => ({
      value: member.id,
      label: member.name + ' · ' + t(member.active ? agencyMemberRoleLabels[member.role] : 'Tạm ngưng'),
    }));
  return (
    <DesktopOverlay
      mode="dialog"
      title={t('Phân công {0}', t(agencyResponsibilityLabels[responsibility]).toLocaleLowerCase())}
      showClose
      closeDisabled={action.isPending}
      isDirty={dirty}
      onClose={onClose}
      footer={
        <>
          <DesktopOverlayClose intent="outline" disabled={action.isPending} onPress={onClose}>
            {t('Hủy')}
          </DesktopOverlayClose>
          <Button
            disabled={
              action.isPending ||
              !dirty ||
              (!!selected && !members.some((member) => member.id === selected && member.active))
            }
            onPress={() =>
              action.mutate(
                {
                  kind,
                  targetId,
                  responsibility,
                  membershipId: selected || null,
                  expectedAssignmentId: current?.id ?? null,
                },
                { onSuccess: onClose },
              )
            }
          >
            {t(action.isPending ? 'Đang lưu…' : 'Lưu phân công')}
          </Button>
        </>
      }
    >
      <Field label={t('Thành viên')}>
        <SelectField
          accessibilityLabel={t('Thành viên phụ trách')}
          value={selected}
          disabled={action.isPending}
          options={[{ value: '', label: t('Chưa phân công') }, ...options]}
          onValueChange={setSelected}
        />
      </Field>
      <Text muted fontSize={13}>
        {t('Người được giao có thể xem khách hàng này. Quyền thao tác vẫn theo phân quyền cá nhân.')}
      </Text>
      {current && (
        <Text muted fontSize={13}>
          {t('Đang phụ trách: {0}', current.name)}
        </Text>
      )}
      {action.isError && (
        <ToastNotice tone="error" eventKey={action.error}>
          {message(requestError(action.error))}
        </ToastNotice>
      )}
    </DesktopOverlay>
  );
}
