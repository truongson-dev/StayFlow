import { ListLayout } from '@di/ui/list-layout.native';
import { SearchFilterBar } from '@di/ui';
import { MobileDialog, MobileDialog as ContentDialog } from '../../../shared/ui';
import { useMobileHeaderRefresh } from '../../../widgets/mobile-header';
import { GrantPermissionPicker } from './grant-permission-picker';
import { PermissionSummary } from './permission-summary';
import { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  ToastNotice,
  Button,
  Badge,
  Disclosure,
  InteractionRow,
  Check,
  FieldGroup,
  Form,
  LoadFailedState,
  LoadingSkeleton,
  Spinner,
  Stack,
  Text,
  XStack,
  useForm,
  useUiText,
} from '../../../shared/mobile-ui';
import {
  staffAccessRights,
  staffAccessSelection,
  isPermissionDelegatable,
  type StaffAccessMode,
  hasPermission,
  permissionLabel,
  permissionPresentation,
  permissionsQueryOptions,
  roleTemplatesQueryOptions,
  staffAccessQueryOptions,
  type MyAccess,
} from '@repo/entities/access';
import type { Staff } from '@repo/entities/staff';
import type { CreateStaffDependencies } from '@repo/features/create-staff';
import { staffAccessFieldErrors, staffAccessFieldOrder } from '@repo/features/grant-permissions';
import { translateFieldErrors } from '@repo/shared/lib';
import { markText, useMobileText } from '../../../shared/lib';
import type { StaffAccessFlows } from '../model/types';

type Mode = StaffAccessMode;
const roleLabels: Record<string, string> = {
  manager: markText('Quản lý'),
  receptionist: markText('Lễ tân'),
  housekeeper: markText('Buồng phòng'),
  accountant: markText('Kế toán'),
  storekeeper: markText('Thủ kho'),
  owner: markText('Chủ cơ sở'),
};
const labels: Record<Mode, string> = {
  grant: markText('Cấp quyền'),
  revoke: markText('Thu hồi quyền'),
  roles: markText('Áp dụng vai trò'),
  delegations: markText('Quyền được ủy quyền'),
};
const domains = [
  { value: null, label: markText('Tất cả') },
  { value: 'task', label: markText('Công việc') },
  { value: 'communication', label: markText('Bộ đàm') },
];

