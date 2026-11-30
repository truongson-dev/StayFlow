import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { SelectField, surfaceStyles as surface, PAGE_SIZES, Pagination } from '@di/ui/desktop.web';
import { useState, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import { agencyCollectionQueryOptions, type Agency } from '@repo/entities/agency';
import { accommodationCollectionQueryOptions } from '@repo/entities/property';
import {
  agencyTransferFieldErrors,
  agencyTransferFieldOrder,
  manageAgencyMutationOptions,
} from '@repo/features/manage-agency';
import {
  LoadFailedState,
  ToastNotice,
  Button,
  FieldGroup,
  Form,
  Text,
  YStack,
  Input,
  StatusPill,
  Plus,
  RefreshCw,
  Search,
  Tabs,
  useForm,
  type FocusableControl,
} from '@di/ui';
import { CardActionsMenu, DesktopOverlay } from '@di/ui/desktop.web';
import { AgencyEditor } from './agency-editor';
import { AgencyMembers } from './agency-members';
import { useConsoleText } from '@/shared/i18n';
import { formatPhone, translateFieldErrors } from '@repo/shared/lib';
import { contentColumnWidth, formatLoadedAt, requestError } from '@/shared/lib';
import { useExistingLoginNotice } from '@/shared/ui';
export function ProviderAccountsPage({
  client,
  sessionScope,
  getScope,
  onPermissions,
}: {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  onPermissions: (id: string) => void;
}) {
  const { t, message } = useConsoleText();
  const [page, setPage] = useState(0),
    [size, setSize] = useState(10);
  const [search, setSearch] = useState(''),
    [status, setStatus] = useState('ALL');
  const [membersOf, setMembersOf] = useState<Agency | null>(null);
  const [editing, setEditing] = useState<Agency | null | undefined>();
  const [disabling, setDisabling] = useState<Agency | null>(null),
    [recipient, setRecipient] = useState('');
  const query = useQuery(agencyCollectionQueryOptions(client, sessionScope));
  const hotels = useQuery(accommodationCollectionQueryOptions(client, sessionScope));
  const queryClient = useQueryClient();
  const noticeExistingLogin = useExistingLoginNotice();
  const action = useMutation(
    manageAgencyMutationOptions({
      client,
      queryClient,
      sessionScope,
      getScope,
    }),
  );
  const agencies = query.data ?? [];
  const retry = () => {
    void query.refetch();
    void hotels.refetch();
  };
  const count = (id: string) => hotels.data?.filter((h) => h.agencyId === id).length ?? 0;
  const filtered = agencies.filter(
    (a) =>
      (status === 'ALL' || a.active === (status === 'active')) &&
      `${a.name} ${a.email} ${a.phone ?? ''}`.toLocaleLowerCase('vi').includes(search.toLocaleLowerCase('vi')),
  );
  const currentPage = Math.min(page, Math.max(0, Math.ceil(filtered.length / size) - 1));
  const reset = () => action.reset();
  const recipientSelect = useRef<FocusableControl>(null);
  const transfer = useForm({
    errors: translateFieldErrors(agencyTransferFieldErrors(disabling ? count(disabling.id) : 0, recipient), message),
    order: agencyTransferFieldOrder,
    busy: action.isPending,
  });
  const startDisable = (a: Agency) => {
    reset();
    if (a.active) {
      setRecipient('');
      transfer.reset();
      setDisabling(a);
    } else action.mutate({ kind: 'status', id: a.id, active: true });
  };
  return (
    <YStack gap={12} minWidth={0}>
      <div data-console-toolbar="true" className={surface.toolbarRow}>
        <label className={`${surface.search} ${surface.searchGrow}`}>
          <Search size={16} color="$muted" />
          <Input
            appearance="embedded"
            aria-label={t('Tìm đối tác')}
            placeholder={t('Tìm tên đối tác, email hoặc số điện thoại')}
            value={search}
            onChangeText={(v) => {
              setSearch(v);
              setPage(0);
            }}
          />
        </label>
        <div data-console-toolbar="true" className={surface.toolbarActions}>
          <Button
            intent="ghost"
            disabled={query.isFetching}
            onPress={() => {
              void query.refetch();
              void hotels.refetch();
            }}
          >
            <RefreshCw size={16} color="$actionTextThemed" />
            {t('Làm mới')}
          </Button>
          <Button
            onPress={() => {
              reset();
              setEditing(null);
            }}
          >
            <Plus size={16} color="$primaryForeground" />
            {t('Tạo đối tác')}
          </Button>
        </div>
      </div>
      <Tabs
        value={status}
        onChange={(v) => {
          setStatus(v);
          setPage(0);
        }}
        items={[
          { value: 'ALL', label: t('Tất cả'), count: agencies.length },
          {
            value: 'active',
            label: t('Đang hoạt động'),
            count: agencies.filter((a) => a.active).length,
          },
          {
            value: 'inactive',
            label: t('Đã khóa'),
            count: agencies.filter((a) => !a.active).length,
          },
        ]}
      />
      <section className={surface.list} aria-label={t('Danh sách đối tác')}>
        {query.isPending && (
          <div className={surface.state}>
            <Text muted>{t('Đang tải đối tác…')}</Text>
          </div>
        )}
        {(query.isError || hotels.isError) && (
          <ToastNotice
            tone="error"
            action={{ label: t('Thử lại'), onPress: retry }}
            eventKey={query.error ?? hotels.error}
          >
            {t('Không tải được dữ liệu. Vui lòng làm mới.')}
          </ToastNotice>
        )}
        {query.isError ? (
          <LoadFailedState message={t('Chưa tải được danh sách đối tác.')} onRetry={retry} />
        ) : (
          <div className={surface.tableFlat}>
            <DataTable
              filtered={status !== 'ALL' || !!search.trim()}
              emptyMessage={t('Chưa có đối tác.')}
              fit
              appearance="flat"
              label={t('Danh sách đối tác')}
              rows={filtered.slice(currentPage * size, (currentPage + 1) * size)}
              rowKey={(a) => a.id}
              columns={[
                {
                  key: 'name',
                  title: t('Đối tác'),
                  width: 220,
                  // Free text wraps within the inset table; headers, phone figures and actions keep their full minimum.
                  minWidth: contentColumnWidth(
                    t('Đối tác'),
                    filtered.map((a) => a.name),
                    { extra: 16, max: 220 },
                  ),
                  render: (a) => (
                    <Text fontSize={14} fontWeight="600" style={{ overflowWrap: 'anywhere' }}>
                      {a.name}
                    </Text>
                  ),
                },
                {
                  key: 'email',
                  title: t('Email'),
                  width: 224,
                  minWidth: contentColumnWidth(
                    t('Email'),
                    filtered.map((a) => a.email),
                    { max: 224 },
                  ),
                  render: (a) => (
                    <Text fontSize={14} style={{ overflowWrap: 'anywhere' }}>
                      {a.email}
                    </Text>
                  ),
                },
                {
                  key: 'phone',
                  title: t('Số điện thoại'),
                  width: 150,
                  minWidth: contentColumnWidth(
                    t('Số điện thoại'),
                    filtered.map((a) => (a.phone ? formatPhone(a.phone) : '—')),
                  ),
                  render: (a) => <Text fontSize={14}>{a.phone ? formatPhone(a.phone) : '—'}</Text>,
                },
                {
                  key: 'clients',
                  title: t('Khách hàng'),
                  minWidth: contentColumnWidth(t('Khách hàng'), []),
                  width: 120,
                  align: 'right',
                  render: (a) => <Text fontSize={14}>{hotels.isSuccess ? count(a.id) : '—'}</Text>,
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
                        label={t('Thao tác cho {0}', a.name)}
                        width={200}
                        options={[
                          {
                            label: t('Sửa thông tin'),
                            onSelect: () => {
                              reset();
                              setEditing(a);
                            },
                          },
                          { label: t('Thành viên'), onSelect: () => setMembersOf(a) },
                          {
                            label: a.active ? t('Khóa') : t('Kích hoạt'),
                            destructive: a.active,
                            separatorBefore: true,
                            onSelect: () => {
                              if (!action.isPending) startDisable(a);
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
        )}
        {action.isError && editing === undefined && !disabling && (
          <ToastNotice tone="error" eventKey={action.error}>
            {message(requestError(action.error))}
          </ToastNotice>
        )}
        {!query.isError && (
          <div data-console-toolbar="true" className={surface.footer}>
            <span>
              {search.trim()
                ? t('{0} kết quả trong tổng số {1} đối tác', filtered.length, agencies.length)
                : t('{0} đối tác', filtered.length)}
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
              updatedAt={formatLoadedAt(query.dataUpdatedAt)}
              label={t('Phân trang đối tác')}
            />
          </div>
        )}
      </section>
      {membersOf && (
        <AgencyMembers
          client={client}
          sessionScope={sessionScope}
          agency={membersOf}
          onClose={() => setMembersOf(null)}
          onPermissions={onPermissions}
        />
      )}
      {editing !== undefined && (
        <AgencyEditor
          key={editing?.id ?? 'new'}
          agency={editing}
          busy={action.isPending}
          failure={action.error ?? undefined}
          onClose={() => {
            if (!action.isPending) setEditing(undefined);
          }}
          onSave={(input) =>
            action.mutate(editing ? { kind: 'update', id: editing.id, input } : { kind: 'create', input }, {
              onSuccess: (saved) => {
                noticeExistingLogin(saved);
                setEditing(undefined);
              },
            })
          }
        />
      )}
      {disabling && (
        <Form
          form={transfer}
          onSubmit={() =>
            action.mutate(
              {
                kind: 'status',
                id: disabling.id,
                active: false,
                ...(recipient ? { transferToAgencyId: recipient } : {}),
              },
              { onSuccess: () => setDisabling(null) },
            )
          }
        >
          <DesktopOverlay
            mode="dialog"
            title={t('Khóa {0}?', disabling.name)}
            onClose={() => {
              if (!action.isPending) setDisabling(null);
            }}
            footer={
              <>
                <Button intent="outline" disabled={action.isPending} onPress={() => setDisabling(null)}>
                  {t('Hủy')}
                </Button>
                <Form.Submit intent="danger" disabled={!hotels.isSuccess}>
                  {action.isPending ? t('Đang chuyển giao…') : t('Xác nhận khóa')}
                </Form.Submit>
              </>
            }
          >
            <Text>
              {count(disabling.id) > 0
                ? t(
                    'Chuyển toàn bộ {0} khách sạn cùng ticket sang một đối tác đang hoạt động để hoàn tất khóa.',
                    count(disabling.id),
                  )
                : t('Agency chưa có khách hàng. Khóa sẽ dừng quyền truy cập của các thành viên hiện tại.')}
            </Text>
            {count(disabling.id) > 0 && (
              <FieldGroup control={recipientSelect} name="recipient" label={t('Đối tác tiếp nhận')}>
                <SelectField
                  ref={recipientSelect}
                  appearance="popover"
                  accessibilityLabel={t('Đối tác tiếp nhận')}
                  value={recipient}
                  onValueChange={setRecipient}
                  options={[
                    { value: '', label: t('Chọn đối tác tiếp nhận') },
                    ...agencies
                      .filter((a) => a.active && a.id !== disabling.id)
                      .map((a) => ({ value: a.id, label: a.name })),
                  ]}
                />
              </FieldGroup>
            )}
            <Text muted>
              {t('Lịch sử ticket được giữ nguyên. Tài khoản chủ khách sạn và nhân viên tiếp tục hoạt động.')}
            </Text>
            {action.isError && (
              <ToastNotice tone="error" eventKey={action.error}>
                {message(requestError(action.error))}
              </ToastNotice>
            )}
          </DesktopOverlay>
        </Form>
      )}
    </YStack>
  );
}
