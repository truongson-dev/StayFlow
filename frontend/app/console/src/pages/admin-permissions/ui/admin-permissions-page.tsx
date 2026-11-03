import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import {
  adminAccountsQueryOptions,
  adminTemplateLabel,
  adminTemplateDescription,
  adminPermissionsQueryOptions,
  adminTemplatesQueryOptions,
  type AdminAccountAccess,
  type AdminTemplate,
} from '@repo/entities/admin-access';
import {
  LoadFailedState,
  ToastNotice,
  Button,
  Text,
  YStack,
  Input,
  StatusPill,
  RefreshCw,
  Plus,
  Search,
  Tabs,
} from '@di/ui';
import { CardActionsMenu, surfaceStyles as surface, PAGE_SIZES, Pagination, usePagination } from '@di/ui/desktop.web';
import { AccessEditor } from './access-editor';
import { TemplateEditor } from './template-editor';
import { useConsoleText } from '@/shared/i18n';
import { contentColumnWidth, formatLoadedAt } from '@/shared/lib';
export function AdminPermissionsPage({
  client,
  sessionScope,
  getScope,
  view,
  permissionCodes,
  onNavigate,
  basePath,
}: {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  view: string;
  permissionCodes: string[];
  onNavigate: (p: string) => void;
  basePath: string;
}) {
  const { t } = useConsoleText();
  const can = (code: string) => permissionCodes.includes('admin.' + code);
  const [tab, setTab] = useState(can('access.read') ? 'accounts' : 'templates'),
    [search, setSearch] = useState(''),
    [page, setPage] = useState(0),
    [size, setSize] = useState(10);
  const [editing, setEditing] = useState<AdminTemplate | null | undefined>();
  const accounts = useQuery({
    ...adminAccountsQueryOptions(client, sessionScope),
    enabled: can('access.read'),
  });
  const catalog = useQuery({
    ...adminPermissionsQueryOptions(client, sessionScope),
    enabled: can('permission.read'),
  });
  const templates = useQuery({
    ...adminTemplatesQueryOptions(client, sessionScope),
    enabled: can('template.read'),
  });
  const nameOf = (a: AdminAccountAccess) => a.name ?? a.email ?? '—';
  const roleOf = (a: AdminAccountAccess) => (a.type === 'ADMIN' ? t('Quản trị viên') : t('Đối tác'));
  const needle = search.trim().toLocaleLowerCase('vi');
  const selected = accounts.data?.find((a) => a.accountId === decodeURIComponent(view));
  const filtered = (accounts.data ?? []).filter((a) =>
    `${nameOf(a)} ${a.email ?? ''} ${roleOf(a)}`.toLocaleLowerCase('vi').includes(needle),
  );
  const currentPage = Math.min(page, Math.max(0, Math.ceil(filtered.length / size) - 1));
  const templateRows = (templates.data ?? []).filter((item) =>
    `${adminTemplateLabel(item, t)} ${adminTemplateDescription(item, t)} ${item.code}`
      .toLocaleLowerCase('vi')
      .includes(needle),
  );
  const templatePaging = usePagination(templateRows, 10);
  const refresh = () => {
    if (can('access.read')) void accounts.refetch();
    if (can('permission.read')) void catalog.refetch();
    if (can('template.read')) void templates.refetch();
  };
  const deps = { client, sessionScope, getScope };
  return (
    <YStack gap={12} minWidth={0}>
      <div data-console-toolbar="true" className={surface.toolbarRow}>
        <label className={`${surface.search} ${surface.searchGrow}`}>
          <Search size={16} color="$muted" />
          <Input
            appearance="embedded"
            aria-label={t('Tìm phân quyền')}
            placeholder={tab === 'accounts' ? t('Tìm tên hoặc email') : t('Tìm mẫu phân quyền')}
            value={search}
            onChangeText={(v) => {
              setSearch(v);
              setPage(0);
              templatePaging.setPage(0);
            }}
          />
        </label>
        <div data-console-toolbar="true" className={surface.toolbarActions}>
          <Button intent="ghost" disabled={accounts.isFetching || templates.isFetching} onPress={refresh}>
            <RefreshCw size={16} color="$actionTextThemed" />
            {t('Làm mới')}
          </Button>
          {tab === 'templates' && can('template.update') && catalog.isSuccess && (
            <Button onPress={() => setEditing(null)}>
              <Plus size={16} color="$primaryForeground" />
              {t('Tạo mẫu')}
            </Button>
          )}
        </div>
      </div>
      <Tabs
        value={tab}
        onChange={(v) => {
          setTab(v);
          setSearch('');
          setPage(0);
          templatePaging.setPage(0);
        }}
        items={[
          ...(can('access.read')
            ? [
                {
                  value: 'accounts',
                  label: t('Tài khoản'),
                  count: accounts.data?.length,
                },
              ]
            : []),
          ...(can('template.read')
            ? [
                {
                  value: 'templates',
                  label: t('Mẫu phân quyền'),
                  count: templates.data?.length,
                },
              ]
            : []),
        ]}
      />
      <section
        className={surface.list}
        aria-label={tab === 'accounts' ? t('Phân quyền tài khoản') : t('Mẫu phân quyền')}
      >
        {(accounts.isError || catalog.isError || templates.isError) && (
          <ToastNotice
            tone="error"
            action={{ label: t('Thử lại'), onPress: refresh }}
            eventKey={accounts.error ?? catalog.error ?? templates.error}
          >
            {t('Không tải được dữ liệu phân quyền. Vui lòng làm mới.')}
          </ToastNotice>
        )}
        {tab === 'accounts' ? (
          <>
            {accounts.isPending && (
              <div className={surface.state}>
                <Text muted>{t('Đang tải tài khoản…')}</Text>
              </div>
            )}
            {accounts.isError ? (
              <LoadFailedState message={t('Chưa tải được danh sách tài khoản.')} onRetry={refresh} />
            ) : (
              <>
                <div className={surface.tableFlat}>
                  <DataTable
                    fit
                    appearance="flat"
                    label={t('Phân quyền tài khoản')}
                    rows={filtered.slice(currentPage * size, (currentPage + 1) * size)}
                    rowKey={(a) => a.accountId}
                    columns={[
                      {
                        key: 'name',
                        title: t('Tài khoản'),
                        width: 260,
                        // One-line cells are at least as wide as their longest value, so none clips (R6-web-08).
                        minWidth: contentColumnWidth(t('Tài khoản'), filtered.map(nameOf), { extra: 16 }),
                        render: (a) => (
                          <Text fontSize={14} fontWeight="600" numberOfLines={1}>
                            {nameOf(a)}
                          </Text>
                        ),
                      },
                      {
                        key: 'email',
                        title: t('Email'),
                        width: 260,
                        minWidth: contentColumnWidth(
                          t('Email'),
                          filtered.map((a) => a.email ?? '—'),
                        ),
                        render: (a) => (
                          <Text fontSize={14} numberOfLines={1}>
                            {a.email ?? '—'}
                          </Text>
                        ),
                      },
                      {
                        key: 'type',
                        title: t('Vai trò'),
                        width: 150,
                        minWidth: contentColumnWidth(t('Vai trò'), filtered.map(roleOf)),
                        render: (a) => <Text fontSize={14}>{roleOf(a)}</Text>,
                      },
                      {
                        key: 'permissions',
                        title: t('Quyền truy cập'),
                        width: 150,
                        minWidth: contentColumnWidth(t('Quyền truy cập'), [t('Toàn quyền')]),
                        render: (a) => (
                          <Text fontSize={14}>
                            {a.type === 'ADMIN' ? t('Toàn quyền') : t('{0} quyền', a.permissionCodes.length)}
                          </Text>
                        ),
                      },
                      {
                        key: 'status',
                        title: t('Trạng thái'),
                        width: 160,
                        minWidth: contentColumnWidth(t('Trạng thái'), [t('Đang hoạt động')], { extra: 24 }),
                        render: (a) => (
                          <StatusPill compact tone={a.active ? 'success' : 'neutral'}>
                            {a.active ? t('Đang hoạt động') : t('Đã khóa')}
                          </StatusPill>
                        ),
                      },
                      {
                        key: 'actions',
                        title: t('Thao tác'),
                        width: 90,
                        // The header stays on one line however the other columns share the card.
                        minWidth: contentColumnWidth(t('Thao tác'), []),
                        align: 'right',
                        render: (a) => (
                          <span className={surface.rowMenu}>
                            <CardActionsMenu
                              label={t('Thao tác cho {0}', nameOf(a))}
                              width={200}
                              options={[
                                {
                                  label: t('Xem quyền'),
                                  onSelect: () => {
                                    if (catalog.isSuccess) onNavigate(basePath + '/' + encodeURIComponent(a.accountId));
                                  },
                                },
                              ]}
                            />
                          </span>
                        ),
                      },
                    ]}
                  />
                </div>
                <div data-console-toolbar="true" className={surface.footer}>
                  <span>
                    {needle
                      ? t('{0} kết quả trong tổng số {1} tài khoản', filtered.length, accounts.data?.length ?? 0)
                      : t('{0} tài khoản', filtered.length)}
                  </span>
                  <Pagination
                    sizes={PAGE_SIZES}
                    page={currentPage}
                    size={size}
                    total={filtered.length}
                    onPage={setPage}
                    onSize={(v) => {
                      setSize(v);
                      setPage(0);
                    }}
                    updatedAt={formatLoadedAt(accounts.dataUpdatedAt)}
                    label={t('Phân trang tài khoản')}
                  />
                </div>
              </>
            )}
          </>
        ) : (
          <>
            {templates.isPending && (
              <div className={surface.state}>
                <Text muted>{t('Đang tải mẫu phân quyền…')}</Text>
              </div>
            )}
            {templates.isError ? (
              <LoadFailedState message={t('Chưa tải được mẫu phân quyền.')} onRetry={refresh} />
            ) : (
              <>
                <div className={surface.tableFlat}>
                  <DataTable
                    fit
                    appearance="flat"
                    label={t('Mẫu phân quyền')}
                    rows={templatePaging.rows}
                    rowKey={(item) => item.code}
                    columns={[
                      {
                        key: 'name',
                        title: t('Mẫu phân quyền'),
                        width: 240,
                        minWidth: contentColumnWidth(
                          t('Mẫu phân quyền'),
                          templateRows.map((item) => adminTemplateLabel(item, t)),
                          { extra: 16 },
                        ),
                        render: (item) => (
                          <Text fontSize={14} fontWeight="600" numberOfLines={1}>
                            {adminTemplateLabel(item, t)}
                          </Text>
                        ),
                      },
                      {
                        key: 'description',
                        title: t('Mô tả'),
                        minWidth: contentColumnWidth(t('Mô tả'), []),
                        width: 320,
                        render: (item) => <Text fontSize={14}>{adminTemplateDescription(item, t) || '—'}</Text>,
                      },
                      {
                        key: 'count',
                        title: t('Quyền'),
                        minWidth: contentColumnWidth(t('Quyền'), []),
                        width: 100,
                        align: 'right',
                        render: (item) => <Text fontSize={14}>{item.permissionCodes.length}</Text>,
                      },
                      {
                        key: 'status',
                        title: t('Trạng thái'),
                        width: 160,
                        minWidth: contentColumnWidth(t('Trạng thái'), [t('Ngừng áp dụng')], { extra: 24 }),
                        render: (item) => (
                          <StatusPill compact tone={item.active ? 'success' : 'neutral'}>
                            {item.active ? t('Đang sử dụng') : t('Ngừng áp dụng')}
                          </StatusPill>
                        ),
                      },
                      {
                        key: 'actions',
                        title: t('Thao tác'),
                        width: 90,
                        // The header stays on one line however the other columns share the card.
                        minWidth: contentColumnWidth(t('Thao tác'), []),
                        align: 'right',
                        render: (item) =>
                          can('template.update') ? (
                            <span className={surface.rowMenu}>
                              <CardActionsMenu
                                label={t('Thao tác cho {0}', adminTemplateLabel(item, t))}
                                width={200}
                                options={[
                                  {
                                    label: t('Chỉnh sửa'),
                                    onSelect: () => {
                                      if (catalog.isSuccess) setEditing(item);
                                    },
                                  },
                                ]}
                              />
                            </span>
                          ) : (
                            <Text muted fontSize={13}>
                              {t('Chỉ xem')}
                            </Text>
                          ),
                      },
                    ]}
                  />
                </div>
                <div data-console-toolbar="true" className={surface.footer}>
                  <span>
                    {needle
                      ? t('{0} kết quả trong tổng số {1} mẫu', templateRows.length, templates.data?.length ?? 0)
                      : t('{0} mẫu', templateRows.length)}
                  </span>
                  <Pagination
                    page={templatePaging.page}
                    size={templatePaging.size}
                    total={templatePaging.total}
                    onPage={templatePaging.setPage}
                    updatedAt={formatLoadedAt(templates.dataUpdatedAt)}
                    label={t('Phân trang mẫu phân quyền')}
                  />
                </div>
              </>
            )}
          </>
        )}
      </section>
      {selected && catalog.data && (
        <AccessEditor
          key={selected.accountId}
          {...deps}
          account={selected}
          name={nameOf(selected)}
          actorName={(accountId) => {
            const actor = accounts.data?.find((a) => a.accountId === accountId);
            return actor && nameOf(actor);
          }}
          catalog={catalog.data}
          templates={templates.data ?? []}
          canUpdate={can('access.update')}
          canHistory={can('access.history')}
          onClose={() => onNavigate(basePath)}
        />
      )}
      {editing !== undefined && catalog.data && (
        <TemplateEditor
          key={editing?.code ?? 'new'}
          {...deps}
          template={editing}
          catalog={catalog.data}
          onClose={() => setEditing(undefined)}
        />
      )}
    </YStack>
  );
}
