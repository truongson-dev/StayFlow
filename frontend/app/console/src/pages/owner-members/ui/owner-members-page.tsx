import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { usePagination, StatCard, surfaceStyles as surface, Pagination } from '@di/ui/desktop.web';
import { useMemo, useState } from 'react';
import { useQueries, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  LoadFailedState,
  ToastNotice,
  Button,
  Text,
  XStack,
  YStack,
  Input,
  StatusPill,
  Search,
  Plus,
  Users,
  CheckCircle,
  LockKeyhole,
  Info,
} from '@di/ui';
import { DesktopOverlay, CardActionsMenu } from '@di/ui/desktop.web';
import type { HttpClient } from '@repo/shared/api';
import { formatPhone } from '@repo/shared/lib';
import { staffAccessQueryOptions, staffRoleLabel } from '@repo/entities/access';
import { accommodationOwnerQueryOptions } from '@repo/entities/property';
import { staffCollectionQueryOptions, type Staff } from '@repo/entities/staff';
import { changeStaffStatusMutationOptions } from '@repo/features/change-staff-status';
import { StaffEditor } from '@/widgets/staff-editor';
import { useActiveScope, requestError } from '@/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { directoryOf } from '../model/directory';
import { OwnerActionCell, OwnerIdentityCell, OwnerRoleCell } from './owner-member-cells';

