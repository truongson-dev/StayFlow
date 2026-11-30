import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  OnboardingAnchor,
  Button,
  Input,
  LoadFailedState,
  Search,
  StatusPill,
  Text,
  ToastNotice,
  YStack,
} from '@di/ui';
import { CardActionsMenu, DesktopOverlay, Pagination, surfaceStyles as surface } from '@di/ui/desktop.web';
import {
  agencyWorkspaceQueryOptions,
  agencyMemberRoleLabels,
  type AgencyMember,
  type AgencyMemberRole,
} from '@repo/entities/agency';
import {
  agencyMembershipMutationOptions,
  manageAgencyMemberAccountMutationOptions,
  type AgencyMemberAction,
} from '@repo/features/manage-agency';
import type { HttpClient } from '@repo/shared/api';
import { useConsoleText } from '@/shared/i18n';
import { requestError } from '@/shared/lib';
import { AgencyMemberEditor } from './agency-member-editor';

export function AgencyTeamPage({
  client,
  sessionScope,
  getScope,
  onPermissions,
}: {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  onPermissions?: (accountId: string) => void;
}) {
  const { t, message } = useConsoleText();
  const query = useQuery(agencyWorkspaceQueryOptions(client, sessionScope));
  const action = useMutation(
    agencyMembershipMutationOptions({ client, sessionScope, getScope, queryClient: useQueryClient() }),
  );
  const [editor, setEditor] = useState<AgencyMember | 'create' | null>(null);
  const accountAction = useMutation(
    manageAgencyMemberAccountMutationOptions({ client, sessionScope, getScope, queryClient: useQueryClient() }),
  );
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(10);
  const [selected, setSelected] = useState<{
    member: AgencyMember;
    action: AgencyMemberAction['action'] | 'ACTIVATE' | 'DEACTIVATE';
  } | null>(null);
  if (query.isPending) return <Text muted>{t('Đang tải…')}</Text>;
  if (query.isError)
    return <LoadFailedState message={t('Chưa tải được đội ngũ Agency.')} onRetry={() => void query.refetch()} />;
  const workspace = query.data;
  const members = workspace.members.filter((member) =>
    `${member.name} ${member.email}`.toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi')),
  );
  const currentPage = Math.min(page, Math.max(0, Math.ceil(members.length / size) - 1));
  const rows = members.slice(currentPage * size, (currentPage + 1) * size);
  const choose = (member: AgencyMember, change: AgencyMemberAction['action'] | 'ACTIVATE' | 'DEACTIVATE') => {
    action.reset();
    accountAction.reset();
    setSelected({ member, action: change });
  };
  const label = (change: AgencyMemberAction['action'] | 'ACTIVATE' | 'DEACTIVATE') =>
    change === 'END'
      ? t('Xóa khỏi Agency')
      : change === 'ACTIVATE'
        ? t('Mở lại tài khoản')
        : change === 'DEACTIVATE'
          ? t('Khóa tài khoản')
          : t('Đổi vai trò: {0}', t(agencyMemberRoleLabels[change]));
  const pending = action.isPending || accountAction.isPending;
  const failure = action.error ?? accountAction.error;
  return (
    <YStack gap={20} minWidth={0}>
      <div className={surface.toolbarRow}>
        <div className={surface.searchGroup}>
          <label className={`${surface.search} ${surface.searchGrow}`}>
            <Search size={16} color="$muted" />
            <Input
              appearance="embedded"
              aria-label={t('Tìm thành viên')}
              placeholder={t('Tìm tên hoặc email thành viên')}
              value={search}
              onChangeText={(value) => {
                setSearch(value);
                setPage(0);
              }}
            />
          </label>
        </div>
        {workspace.canManage && (
          <OnboardingAnchor id="console:agency-create">
            <Button onPress={() => setEditor('create')}>{t('Tạo tài khoản')}</Button>
          </OnboardingAnchor>
        )}
        <Button intent="link" disabled={query.isFetching} onPress={() => void query.refetch()}>
          {t('Làm mới')}
        </Button>
      </div>
      <OnboardingAnchor id="console:agency-team">
        <section className={surface.list} aria-label={t('Đội ngũ')}>
          <div className={surface.tableFlat}>
            <DataTable
              fit
              appearance="flat"
              label={t('Đội ngũ')}
              rows={rows}
              rowKey={(member) => member.id}
              columns={[
                {
                  key: 'member',
                  title: t('Thành viên'),
                  width: 300,
                  minWidth: 200,
                  render: (member) => (
                    <YStack gap={2}>
                      <Text fontSize={14}>{member.name}</Text>
                      <Text muted fontSize={12}>
                        {member.email}
                      </Text>
                    </YStack>
                  ),
                },
                {
                  key: 'role',
                  title: t('Vai trò'),
                  width: 220,
                  minWidth: 170,
                  render: (member) => <Text fontSize={14}>{t(agencyMemberRoleLabels[member.role])}</Text>,
                },
                {
                  key: 'status',
                  title: t('Trạng thái'),
                  width: 160,
                  minWidth: 130,
                  render: (member) => (
                    <StatusPill compact tone={member.active ? 'success' : 'neutral'}>
                      {t(member.active ? 'Đang hoạt động' : 'Tạm ngưng')}
                    </StatusPill>
                  ),
                },
                {
                  key: 'actions',
                  title: t('Thao tác'),
                  width: 90,
                  minWidth: 80,
                  align: 'right',
                  render: (member) =>
                    workspace.canManage ? (
                      <CardActionsMenu
                        label={t('Thao tác cho {0}', member.name)}
                        options={[
                          { label: t('Sửa thông tin'), onSelect: () => setEditor(member) },
                          {
                            label: label(member.active ? 'DEACTIVATE' : 'ACTIVATE'),
                            onSelect: () => choose(member, member.active ? 'DEACTIVATE' : 'ACTIVATE'),
                          },
                          ...(onPermissions && member.active
                            ? [{ label: t('Chỉnh quyền'), onSelect: () => onPermissions(member.accountId) }]
                            : []),
                          ...(['ADMINISTRATOR', 'CONSULTANT', 'CUSTOMER_CARE'] as AgencyMemberRole[])
                            .filter((role) => member.active && role !== member.role)
                            .map((role) => ({ label: label(role), onSelect: () => choose(member, role) })),
                          { label: label('END'), destructive: true, onSelect: () => choose(member, 'END') },
                        ]}
                      />
                    ) : null,
                },
              ]}
            />
          </div>
        </section>
      </OnboardingAnchor>
      <Pagination
        page={currentPage}
        size={size}
        total={members.length}
        onPage={setPage}
        onSize={(value) => {
          setSize(value);
          setPage(0);
        }}
      />
      <Text muted fontSize={12}>
        {t('Mỗi thành viên chỉ thuộc một Agency. Vai trò cung cấp quyền ban đầu; có thể chỉnh riêng từng người.')}
      </Text>
      {editor && workspace.canManage && (
        <AgencyMemberEditor
          {...{ client, sessionScope, getScope }}
          member={editor === 'create' ? undefined : editor}
          onClose={() => setEditor(null)}
        />
      )}
      {selected && workspace.canManage && (
        <DesktopOverlay
          mode="dialog"
          title={label(selected.action)}
          onClose={() => {
            if (!pending) setSelected(null);
          }}
          footer={
            <>
              <Button intent="outline" disabled={pending} onPress={() => setSelected(null)}>
                {t('Hủy')}
              </Button>
              <Button
                intent={selected.action === 'END' || selected.action === 'DEACTIVATE' ? 'danger' : 'primary'}
                disabled={pending}
                onPress={() =>
                  selected.action === 'ACTIVATE' || selected.action === 'DEACTIVATE'
                    ? accountAction.mutate(
                        {
                          kind: 'status',
                          input: {
                            id: selected.member.id,
                            active: selected.action === 'ACTIVATE',
                            expectedUpdatedAt: selected.member.updatedAt,
                          },
                        },
                        { onSuccess: () => setSelected(null) },
                      )
                    : action.mutate(
                        { id: selected.member.id, action: selected.action, expectedRole: selected.member.role },
                        { onSuccess: () => setSelected(null) },
                      )
                }
              >
                {t('Xác nhận')}
              </Button>
            </>
          }
        >
          <Text>{selected.member.name}</Text>
          <Text muted>
            {t(
              selected.action === 'END'
                ? 'Cần bàn giao khách hàng trước khi xóa thành viên. Lịch sử trao đổi vẫn được giữ lại.'
                : selected.action === 'DEACTIVATE'
                  ? 'Bàn giao khách hàng trước khi khóa tài khoản. Thành viên sẽ bị đăng xuất; lịch sử và quyền được giữ nguyên.'
                  : selected.action === 'ACTIVATE'
                    ? 'Thành viên có thể đăng nhập lại với quyền hiện có. Khách hàng đã bàn giao không tự chuyển về.'
                    : 'Quyền đã chỉnh riêng được giữ nguyên. Bạn có thể thay đổi quyền tại mục Phân quyền. Agency phải luôn có ít nhất một quản trị viên.',
            )}
          </Text>
          {failure && (
            <ToastNotice tone="error" eventKey={failure}>
              {message(requestError(failure))}
            </ToastNotice>
          )}
        </DesktopOverlay>
      )}
    </YStack>
  );
}
