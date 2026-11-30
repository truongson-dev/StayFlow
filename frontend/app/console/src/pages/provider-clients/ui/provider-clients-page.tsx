import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { ConsoleSearchFilters as SearchFilters } from '@/shared/ui';
import { CardActionsMenu, SelectField, surfaceStyles as surface, PAGE_SIZES, Pagination } from '@di/ui/desktop.web';
import { agencyCollectionQueryOptions } from '@repo/entities/agency';
import { useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { requestOwnerPasswordResetMutationOptions } from '@repo/features/reset-owner-password';
import type { HttpClient } from '@repo/shared/api';
import { accommodationCollectionQueryOptions } from '@repo/entities/property';
import {
  OnboardingAnchor,
  LoadFailedState,
  ToastNotice,
  Text,
  YStack,
  Input,
  StatusPill,
  Button,
  Plus,
  RefreshCw,
  Search,
  Tabs,
} from '@di/ui';
import { AccommodationEditorDrawer } from '@/widgets/accommodation-editor';
import { ownerName, ownerSearchText } from '../lib/owner-contact';
import { ClientWizard } from './client-wizard';
import { AccommodationAvailabilityDialog } from './accommodation-availability-dialog';
import type { Accommodation } from '@repo/entities/property';
import { ClientDetailDrawer } from './client-detail-drawer';
import { useConsoleText } from '@/shared/i18n';
import { formatPhone } from '@repo/shared/lib';
import { accommodationModelLabel, contentColumnWidth, formatLoadedAt, requestError } from '@/shared/lib';
export function ProviderClientsPage({
  client,
  sessionScope,
  getScope,
  view = '',
  onNavigate,
  readOnly = false,
  basePath = '/provider/clients',
  canCreate = true,
  canUpdate = true,
  canChangeAvailability = false,
}: {
  readOnly?: boolean;
  basePath?: string;
  canCreate?: boolean;
  canUpdate?: boolean;
  canChangeAvailability?: boolean;
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  view?: string;
  onNavigate: (p: string) => void;
}) {
  const { t, message } = useConsoleText();
  const resetPassword = useMutation(requestOwnerPasswordResetMutationOptions({ client, sessionScope, getScope }));
  const sendingReset = useRef(false);
  const sendReset = (ownerId: string) => {
    if (!readOnly || sendingReset.current) return;
    sendingReset.current = true;
    resetPassword.mutate(ownerId, {
      onSettled: () => {
        sendingReset.current = false;
      },
    });
  };
  const [availability, setAvailability] = useState<Accommodation | null>(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('ALL');
  const [model, setModel] = useState('');
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(10);
  // R6-web-09: the client drawer shows the details first; "Sửa" swaps it for the form-width editor.
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const query = useQuery(accommodationCollectionQueryOptions(client, sessionScope));
  const agencyQuery = useQuery({
    ...agencyCollectionQueryOptions(client, sessionScope),
    enabled: readOnly,
  });
  const [agencyFilter, setAgencyFilter] = useState('');
  const agencyName = (id: string | null | undefined) => agencyQuery.data?.find((a) => a.id === id)?.name ?? '—';
  const hotels = query.data ?? [];
  const go = (v = '') => {
    setEditing(false);
    setSaved(false);
    onNavigate(basePath + (v ? '/' + v : ''));
  };
  const open = (id: string, edit = false) => {
    go(encodeURIComponent(id));
    setEditing(edit);
  };
  const editable = !readOnly && canUpdate;
  const selected = hotels.find((h) => h.id === decodeURIComponent(view));
  if (query.isPending)
    return (
      <div className={surface.state}>
        <Text muted>{t('Đang tải khách sạn…')}</Text>
      </div>
    );
  if (query.isError)
    return (
      <>
        <ToastNotice
          tone="error"
          action={{ label: t('Thử lại'), onPress: () => void query.refetch() }}
          eventKey={query.error}
        >
          {t('Không tải được khách hàng.')}
        </ToastNotice>
        <LoadFailedState message={t('Chưa tải được danh sách khách sạn.')} onRetry={() => void query.refetch()} />
      </>
    );
  if (view.startsWith('create') && !readOnly && canCreate)
    return (
      <ClientWizard
        client={client}
        sessionScope={sessionScope}
        getScope={getScope}
        hotels={hotels}
        onClose={() => go()}
      />
    );
  const filtered = hotels.filter(
    (h) =>
      (status === 'ALL' || h.status === status) &&
      (!model || h.type === model) &&
      (!agencyFilter || h.agencyId === agencyFilter) &&
      `${h.code} ${h.name} ${ownerSearchText(h)} ${h.email ?? ''}`
        .toLocaleLowerCase('vi')
        .includes(search.toLocaleLowerCase('vi')),
  );
  const currentPage = Math.min(page, Math.max(0, Math.ceil(filtered.length / size) - 1));
  const rows = filtered.slice(currentPage * size, (currentPage + 1) * size);
  // Fixed labels/figures retain their full minimum; hotel names and contact text wrap within bounded columns.
  const width = (header: string, cells: string[], extra?: number) => contentColumnWidth(header, cells, { extra });
  const filtering = !!search.trim() || !!model || !!agencyFilter;
  return (
    <YStack gap={20} minWidth={0}>
      {resetPassword.isSuccess && (
        <ToastNotice tone="success" eventKey={resetPassword.submittedAt}>
          {t('Đã gửi yêu cầu đặt lại mật khẩu tới email chủ khách sạn. Liên kết có hiệu lực trong 15 phút.')}
        </ToastNotice>
      )}
      {resetPassword.isError && (
        <ToastNotice tone="error" eventKey={resetPassword.error}>
          {message(requestError(resetPassword.error))}
        </ToastNotice>
      )}
      <OnboardingAnchor id="console:clients">
        <div data-console-toolbar="true" className={surface.toolbarRow}>
          <div className={surface.searchGroup}>
            <label className={`${surface.search} ${surface.searchGrow}`}>
              <Search size={16} color="$muted" />
              <Input
                appearance="embedded"
                aria-label={t('Tìm khách hàng')}
                placeholder={t('Tìm mã, tên khách sạn, chủ khách sạn hoặc email')}
                value={search}
                onChangeText={(v) => {
                  setSearch(v);
                  setPage(0);
                }}
              />
            </label>
            <SearchFilters label={t('Lọc')} closeLabel={t('Đóng')}>
              <div className={surface.filter}>
                <SelectField
                  appearance="popover"
                  accessibilityLabel={t('Mô hình khách sạn')}
                  value={model}
                  onValueChange={(v) => {
                    setModel(v);
                    setPage(0);
                  }}
                  options={[
                    { value: '', label: t('Tất cả mô hình') },
                    ...[...new Set(hotels.map((h) => h.type))].map((value) => ({
                      value,
                      label: t(accommodationModelLabel(value)),
                    })),
                  ]}
                />
              </div>
              {readOnly && (
                <div className={surface.filter}>
                  <SelectField
                    appearance="popover"
                    accessibilityLabel={t('Đối tác phụ trách')}
                    value={agencyFilter}
                    onValueChange={(v) => {
                      setAgencyFilter(v);
                      setPage(0);
                    }}
                    options={[
                      { value: '', label: t('Tất cả đối tác') },
                      ...(agencyQuery.data ?? []).map((a) => ({
                        value: a.id,
                        label: a.name,
                      })),
                    ]}
                  />
                </div>
              )}
            </SearchFilters>
          </div>
          <div data-console-toolbar="true" className={surface.toolbarActions}>
            <Button intent="ghost" disabled={query.isFetching} onPress={() => void query.refetch()}>
              <RefreshCw size={16} color="$actionTextThemed" />
              {t('Làm mới')}
            </Button>
            {!readOnly && canCreate && (
              <Button onPress={() => go('create')}>
                <Plus size={16} color="$primaryForeground" />
                {t('Tạo khách sạn')}
              </Button>
            )}
          </div>
        </div>
      </OnboardingAnchor>
      <Tabs
        value={status}
        onChange={(v) => {
          setStatus(v);
          setPage(0);
        }}
        items={[
          { value: 'ALL', label: t('Tất cả'), count: hotels.length },
          {
            value: 'active',
            label: t('Đang hoạt động'),
            count: hotels.filter((h) => h.status === 'active').length,
          },
          {
            value: 'suspended',
            label: t('Tạm ngưng'),
            count: hotels.filter((h) => h.status === 'suspended').length,
          },
        ]}
      />
      <section className={surface.list} aria-label={t('Danh sách khách hàng')}>
        <div className={surface.tableFlat}>
          <DataTable
            fit
            appearance="flat"
            label={t('Danh sách khách hàng')}
            rows={rows}
            rowKey={(h) => h.id}
            columns={[
              {
                key: 'hotel',
                title: t('Khách sạn'),
                width: 220,
                // Long names wrap so the inset table retains room for status and its action menu.
                minWidth: contentColumnWidth(
                  t('Khách sạn'),
                  rows.flatMap((h) => [h.name, h.code]),
                  { max: 220 },
                ),
                render: (h) => (
                  <YStack gap={2} minWidth={0} alignItems="flex-start">
                    <Button
                      intent="link"
                      height="auto"
                      alignSelf="stretch"
                      justifyContent="flex-start"
                      onPress={() => open(h.id)}
                    >
                      <Text
                        color="$actionTextThemed"
                        fontSize={14}
                        style={{ whiteSpace: 'normal', overflowWrap: 'anywhere', textAlign: 'left' }}
                      >
                        {h.name}
                      </Text>
                    </Button>
                    <Text muted fontSize={12}>
                      {h.code}
                    </Text>
                  </YStack>
                ),
              },
              ...(readOnly
                ? [
                    {
                      key: 'agency',
                      title: t('Đối tác phụ trách'),
                      width: 180,
                      minWidth: width(t('Đối tác phụ trách'), []),
                      render: (h: (typeof hotels)[number]) => <Text fontSize={14}>{agencyName(h.agencyId)}</Text>,
                    },
                  ]
                : []),
              {
                key: 'type',
                title: t('Mô hình'),
                width: 130,
                minWidth: width(
                  t('Mô hình'),
                  rows.map((h) => t(accommodationModelLabel(h.type))),
                ),
                render: (h) => <Text fontSize={14}>{t(accommodationModelLabel(h.type))}</Text>,
              },
              {
                key: 'owner',
                title: t('Chủ khách sạn'),
                width: 170,
                minWidth: 140,
                render: (h) => <Text fontSize={14}>{ownerName(h)}</Text>,
              },
              {
                key: 'contact',
                title: t('Liên hệ'),
                width: 224,
                minWidth: contentColumnWidth(
                  t('Liên hệ'),
                  rows.flatMap((h) => [formatPhone(h.owner?.phone ?? ''), h.owner?.email ?? '']),
                  { max: 224 },
                ),
                render: (h) => (
                  <YStack gap={4} minWidth={0}>
                    {h.owner?.phone && (
                      <Text fontSize={14} style={{ overflowWrap: 'anywhere' }}>
                        {formatPhone(h.owner.phone)}
                      </Text>
                    )}
                    {h.owner?.email && (
                      <Text muted fontSize={12} style={{ overflowWrap: 'anywhere' }}>
                        {h.owner.email}
                      </Text>
                    )}
                    {!h.owner?.phone && !h.owner?.email && <Text muted>—</Text>}
                  </YStack>
                ),
              },
              {
                key: 'status',
                title: t('Trạng thái'),
                width: 150,
                minWidth: width(t('Trạng thái'), [t('Đang hoạt động')], 24),
                render: (h) => (
                  <StatusPill compact tone={h.status === 'active' ? 'success' : 'neutral'}>
                    {h.status === 'active' ? t('Đang hoạt động') : t('Tạm ngưng')}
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
                render: (h) => (
                  <span className={surface.rowMenu}>
                    <CardActionsMenu
                      label={t('Thao tác cho {0}', h.name)}
                      width={200}
                      options={[
                        { label: t('Xem chi tiết'), onSelect: () => open(h.id) },
                        ...(canChangeAvailability
                          ? [
                              {
                                label: t(h.status === 'active' ? 'Tạm ngưng khách sạn' : 'Mở lại khách sạn'),
                                destructive: h.status === 'active',
                                onSelect: () => setAvailability(h),
                              },
                            ]
                          : []),
                        ...(readOnly
                          ? [
                              {
                                label: t(resetPassword.isPending ? 'Đang gửi…' : 'Reset mật khẩu'),
                                onSelect: () => sendReset(h.ownerId),
                              },
                            ]
                          : []),
                        ...(editable ? [{ label: t('Sửa thông tin'), onSelect: () => open(h.id, true) }] : []),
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
            {filtering
              ? t('{0} kết quả trong tổng số {1} khách sạn', filtered.length, hotels.length)
              : t('{0} khách sạn', filtered.length)}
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
            label={t('Phân trang khách hàng')}
          />
        </div>
      </section>
      {selected && editing && editable && (
        <AccommodationEditorDrawer
          key={selected.id}
          client={client}
          sessionScope={sessionScope}
          getScope={getScope}
          accommodation={selected}
          onCancel={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            setSaved(true);
          }}
        />
      )}
      {selected && !(editing && editable) && (
        <ClientDetailDrawer
          hotel={selected}
          agencyName={agencyName(selected.agencyId)}
          readOnly={readOnly}
          client={client}
          sessionScope={sessionScope}
          getScope={getScope}
          saved={saved}
          onClose={() => go()}
          onEdit={
            editable
              ? () => {
                  setSaved(false);
                  setEditing(true);
                }
              : undefined
          }
          onAvailability={canChangeAvailability ? () => setAvailability(selected) : undefined}
          onResetPassword={readOnly ? () => sendReset(selected.ownerId) : undefined}
          resetting={resetPassword.isPending}
        />
      )}
      {availability && (
        <AccommodationAvailabilityDialog
          key={availability.id}
          hotel={availability}
          client={client}
          sessionScope={sessionScope}
          getScope={getScope}
          onClose={() => setAvailability(null)}
        />
      )}
    </YStack>
  );
}