export function OwnerMembersPage({
  client,
  sessionScope,
  accommodationId,
  getScope,
  onAccess,
  can,
  viewerIsOwner,
  actorStaffId = null,
  actorEmail = null,
  onSessionRevoked = () => undefined,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  getScope: () => string | null;
  onAccess: (staff: Staff) => void;
  can: (permission: string) => boolean;
  /** Whether the one looking is this hotel's Owner, who then sees "Bạn" on their row. */
  viewerIsOwner: boolean;
  actorStaffId?: string | null;
  actorEmail?: string | null;
  onSessionRevoked?: () => void;
}) {
  const { t, message } = useConsoleText();
  const queryClient = useQueryClient();
  const canReadAccess = can('authorization.staff_access.read');
  const canOpenAccess = canReadAccess && can('authorization.permission.read');
  const canCreate = can('staff.account.create');
  const canUpdate = can('staff.account.update');
  const currentScope = useActiveScope(getScope);
  const deps = {
    client,
    sessionScope,
    accommodationId,
    getScope: currentScope,
  };
  const query = useQuery(staffCollectionQueryOptions(deps));
  // The Owner is a member of the directory too; the server says who they are and whether this viewer may know.
  const owner = useQuery(accommodationOwnerQueryOptions(client, sessionScope, accommodationId));
  const status = useMutation(
    changeStaffStatusMutationOptions({
      ...deps,
      queryClient,
      actorStaffId,
      getSessionScope: currentScope,
      onSessionRevoked,
    }),
  );
  const [editing, setEditing] = useState<Staff | null | undefined>();
  const [changing, setChanging] = useState<Staff>();
  // Presentation-only search over the loaded list.
  const [search, setSearch] = useState('');
  const staff = query.data;
  const needle = search.trim().toLocaleLowerCase('vi');
  const directory = useMemo(
    () => (owner.data && staff ? directoryOf(owner.data, viewerIsOwner, staff, needle) : null),
    [owner.data, viewerIsOwner, staff, needle],
  );
  const paging = usePagination(directory?.rows ?? []);
  // R6-web-12: each shown Staff's role comes from their access grants (authorization), read for the page only.
  const shownStaff = paging.rows.flatMap((member) => (member.kind === 'staff' ? [member.staff] : []));
  const access = useQueries({
    queries: canReadAccess
      ? shownStaff.map((item) => staffAccessQueryOptions(client, sessionScope, accommodationId, item.id))
      : [],
  });
  const roleOf = (member: Staff) => {
    const grant = access[shownStaff.indexOf(member)];
    if (!grant?.data) return grant?.isPending ? '…' : '—';
    const names = grant.data.roleCodes.map((code) => {
      const label = staffRoleLabel(code);
      return label ? message(label) : code;
    });
    return names.length ? names.join(', ') : t('Chưa có vai trò');
  };
  const begin = (action: () => void) => {
    if (status.isPending) return;
    status.reset();
    action();
  };
  // The directory is one list of the Owner and the Staff, so it shows only when both loaded and fails as a whole.
  const failed = query.isError || owner.isError;
  const loading = !failed && (query.isPending || owner.isPending);
  const retry = () => {
    if (query.isError) void query.refetch();
    if (owner.isError) void owner.refetch();
  };
  return (
    <YStack gap={20} minWidth={0}>
      {loading && (
        <div className={surface.state}>
          <Text muted>{t('Đang tải thành viên…')}</Text>
        </div>
      )}
      {failed && (
        <>
          <ToastNotice action={{ label: t('Thử lại'), onPress: retry }} eventKey={query.error ?? owner.error}>
            {t('Không tải được thành viên.')}
          </ToastNotice>
          <LoadFailedState message={t('Chưa tải được thành viên.')} onRetry={retry} />
        </>
      )}
      {query.isSuccess && owner.isSuccess && directory && (
        <>
          <div className={surface.miniStats}>
            <StatCard
              compact
              index={0}
              tone="info"
              icon={<Users size={18} />}
              label={t('Tổng thành viên')}
              value={directory.total}
            />
            <StatCard
              compact
              index={1}
              tone="success"
              icon={<CheckCircle size={18} />}
              label={t('Đang hoạt động')}
              value={directory.active}
            />
            <StatCard
              compact
              index={2}
              tone="neutral"
              icon={<LockKeyhole size={18} />}
              label={t('Đã vô hiệu hóa')}
              value={directory.total - directory.active}
            />
          </div>
          <section className={surface.list} aria-label={t('Danh sách thành viên')}>
            <div data-console-toolbar="true" className={surface.toolbarRow}>
              <label className={`${surface.search} ${surface.searchWide}`}>
                <Search size={18} color="$muted" />
                <Input
                  appearance="embedded"
                  aria-label={t('Tìm theo tên, email, số điện thoại')}
                  placeholder={t('Tìm theo tên, email, số điện thoại')}
                  value={search}
                  onChangeText={setSearch}
                />
              </label>
              <div data-console-toolbar="true" className={surface.toolbarActions}>
                {canCreate && (
                  <Button onPress={() => begin(() => setEditing(null))}>
                    <Plus size={16} color="$primaryForeground" />
                    {t('Tạo thành viên')}
                  </Button>
                )}
              </div>
            </div>
            <div className={surface.tableFlat}>
              <DataTable
                fit
                appearance="flat"
                label={t('Danh sách thành viên')}
                emptyMessage={t('Chưa có thành viên.')}
                filtered={!!search.trim()}
                rows={paging.rows}
                rowKey={(member) => (member.kind === 'owner' ? `owner:${accommodationId}` : member.staff.id)}
                columns={[
                  {
                    key: 'name',
                    title: t('Thành viên'),
                    width: 300,
                    render: (member) =>
                      member.kind === 'owner' ? (
                        <OwnerIdentityCell owner={member.owner} viewerIsOwner={member.viewerIsOwner} />
                      ) : (
                        <YStack gap={2} minWidth={0}>
                          <Text fontWeight="600" fontSize={14} numberOfLines={1}>
                            {member.staff.name}
                          </Text>
                          <Text muted fontSize={12} numberOfLines={1}>
                            {member.staff.email}
                          </Text>
                        </YStack>
                      ),
                  },
                  {
                    key: 'role',
                    title: t('Vai trò'),
                    width: 180,
                    render: (member) =>
                      member.kind === 'owner' ? (
                        <OwnerRoleCell />
                      ) : (
                        <Text fontSize={14} numberOfLines={1}>
                          {roleOf(member.staff)}
                        </Text>
                      ),
                  },
                  {
                    key: 'phone',
                    title: t('Số điện thoại'),
                    width: 170,
                    render: (member) => {
                      const phone = member.kind === 'owner' ? member.owner.phone : member.staff.phone;
                      return (
                        <Text fontSize={14} muted={!phone}>
                          {phone ? formatPhone(phone) : '—'}
                        </Text>
                      );
                    },
                  },
                  {
                    key: 'status',
                    title: t('Trạng thái'),
                    width: 160,
                    render: (member) => {
                      const active = member.kind === 'owner' ? member.owner.active : member.staff.active;
                      return (
                        <StatusPill compact tone={active ? 'success' : 'danger'}>
                          {active ? t('Đang hoạt động') : t('Đã vô hiệu hóa')}
                        </StatusPill>
                      );
                    },
                  },
                  {
                    key: 'actions',
                    title: t('Thao tác'),
                    width: 120,
                    align: 'right',
                    render: (member) => {
                      if (member.kind === 'owner') return <OwnerActionCell />;
                      const staff = member.staff;
                      return canUpdate || canOpenAccess ? (
                        <span className={surface.rowMenu}>
                          <CardActionsMenu
                            label={t('Thao tác cho {0}', staff.name)}
                            width={200}
                            options={[
                              ...(canUpdate
                                ? [{ label: t('Sửa thông tin'), onSelect: () => begin(() => setEditing(staff)) }]
                                : []),
                              ...(canOpenAccess
                                ? [{ label: t('Quản lý quyền hạn'), onSelect: () => begin(() => onAccess(staff)) }]
                                : []),
                              ...(canUpdate
                                ? [
                                    {
                                      label: staff.active ? t('Vô hiệu hóa') : t('Kích hoạt'),
                                      destructive: staff.active,
                                      separatorBefore: true,
                                      onSelect: () => begin(() => setChanging(staff)),
                                    },
                                  ]
                                : []),
                            ]}
                          />
                        </span>
                      ) : null;
                    },
                  },
                ]}
              />
            </div>
            {directory.total === 1 && !needle && (
              <XStack gap={8} padding={16} alignItems="center" justifyContent="center">
                <Info size={16} color="$muted" />
                <Text muted fontSize={13}>
                  {canCreate
                    ? t('Chưa có nhân viên. Bấm Tạo thành viên để thêm lễ tân, buồng phòng…')
                    : t('Chưa có nhân viên.')}
                </Text>
              </XStack>
            )}
            <div data-console-toolbar="true" className={surface.footer}>
              <span>
                {needle
                  ? t('{0} kết quả trong tổng số {1} thành viên', directory.rows.length, directory.total)
                  : t('{0} thành viên', directory.total)}
              </span>
              {needle && (
                <Button intent="link" onPress={() => setSearch('')}>
                  {t('Xóa tìm kiếm')}
                </Button>
              )}
              <Pagination
                page={paging.page}
                total={paging.total}
                size={paging.size}
                onPage={paging.setPage}
                label={t('Phân trang thành viên')}
              />
            </div>
          </section>
        </>
      )}
      {editing !== undefined && (editing ? canUpdate : canCreate) && (
        <StaffEditor
          key={editing?.id ?? 'new'}
          {...deps}
          staff={editing}
          actorStaffId={actorStaffId}
          actorEmail={actorEmail}
          onSessionRevoked={onSessionRevoked}
          onClose={() => setEditing(undefined)}
        />
      )}
      {canUpdate && changing && (
        <DesktopOverlay
          mode="dialog"
          title={changing.active ? t('Vô hiệu hóa {0}?', changing.name) : t('Kích hoạt {0}?', changing.name)}
          onClose={() => {
            if (!status.isPending) setChanging(undefined);
          }}
          footer={
            <>
              <Button intent="outline" disabled={status.isPending} onPress={() => setChanging(undefined)}>
                {t('Hủy')}
              </Button>
              <Button
                intent={changing.active ? 'danger' : 'primary'}
                disabled={status.isPending}
                onPress={() =>
                  status.mutate(
                    { staffId: changing.id, active: !changing.active },
                    { onSuccess: () => setChanging(undefined) },
                  )
                }
              >
                {status.isPending ? t('Đang xử lý…') : t('Xác nhận')}
              </Button>
            </>
          }
        >
          <Text>
            {changing.active
              ? t('Tài khoản sẽ không thể đăng nhập và các phiên hiện tại sẽ bị thu hồi. Lịch sử được giữ nguyên.')
              : t('Thành viên có thể đăng nhập lại bằng tài khoản hiện có.')}
          </Text>
          {status.error && (
            <ToastNotice tone="error" eventKey={status.error}>
              {message(requestError(status.error))}
            </ToastNotice>
          )}
        </DesktopOverlay>
      )}
    </YStack>
  );
}
