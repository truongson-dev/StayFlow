import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LoadFailedState,
  ToastNotice,
  Button,
  FormField,
  Input,
  StatusPill,
  Text,
  YStack,
  Plus,
  Search,
  Form,
  useForm,
} from '@di/ui';
import {
  DesktopOverlayClose,
  useDraftChanges,
  CardActionsMenu,
  DesktopOverlay,
  usePagination,
  surfaceStyles as surface,
  Pagination,
} from '@di/ui/desktop.web';
import type { HttpClient } from '@repo/shared/api';
import { formatMoney, formatPhone, translateFieldErrors } from '@repo/shared/lib';
import { supplierCollectionQueryOptions, type Supplier } from '@repo/entities/inventory';
import { manageSupplierMutationOptions, supplierFieldErrors, supplierFieldOrder } from '@repo/features/manage-supplier';
import { requestError, useActiveScope } from '@/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { ListEmptyState } from '@/shared/ui';

type Dependencies = Parameters<typeof manageSupplierMutationOptions>[0];
const contactFields = ['phone', 'email', 'taxCode', 'address', 'note'] as const;
type Contact = Record<(typeof contactFields)[number], string>;

/** Suppliers with their open payable; deactivating is the supplier delete. */
export function SupplierPanel({
  canManage,
  ...props
}: {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  accommodationId: string;
  canManage: boolean;
}) {
  const { t, message, intl } = useConsoleText();
  const queryClient = useQueryClient();
  const getScope = useActiveScope(props.getScope);
  const deps: Dependencies = { ...props, getScope, queryClient };
  const query = useQuery(supplierCollectionQueryOptions(deps));
  const manage = useMutation(manageSupplierMutationOptions(deps));
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Supplier | null>();
  const needle = search.trim().toLocaleLowerCase('vi');
  const rows = useMemo(
    () =>
      (query.data ?? [])
        .filter((supplier) =>
          `${supplier.code} ${supplier.name} ${supplier.phone ?? ''} ${supplier.taxCode ?? ''}`
            .toLocaleLowerCase('vi')
            .includes(needle),
        )
        .sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.name.localeCompare(b.name, 'vi')),
    [query.data, needle],
  );
  const paging = usePagination(rows);
  const filtered = !!needle;
  // The empty state offers the same button, so the toolbar one steps aside while there is no supplier at all.
  const first = query.isSuccess && rows.length === 0 && !filtered;
  return (
    <YStack gap={20} minWidth={0}>
      <section className={surface.list} aria-label={t('Nhà cung cấp')}>
        <div data-console-toolbar="true" className={surface.toolbarRow}>
          <label className={`${surface.search} ${surface.searchWide}`}>
            <Search size={18} color="$muted" />
            <Input
              appearance="embedded"
              aria-label={t('Tìm theo mã, tên, số điện thoại, mã số thuế')}
              placeholder={t('Tìm theo mã, tên, số điện thoại, mã số thuế')}
              value={search}
              onChangeText={setSearch}
            />
          </label>
          {canManage && !first && (
            <div data-console-toolbar="true" className={surface.toolbarActions}>
              <Button onPress={() => setEditing(null)}>
                <Plus size={16} color="$primaryForeground" />
                {t('Thêm nhà cung cấp')}
              </Button>
            </div>
          )}
        </div>
        {query.isPending && (
          <div className={surface.state}>
            <Text muted>{t('Đang tải nhà cung cấp…')}</Text>
          </div>
        )}
        {query.isError && (
          <>
            <ToastNotice action={{ label: t('Thử lại'), onPress: () => void query.refetch() }} eventKey={query.error}>
              {t('Không tải được nhà cung cấp.')}
            </ToastNotice>
            <LoadFailedState message={t('Chưa tải được nhà cung cấp.')} onRetry={() => void query.refetch()} />
          </>
        )}
        {manage.error && (
          <ToastNotice tone="error" eventKey={manage.error}>
            {message(requestError(manage.error))}
          </ToastNotice>
        )}
        {query.isSuccess && (
          <>
            <div className={surface.tableFlat}>
              <DataTable
                fit
                appearance="flat"
                label={t('Nhà cung cấp')}
                filtered={filtered}
                emptyState={
                  <ListEmptyState
                    title={t('Chưa có nhà cung cấp')}
                    message={t('Lưu thông tin những nơi cơ sở nhập hàng.')}
                    step={
                      canManage
                        ? {
                            hint: t('Thêm nhà cung cấp để gắn vào phiếu kho khi cần.'),
                            label: t('Thêm nhà cung cấp'),
                            onPress: () => setEditing(null),
                          }
                        : undefined
                    }
                  />
                }
                rows={paging.rows}
                rowKey={(supplier) => supplier.id}
                columns={[
                  {
                    key: 'code',
                    title: t('Mã'),
                    width: 110,
                    render: (supplier) => (
                      <Text fontSize={14} fontWeight="600">
                        {supplier.code}
                      </Text>
                    ),
                  },
                  {
                    key: 'name',
                    title: t('Tên'),
                    // R7-console-08: the name takes the spare width and wraps to a second line before it is cut.
                    width: 320,
                    render: (supplier) => (
                      <Text fontSize={14} numberOfLines={2}>
                        {supplier.name}
                      </Text>
                    ),
                  },
                  {
                    key: 'phone',
                    title: t('Số điện thoại'),
                    width: 150,
                    render: (supplier) => (
                      <Text fontSize={14}>{supplier.phone ? formatPhone(supplier.phone) : '—'}</Text>
                    ),
                  },
                  {
                    key: 'tax',
                    title: t('Mã số thuế'),
                    width: 150,
                    render: (supplier) => <Text fontSize={14}>{supplier.taxCode ?? '—'}</Text>,
                  },
                  {
                    key: 'payable',
                    title: t('Còn phải trả'),
                    width: 150,
                    align: 'right',
                    render: (supplier) => <Text fontSize={14}>{formatMoney(supplier.payable, intl)}</Text>,
                  },
                  {
                    key: 'status',
                    title: t('Trạng thái'),
                    width: 150,
                    render: (supplier) => (
                      <StatusPill compact tone={supplier.isActive ? 'success' : 'neutral'}>
                        {supplier.isActive ? t('Đang hợp tác') : t('Ngừng hợp tác')}
                      </StatusPill>
                    ),
                  },
                  {
                    key: 'actions',
                    title: t('Thao tác'),
                    width: 90,
                    align: 'right',
                    render: (supplier) =>
                      canManage ? (
                        <span className={surface.rowMenu}>
                          <CardActionsMenu
                            label={t('Thao tác cho {0}', supplier.name)}
                            width={200}
                            options={[
                              { label: t('Sửa thông tin'), onSelect: () => setEditing(supplier) },
                              {
                                label: supplier.isActive ? t('Ngừng hợp tác') : t('Hợp tác lại'),
                                destructive: supplier.isActive,
                                separatorBefore: true,
                                onSelect: () => {
                                  if (manage.isPending) return;
                                  manage.reset();
                                  manage.mutate({
                                    kind: 'update',
                                    id: supplier.id,
                                    input: { isActive: !supplier.isActive },
                                  });
                                },
                              },
                            ]}
                          />
                        </span>
                      ) : null,
                  },
                ]}
              />
            </div>
            <div data-console-toolbar="true" className={surface.footer}>
              <span>{t('{0} nhà cung cấp', rows.length)}</span>
              <Pagination
                page={paging.page}
                total={paging.total}
                size={paging.size}
                onPage={paging.setPage}
                label={t('Phân trang nhà cung cấp')}
              />
            </div>
          </>
        )}
      </section>
      {editing !== undefined && (
        <SupplierEditor
          key={editing?.id ?? 'new'}
          deps={deps}
          supplier={editing}
          onClose={() => setEditing(undefined)}
        />
      )}
    </YStack>
  );
}

