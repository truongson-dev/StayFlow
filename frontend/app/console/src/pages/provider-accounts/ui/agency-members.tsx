import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { useQuery } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import { agencyOrganizationMembersQueryOptions, agencyMemberRoleLabels, type Agency } from '@repo/entities/agency';
import { Button, LoadFailedState, Text, StatusPill } from '@di/ui';
import { DesktopOverlay } from '@di/ui/desktop.web';
import { useConsoleText } from '@/shared/i18n';

export function AgencyMembers({
  client,
  sessionScope,
  agency,
  onClose,
  onPermissions,
}: {
  client: HttpClient;
  sessionScope: string;
  agency: Agency;
  onClose: () => void;
  onPermissions: (accountId: string) => void;
}) {
  const { t } = useConsoleText();
  const query = useQuery(agencyOrganizationMembersQueryOptions(client, sessionScope, agency.id));
  return (
    <DesktopOverlay
      title={`${t('Thành viên')} · ${agency.name}`}
      onClose={onClose}
      showClose
      footer={
        <Button intent="outline" onPress={onClose}>
          {t('Đóng')}
        </Button>
      }
    >
      {query.isPending ? (
        <Text muted>{t('Đang tải…')}</Text>
      ) : query.isError ? (
        <LoadFailedState
          message={t('Không tải được dữ liệu. Vui lòng làm mới.')}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <DataTable
          label={t('Thành viên')}
          rows={query.data ?? []}
          rowKey={(member) => member.id}
          fit
          appearance="flat"
          columns={[
            {
              key: 'name',
              title: t('Họ tên'),
              render: (member) => <Text style={{ overflowWrap: 'anywhere' }}>{member.name}</Text>,
            },
            {
              key: 'email',
              title: t('Email'),
              render: (member) => <Text style={{ overflowWrap: 'anywhere' }}>{member.email}</Text>,
            },
            {
              key: 'role',
              title: t('Vai trò'),
              render: (member) => <Text>{t(agencyMemberRoleLabels[member.role])}</Text>,
            },
            {
              key: 'status',
              title: t('Trạng thái'),
              render: (member) => (
                <StatusPill compact tone={member.active ? 'success' : 'neutral'}>
                  {member.active ? t('Đang hoạt động') : t('Đã khóa')}
                </StatusPill>
              ),
            },
            {
              key: 'actions',
              title: t('Thao tác'),
              render: (member) => (
                <Button intent="ghost" onPress={() => onPermissions(member.accountId)}>
                  {t('Chỉnh quyền')}
                </Button>
              ),
            },
          ]}
        />
      )}
    </DesktopOverlay>
  );
}