export function StaffAccessPage({
  dependencies,
  staff,
  actor,
  createFlows,
  onModeChange,
}: {
  dependencies: CreateStaffDependencies;
  staff: Staff;
  actor: MyAccess;
  createFlows: (staffId: string) => StaffAccessFlows;
  onModeChange: () => void;
}) {
  const { t, message, dateLocale, errorText } = useMobileText();
  const uiText = useUiText();
  const { client, sessionScope, accommodationId } = dependencies;
  const current = useQuery(staffAccessQueryOptions(client, sessionScope, accommodationId, staff.id));
  const canReadCatalog = hasPermission(actor, 'authorization.permission.read');
  const catalog = useQuery({ ...permissionsQueryOptions(client, sessionScope), enabled: canReadCatalog });
  const roles = useQuery({ ...roleTemplatesQueryOptions(client, sessionScope), enabled: canReadCatalog });
  const [flows, setFlows] = useState<StaffAccessFlows | null>(null);
  const [mode, setMode] = useState<Mode | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [domainFilterOpen, setDomainFilterOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [domain, setDomain] = useState<string | null>(null);
  useEffect(() => {
    const value = createFlows(staff.id);
    setFlows(value);
    return () => value.dispose();
  }, [createFlows, staff.id]);
  const permissionName = (value: string) => permissionLabel(value, uiText);
  const roleName = (value: string) =>
    (roleLabels[value] ? t(roleLabels[value]) : undefined) ??
    roles.data?.find((item) => item.code === value)?.name ??
    value;
  const { canEdit, canDelegate } = staffAccessRights(actor, staff);
  const modeAllowed = mode === 'delegations' ? canDelegate : canEdit;
  const policy = staffAccessSelection(actor, current.data, catalog.data ?? [], roles.data ?? [], mode, selected);
  const { options, rolePermissions } = policy;
  const valid =
    policy.valid && (mode !== 'grant' || selected.every((code) => options.some((item) => item.code === code)));
  const filteredOptions = options.filter((item) =>
    `${mode === 'roles' ? roleName(item.code) : permissionName(item.code)} ${item.code}`
      .toLocaleLowerCase(dateLocale)
      .includes(search.trim().toLocaleLowerCase(dateLocale)),
  );
  const optionGroups = new Map<string, string[]>();
  for (const item of filteredOptions) {
    const resource = mode === 'roles' ? item.code : item.code.slice(0, item.code.lastIndexOf('.'));
    optionGroups.set(resource, [...(optionGroups.get(resource) ?? []), item.code]);
  }
  const request = useMutation({
    retry: false,
    gcTime: 0,
    mutationFn: async () => {
      if (!flows || !mode || !current.data || !valid || !modeAllowed) throw new Error('Access review is unavailable');
      const expectedRevision = current.data.revision;
      if (mode === 'revoke') return flows.revoke.submit({ permissionCodes: selected, expectedRevision });
      if (mode === 'roles') return flows.roles.submit({ roleCodes: selected, expectedRevision });
      if (mode === 'delegations')
        return flows.delegations.submit({ delegatablePermissionCodes: selected, expectedRevision });
      return flows[mode].submit({ permissionCodes: selected, expectedRevision });
    },
    onSuccess: () => {
      flows?.reset();
      setMode(null);
      setSelected([]);
      onModeChange();
    },
  });
  const busy = request.isPending;
  const form = useForm({
    errors: mode
      ? translateFieldErrors(
          staffAccessFieldErrors({ mode, selected, available: options.map((item) => item.code), policy }),
          message,
        )
      : {},
    order: staffAccessFieldOrder,
    busy,
  });
  function edit(next: Mode | null) {
    flows?.reset();
    request.reset();
    form.reset();
    setMode(next);
    setSearch('');
    setSelected(
      next === 'roles'
        ? (current.data?.roleCodes ?? [])
        : next === 'delegations'
          ? (current.data?.delegatablePermissionCodes ?? [])
          : [],
    );
    onModeChange();
  }
  const visiblePermissions =
    current.data?.permissionCodes.filter(
      (value) =>
        permissionName(value).toLocaleLowerCase(dateLocale).includes(search.trim().toLocaleLowerCase(dateLocale)) &&
        (!domain || catalog.data?.find((item) => item.code === value)?.domainCode === domain),
    ) ?? [];
  useMobileHeaderRefresh({
    visible: !mode && !(current.isError && !current.data),
    disabled: current.isFetching,
    onPress: () => {
      void current.refetch();
      if (canReadCatalog) {
        void catalog.refetch();
        void roles.refetch();
      }
    },
  });
  return (
    <Stack flex={1} minHeight={0} backgroundColor="$surfaceWhiteThemed">
      <ListLayout
        gap={8}
        resetKey={`${mode}:${search}:${domain}`}
        toolbar={
          current.data && !mode ? (
            <SearchFilterBar
              appearance="quiet"
              value={search}
              onChange={setSearch}
              searchLabel={t('Tìm quyền…')}
              clearLabel={t('Xóa tìm kiếm')}
              filterActionLabel={t('Lọc')}
              filterCount={Number(Boolean(domain))}
              filterOpen={domainFilterOpen}
              onFilter={() => setDomainFilterOpen(true)}
            />
          ) : undefined
        }
      >
        <XStack gap={8} alignItems="center" paddingVertical={8}>
          <Stack flex={1} minWidth={0} gap={2}>
            <Text fontSize={14} lineHeight={20} fontWeight="600">
              {staff.name}
            </Text>
            <Text fontSize={12} lineHeight={16} color="$muted">
              {current.data?.roleCodes.map(roleName).join(' · ') || staff.email}
            </Text>
          </Stack>
          <Badge>{staff.active ? t('Hoạt động') : t('Tạm ngưng')}</Badge>
        </XStack>
        {current.isPending && <LoadingSkeleton />}
        {current.isError && (
          <ToastNotice tone="error" eventKey={current.error}>
            {errorText(current.error)}
          </ToastNotice>
        )}
        {current.isError && !current.data && (
          <LoadFailedState message={t('Chưa tải được quyền của nhân viên.')} onRetry={() => void current.refetch()} />
        )}

        {current.data &&
          (!mode ? (
            <>
              {domainFilterOpen && (
                <MobileDialog title={t('Lọc')} closeLabel={t('Đóng')} onClose={() => setDomainFilterOpen(false)}>
                  <XStack gap={8} flexWrap="wrap">
                    {domains
                      .filter(
                        (item) =>
                          !item.value ||
                          catalog.data?.some(
                            (permission) =>
                              permission.domainCode === item.value &&
                              current.data!.permissionCodes.includes(permission.code),
                          ),
                      )
                      .map((item) => (
                        <Button
                          key={item.label}
                          intent={domain === item.value ? 'secondary' : 'outline'}
                          accessibilityState={{ selected: domain === item.value }}
                          onPress={() => setDomain(item.value)}
                        >{`${t(item.label)} (${current.data!.permissionCodes.filter((value) => !item.value || catalog.data?.find((permission) => permission.code === value)?.domainCode === item.value).length})`}</Button>
                      ))}
                  </XStack>
                </MobileDialog>
              )}

              <PermissionSummary
                codes={visiblePermissions}
                emptyMessage={
                  current.data.permissionCodes.length ? t('Không tìm thấy quyền phù hợp.') : t('Chưa được cấp quyền.')
                }
                canRemove={canEdit ? (code) => isPermissionDelegatable(actor, code) : undefined}
                onRemove={
                  canEdit
                    ? (code) => {
                        edit('revoke');
                        setSelected([code]);
                      }
                    : undefined
                }
              />
              <Disclosure
                appearance="unboxed"
                title={`${t('Quyền có thể cấp cho người khác')} (${current.data.delegatablePermissionCodes.length})`}
              >
                <PermissionSummary
                  codes={current.data.delegatablePermissionCodes}
                  emptyMessage={t('Chưa có quyền được ủy quyền.')}
                />
              </Disclosure>
              {canEdit && (
                <>
                  <Button onPress={() => edit('grant')}>{t('Cấp thêm quyền')}</Button>
                  <Button intent="outline" onPress={() => edit('roles')}>
                    {t('Thay đổi vai trò')}
                  </Button>
                </>
              )}
              {canDelegate && (
                <Button intent="outline" onPress={() => edit('delegations')}>
                  {t('Thay đổi phạm vi ủy quyền')}
                </Button>
              )}
            </>
          ) : (
            <Form form={form} onSubmit={() => request.mutate()}>
              <ContentDialog
                title={t(labels[mode])}
                onClose={() => {
                  if (!busy) edit(null);
                }}
                footer={
                  <XStack gap={8}>
                    <Button intent="ghost" disabled={busy} onPress={() => edit(null)}>
                      {t('Quay lại')}
                    </Button>
                    <Form.Submit
                      flex={1}
                      blocked={
                        !modeAllowed
                          ? t('Bạn không có quyền thực hiện thao tác này.')
                          : policy.rolesLocked && t('Chỉ chủ khách sạn hoặc quản lý mới đổi được vai trò của quản lý.')
                      }
                      // The catalog must be loaded before a change is reviewed; problems with the choice show on press.
                      disabled={!flows || catalog.isError || roles.isError || catalog.isPending || roles.isPending}
                    >
                      {request.isPending
                        ? t('Đang xử lý…')
                        : mode === 'revoke'
                          ? t('Gỡ quyền')
                          : t('Xác nhận thay đổi')}
                    </Form.Submit>
                  </XStack>
                }
              >
                {mode === 'roles' && (
                  <Text fontSize={14} color="$muted">
                    {t(
                      'Áp dụng vai trò sẽ thay thế toàn bộ quyền hiện tại bằng quyền của các vai trò đã chọn, kể cả quyền đã cấp riêng.',
                    )}
                  </Text>
                )}
                {mode === 'delegations' && (
                  <Text>
                    {t(
                      'Phạm vi ủy quyền thay thế danh sách hiện tại. Việc này không tự cấp quyền sử dụng chức năng cho nhân viên.',
                    )}
                  </Text>
                )}
                {
                  <>
                    {mode === 'grant' &&
                      (catalog.isPending ? (
                        <LoadingSkeleton />
                      ) : catalog.isError ? (
                        <>
                          <ToastNotice
                            tone="error"
                            eventKey={catalog.error}
                            action={{ label: t('Tải lại danh mục'), onPress: () => void catalog.refetch() }}
                          >
                            {errorText(catalog.error)}
                          </ToastNotice>
                          <LoadFailedState
                            message={t('Chưa tải được danh mục quyền.')}
                            onRetry={() => void catalog.refetch()}
                          />
                        </>
                      ) : null)}
                    {mode === 'revoke' ? (
                      <FieldGroup name="selection" label={t(labels[mode])}>
                        <Stack gap={10}>
                          <Text>{t('Bạn muốn gỡ quyền sau khỏi {0}?', staff.name)}</Text>
                          <Text fontWeight="600">{selected.map(permissionName).join(', ')}</Text>
                        </Stack>
                      </FieldGroup>
                    ) : mode === 'grant' ? (
                      <FieldGroup name="selection" label={t(labels[mode])}>
                        <GrantPermissionPicker
                          options={options}
                          selected={selected}
                          busy={busy}
                          onChange={(codes) => {
                            flows?.reset();
                            request.reset();
                            setSelected(codes);
                          }}
                        />
                      </FieldGroup>
                    ) : (
                      <>
                        <SearchFilterBar
                          appearance="quiet"
                          value={search}
                          onChange={setSearch}
                          searchLabel={t('Tìm quyền hoặc vai trò')}
                          clearLabel={t('Xóa tìm kiếm')}
                        />
                        {(catalog.isFetching || roles.isFetching) && <Spinner />}
                        {(catalog.isError || roles.isError) && (
                          <ToastNotice
                            tone="error"
                            eventKey={catalog.error ?? roles.error}
                            action={{
                              label: t('Tải lại danh mục'),
                              onPress: () => {
                                void catalog.refetch();
                                void roles.refetch();
                              },
                            }}
                          >
                            {errorText(catalog.error ?? roles.error)}
                          </ToastNotice>
                        )}
                        {(catalog.isError || roles.isError) && (
                          <LoadFailedState
                            message={t('Chưa tải được danh mục quyền.')}
                            onRetry={() => {
                              void catalog.refetch();
                              void roles.refetch();
                            }}
                          />
                        )}
                        {!catalog.isPending &&
                          !roles.isPending &&
                          !catalog.isError &&
                          !roles.isError &&
                          !filteredOptions.length && (
                            <Text color="$muted">
                              {options.length
                                ? t('Không tìm thấy mục phù hợp. Thử từ khóa khác.')
                                : t('Không có mục khả dụng trong danh mục hiện tại.')}
                            </Text>
                          )}
                        <FieldGroup name="selection" label={t(labels[mode])}>
                          <Text fontSize={12} color="$muted">
                            {t('Đã chọn ({0}/100)', selected.length)}
                          </Text>
                        </FieldGroup>
                        {[...optionGroups].map(([resource, codes]) => (
                          <Stack key={resource} gap={4}>
                            {mode !== 'roles' && (
                              <Text fontSize={14} fontWeight="600">
                                {uiText(permissionPresentation(codes[0]!).resource)}
                              </Text>
                            )}
                            {codes.map((code) => (
                              <InteractionRow
                                key={code}
                                intent={selected.includes(code) ? 'secondary' : 'ghost'}
                                disabled={busy}
                                backgroundColor="$surfaceWhiteThemed"
                                borderRadius={12}
                                borderWidth={1}
                                borderColor={selected.includes(code) ? '$primary' : '$operationsBorderThemed'}
                                accessibilityRole="checkbox"
                                accessibilityState={{ checked: selected.includes(code) }}
                                onPress={() => {
                                  flows?.reset();
                                  request.reset();
                                  setSelected((previous) =>
                                    previous.includes(code)
                                      ? previous.filter((value) => value !== code)
                                      : [...previous, code],
                                  );
                                }}
                              >
                                <Text
                                  flex={1}
                                  fontSize={14}
                                  lineHeight={20}
                                  fontWeight={selected.includes(code) ? '600' : 'normal'}
                                >
                                  {mode === 'roles' ? roleName(code) : uiText(permissionPresentation(code).action)}
                                </Text>
                                {selected.includes(code) && <Check size={18} color="$primary" />}
                              </InteractionRow>
                            ))}
                          </Stack>
                        ))}
                        {options.length > 0 && (
                          <Text color="$muted">{t('Chọn quyền hợp lệ trong phạm vi được cấp (tối đa 100 mục).')}</Text>
                        )}
                      </>
                    )}
                  </>
                }
                {request.error && (
                  <ToastNotice tone="error" eventKey={request.error}>
                    {errorText(request.error)}
                  </ToastNotice>
                )}
                {mode === 'roles' && (
                  <Disclosure appearance="unboxed" title={`${t('Quyền sau thay đổi:')} (${rolePermissions.length})`}>
                    <PermissionSummary
                      codes={rolePermissions}
                      emptyMessage={t('Không còn quyền thực hiện thao tác.')}
                    />
                  </Disclosure>
                )}
              </ContentDialog>
            </Form>
          ))}
        {!mode && request.error && (
          <ToastNotice tone="error" eventKey={request.error}>
            {errorText(request.error)}
          </ToastNotice>
        )}
        {request.isSuccess && <ToastNotice tone="success">{t('Đã cập nhật quyền nhân viên.')}</ToastNotice>}
      </ListLayout>
    </Stack>
  );
}