function SupplierEditor({
  deps,
  supplier,
  onClose,
}: {
  deps: Dependencies;
  supplier: Supplier | null;
  onClose: () => void;
}) {
  const { t, message } = useConsoleText();
  const manage = useMutation(manageSupplierMutationOptions(deps));
  const [name, setName] = useState(supplier?.name ?? '');
  const [contact, setContact] = useState<Contact>({
    phone: supplier?.phone ?? '',
    email: supplier?.email ?? '',
    taxCode: supplier?.taxCode ?? '',
    address: supplier?.address ?? '',
    note: supplier?.note ?? '',
  });
  const busy = manage.isPending;
  const labels: Record<keyof Contact, string> = {
    phone: t('Số điện thoại'),
    email: t('Email'),
    taxCode: t('Mã số thuế'),
    address: t('Địa chỉ'),
    note: t('Ghi chú'),
  };
  const dirty = useDraftChanges({ name, contact });
  const form = useForm({
    errors: translateFieldErrors(supplierFieldErrors({ name, ...contact }), message),
    order: supplierFieldOrder,
    busy,
  });
  const save = () =>
    manage.mutate(
      supplier
        ? { kind: 'update', id: supplier.id, input: { name, ...contact } }
        : { kind: 'create', input: { name, ...contact } },
      { onSuccess: onClose },
    );
  return (
    <Form form={form} onSubmit={save}>
      <DesktopOverlay
        isDirty={dirty}
        closeDisabled={busy}
        showClose
        title={supplier ? t('Sửa nhà cung cấp {0}', supplier.code) : t('Thêm nhà cung cấp')}
        onClose={() => {
          if (!busy) onClose();
        }}
        footer={
          <>
            <DesktopOverlayClose intent="outline" disabled={busy} onPress={onClose}>
              {t('Hủy')}
            </DesktopOverlayClose>
            <Form.Submit component={Button} busyLabel={t('Đang xử lý…')}>
              {t('Lưu')}
            </Form.Submit>
          </>
        }
      >
        <FormField
          appearance="comfortable"
          required
          disabled={busy}
          label={t('Tên')}
          name="name"
          initialValue={name}
          onChange={(value) => {
            manage.reset();
            setName(value);
          }}
        />
        {contactFields.map((field) => (
          <FormField
            key={field}
            appearance="comfortable"
            multiline={field === 'note'}
            type={field === 'email' ? 'email' : 'text'}
            disabled={busy}
            label={labels[field]}
            name={field}
            initialValue={contact[field]}
            onChange={(value) => {
              manage.reset();
              setContact((current) => ({ ...current, [field]: value }));
            }}
          />
        ))}
        {manage.error && (
          <ToastNotice tone="error" eventKey={manage.error}>
            {message(requestError(manage.error))}
          </ToastNotice>
        )}
      </DesktopOverlay>
    </Form>
  );
}
