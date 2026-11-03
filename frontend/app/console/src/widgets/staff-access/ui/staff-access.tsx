import { useEffect, useState, useRef } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  LoadFailedState,
  ToastNotice,
  Button,
  Text,
  Input,
  Check,
  Users,
  Plus,
  Minus,
  ShieldCheck,
  FieldGroup,
  Form,
  useForm,
  useUiText,
} from '@di/ui';
import { DesktopOverlay, DesktopOverlayClose } from '@di/ui/desktop.web';
import type { HttpClient } from '@repo/shared/api';
import type { Staff } from '@repo/entities/staff';
import {
  myAccessQueryOptions,
  permissionLabel,
  permissionPresentation,
  groupPermissionsByResource,
  staffAccessQueryOptions,
  permissionsQueryOptions,
  roleTemplatesQueryOptions,
  staffAccessSelection,
  staffAccessRights,
  staffRoleLabel,
  type StaffAccessMode,
} from '@repo/entities/access';
import type { createApplyStaffRoles } from '@repo/features/apply-staff-roles';
import {
  staffAccessFieldErrors,
  staffAccessFieldOrder,
  type createGrantPermissions,
} from '@repo/features/grant-permissions';
import type { createRevokePermissions } from '@repo/features/revoke-permissions';
import type { createSetStaffDelegations } from '@repo/features/set-staff-delegations';
import { requestError } from '@/shared/lib';
import { translateFieldErrors } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import styles from './staff-access.module.css';

export interface StaffAccessFlows {
  roles: ReturnType<typeof createApplyStaffRoles>;
  grant: ReturnType<typeof createGrantPermissions>;
  revoke: ReturnType<typeof createRevokePermissions>;
  delegations: ReturnType<typeof createSetStaffDelegations>;
}

const labels: Record<StaffAccessMode, string> = {
  grant: 'Cấp quyền',
  revoke: 'Thu hồi quyền',
  roles: 'Thay đổi vai trò',
  delegations: 'Phạm vi ủy quyền',
};
/* Presentation only: hint + icon for each action card on the overview step. */
const actionHints: Record<StaffAccessMode, string> = {
  grant: 'Thêm quyền cấp riêng',
  revoke: 'Bỏ quyền đang có',
  roles: 'Thay thế toàn bộ quyền bằng vai trò',
  delegations: 'Quyền được cấp cho người khác',
};
const actionIcons: Record<StaffAccessMode, typeof Plus> = {
  grant: Plus,
  revoke: Minus,
  roles: Users,
  delegations: ShieldCheck,
};
export function StaffAccess({
  client,
  sessionScope,
  accommodationId,
  flows,
  staff,
  onClose,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  flows: StaffAccessFlows | null;
  staff: Staff;
  onClose: () => void;
}) {
  const { t, message } = useConsoleText();
  const uiText = useUiText();
  const actor = useQuery(myAccessQueryOptions(client, sessionScope, accommodationId));
  const current = useQuery(staffAccessQueryOptions(client, sessionScope, accommodationId, staff.id));
  const catalog = useQuery(permissionsQueryOptions(client, sessionScope));
  const roles = useQuery(roleTemplatesQueryOptions(client, sessionScope));
  const [mode, setMode] = useState<StaffAccessMode | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const selection = actor.data
    ? staffAccessSelection(actor.data, current.data, catalog.data ?? [], roles.data ?? [], mode, selected)
    : null;
  const rights = actor.data ? staffAccessRights(actor.data, staff) : null;
  const managerTarget = current.data?.roleCodes.includes('manager') === true;
  const modeAllowed =
    managerTarget && mode !== 'roles' ? false : mode === 'delegations' ? rights?.canDelegate : rights?.canEdit;
  const request = useMutation({
    retry: false,
    gcTime: 0,
    mutationFn: async () => {
      if (!flows || !mode || !selection?.valid || !current.data || !modeAllowed)
        throw new Error('Không thể xác minh thay đổi này.');
      const expectedRevision = current.data.revision;
      if (mode === 'roles')
        return flows.roles.submit({
          roleCodes: selected,
          expectedRevision,
        });
      if (mode === 'delegations')
        return flows.delegations.submit({
          delegatablePermissionCodes: selected,
          expectedRevision,
        });
      return flows[mode].submit({
        permissionCodes: selected,
        expectedRevision,
      });
    },
    onSuccess: () => edit(null),
  });
  const busy = request.isPending;
  /* Presentation only: the drawer body keeps its scroll offset from the overview
     step, so bring the selector into view whenever the step changes. */
  const stepRef = useRef<HTMLDivElement>(null);
  /* Presentation only: "show more" state for the overview permission grids. */
  const [currentExpanded, setCurrentExpanded] = useState(false);
  const [delegatableExpanded, setDelegatableExpanded] = useState(false);
  useEffect(() => {
    setCurrentExpanded(false);
    setDelegatableExpanded(false);
    let node: HTMLElement | null = stepRef.current?.parentElement ?? null;
    while (node && !/auto|scroll/.test(getComputedStyle(node).overflowY)) node = node.parentElement;
    if (node) node.scrollTop = 0;
  }, [mode]);
  const initialSelection =
    mode === 'roles'
      ? (current.data?.roleCodes ?? [])
      : mode === 'delegations'
        ? (current.data?.delegatablePermissionCodes ?? [])
        : [];
  const draftChanged = !!mode && JSON.stringify([...selected].sort()) !== JSON.stringify([...initialSelection].sort());
  function edit(next: StaffAccessMode | null) {
    if (flows) Object.values(flows).forEach((flow) => flow.reset());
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
  }
  const permissionName = (code: string) =>
    permissionLabel(code, uiText, catalog.data?.find((item) => item.code === code)?.name);
  // The role catalog keeps English template names; people read the same translated names as the Console header.
  const roleLabel = (code: string, fallback: string) => {
    const label = staffRoleLabel(code);
    return label ? message(label) : fallback;
  };
  const optionLabel = (item: { code: string; name: string }) =>
    mode === 'roles' ? roleLabel(item.code, item.name) : permissionLabel(item.code, uiText, item.name);
  const filteredOptions =
    selection?.options.filter((item) =>
      `${optionLabel(item)} ${item.name} ${item.description ?? ''}`
        .toLocaleLowerCase('vi')
        .includes(search.toLocaleLowerCase('vi')),
    ) ?? [];
  function toggleOption(code: string) {
    if (!mode) return;
    flows?.[mode].reset();
    request.reset();
    setSelected(selected.includes(code) ? selected.filter((value) => value !== code) : [...selected, code]);
  }
  const optionRow = (
    item: { code: string; name: string; description?: string | null },
    label: string,
    hint?: string | null,
  ) => {
    const checked = selected.includes(item.code);
    return (
      <button
        key={item.code}
        type="button"
        role="checkbox"
        aria-checked={checked}
        aria-label={optionLabel(item)}
        disabled={busy}
        className={styles.item}
        onClick={() => toggleOption(item.code)}
      >
        <span className={styles.box} aria-hidden="true">
          {checked && <Check size={12} color="$background" />}
        </span>
        {hint ? (
          <span className={styles.itemLines}>
            <span>{label}</span>
            <span className={styles.itemHint}>{hint}</span>
          </span>
        ) : (
          <span className={styles.itemText}>{label}</span>
        )}
      </button>
    );
  };
  /** Compact resource/action grid; `limit` folds groups past it behind a "show more" toggle (UI only). */
  const permissionChips = (
    codes: string[],
    options?: { limit?: number; expanded?: boolean; onToggle?: () => void },
  ) => {
    if (!codes.length) return <Text muted>{t('Chưa có quyền nào.')}</Text>;
    const groups = groupPermissionsByResource(codes.map((code) => ({ code })));
    const foldable = options?.limit !== undefined && !!options.onToggle && groups.length > options.limit;
    const collapsed = foldable && !options?.expanded;
    const visible = collapsed ? groups.slice(0, options?.limit) : groups;
    return (
      <div className={styles.chipBlock}>
        <div className={styles.chipGrid}>
          {visible.map((group) => (
            <div key={group.resource} className={styles.chipCell}>
              <span className={styles.chipResource}>{uiText(group.resource)}</span>
              <span className={styles.chipLine}>
                {group.members.map((item) => (
                  <span key={item.code} className={styles.chip} title={permissionName(item.code)}>
                    {uiText(permissionPresentation(item.code).action)}
                  </span>
                ))}
              </span>
            </div>
          ))}
        </div>
        {foldable && (
          <button type="button" className={styles.chipToggle} aria-expanded={!collapsed} onClick={options?.onToggle}>
            {collapsed ? t('Xem tất cả {0} nhóm', groups.length) : t('Thu gọn')}
          </button>
        )}
      </div>
    );
  };
  const roleName = (code: string) => roleLabel(code, roles.data?.find((item) => item.code === code)?.name ?? code);
  const queries = [actor, current, catalog, roles];
  const loaded = queries.every((query) => query.isSuccess);
  const fieldErrors =
    mode && selection
      ? staffAccessFieldErrors({
          mode,
          selected,
          available: selection.options.map((item) => item.code),
          policy: selection,
        })
      : {};
  const form = useForm({
    errors: translateFieldErrors(fieldErrors, message),
    order: staffAccessFieldOrder,
    busy,
  });
  // The actor may not take this action at all (D5): disabled with the reason, never a field problem.
  const blocked = !modeAllowed
    ? t('Bạn không có quyền thực hiện thay đổi này.')
    : selection?.rolesLocked
      ? t('Chỉ chủ khách sạn hoặc quản lý mới đổi được vai trò của quản lý.')
      : null;
  return (
    <Form form={form} onSubmit={() => request.mutate()}>
      <DesktopOverlay
        isDirty={draftChanged}
        closeDisabled={busy}
        showClose
        title={t('Quyền hạn · {0}', staff.name)}
        onClose={() => {
          if (!busy) onClose();
        }}
        footer={
          <>
            <DesktopOverlayClose intent="outline" disabled={busy} onPress={() => (mode ? edit(null) : onClose())}>
              {mode ? t('Quay lại') : t('Đóng')}
            </DesktopOverlayClose>
            {mode && (
              <Form.Submit
                component={Button}
                disabled={!loaded}
                blocked={loaded && blocked}
                busyLabel={t('Đang xử lý…')}
              >
                {t('Xác nhận thay đổi')}
              </Form.Submit>
            )}
          </>
        }
      >
        {queries.some((query) => query.isPending) && <Text>{t('Đang tải quyền hạn…')}</Text>}
        {queries.some((query) => query.isError) && (
          <>
            <ToastNotice
              eventKey={queries.find((query) => query.isError)?.error}
              action={{ label: t('Thử lại'), onPress: () => void Promise.all(queries.map((query) => query.refetch())) }}
            >
              {t('Không tải được quyền hạn.')}
            </ToastNotice>
            <LoadFailedState
              message={t('Chưa tải được quyền hạn.')}
              onRetry={() => void Promise.all(queries.map((query) => query.refetch()))}
            />
          </>
        )}
        {loaded &&
          current.data &&
          (!mode ? (
            <>
              <div className={styles.summaryCard}>
                <div className={styles.summaryRow}>
                  <span className={styles.summaryLabel}>{t('Vai trò')}</span>
                  <span className={styles.rolePills}>
                    {current.data.roleCodes.length ? (
                      current.data.roleCodes.map((code) => (
                        <span key={code} className={styles.rolePill}>
                          {roleName(code)}
                        </span>
                      ))
                    ) : (
                      <span className={styles.summaryLabel}>{t('Chưa có vai trò')}</span>
                    )}
                  </span>
                </div>
                <div className={styles.stats}>
                  <div className={styles.stat}>
                    <span className={styles.statValue}>{current.data.permissionCodes.length}</span>
                    <span className={styles.summaryLabel}>{t('Quyền hiện tại')}</span>
                  </div>
                  <div className={styles.stat}>
                    <span className={styles.statValue}>{current.data.delegatablePermissionCodes.length}</span>
                    <span className={styles.summaryLabel}>{t('Có thể ủy quyền')}</span>
                  </div>
                  <div className={styles.stat}>
                    <span className={styles.statValue}>
                      {groupPermissionsByResource(current.data.permissionCodes.map((code) => ({ code }))).length}
                    </span>
                    <span className={styles.summaryLabel}>{t('Nhóm chức năng')}</span>
                  </div>
                </div>
              </div>
              {(() => {
                const actions = (Object.keys(labels) as StaffAccessMode[]).filter(
                  (value) =>
                    (!managerTarget || value === 'roles') &&
                    (value === 'delegations' ? rights?.canDelegate : rights?.canEdit),
                );
                return actions.length ? (
                  <div className={styles.actions}>
                    {actions.map((value) => {
                      const Icon = actionIcons[value];
                      return (
                        <button
                          key={value}
                          type="button"
                          className={styles.action}
                          data-tone={value === 'revoke' ? 'danger' : undefined}
                          onClick={() => edit(value)}
                        >
                          <span className={styles.actionIcon} aria-hidden="true">
                            <Icon size={16} color={value === 'revoke' ? '$red11' : '$primary'} />
                          </span>
                          <span className={styles.actionText}>
                            <span className={styles.actionLabel}>{t(labels[value])}</span>
                            <span className={styles.actionHint}>{t(actionHints[value])}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : null;
              })()}
              {managerTarget && (
                <Text muted>
                  {t(
                    'Quản lý có toàn quyền trong khách sạn như chủ khách sạn. Để giới hạn quyền, hãy đổi vai trò trước.',
                  )}
                </Text>
              )}
              <section className={styles.preview} aria-label={t('Quyền hiện tại')}>
                <p className={styles.previewTitle}>{t('Quyền hiện tại · {0}', current.data.permissionCodes.length)}</p>
                {current.data.permissionCodes.length ? (
                  permissionChips(current.data.permissionCodes, {
                    limit: 8,
                    expanded: currentExpanded,
                    onToggle: () => setCurrentExpanded((value) => !value),
                  })
                ) : (
                  <Text muted>{t('Chưa được cấp quyền.')}</Text>
                )}
              </section>
              <section
                className={
                  current.data.delegatablePermissionCodes.length
                    ? styles.preview
                    : `${styles.preview} ${styles.previewInline}`
                }
                aria-label={t('Quyền có thể cấp cho người khác')}
              >
                <p className={styles.previewTitle}>
                  {t('Quyền có thể cấp cho người khác · {0}', current.data.delegatablePermissionCodes.length)}
                </p>
                {current.data.delegatablePermissionCodes.length ? (
                  permissionChips(current.data.delegatablePermissionCodes, {
                    limit: 8,
                    expanded: delegatableExpanded,
                    onToggle: () => setDelegatableExpanded((value) => !value),
                  })
                ) : (
                  <span className={styles.previewEmpty}>{t('Chưa có phạm vi ủy quyền.')}</span>
                )}
              </section>
            </>
          ) : (
            <>
              <Text fontWeight="600">{t(labels[mode])}</Text>
              {mode === 'roles' && (
                <>
                  <Text>{t('Áp dụng vai trò thay thế toàn bộ quyền hiện tại, kể cả quyền cấp riêng.')}</Text>
                </>
              )}
              {mode === 'delegations' && (
                <Text>
                  {t('Thay thế phạm vi được cấp quyền cho người khác; không tự cấp quyền sử dụng chức năng.')}
                </Text>
              )}
              <>
                <div ref={stepRef} className={styles.searchBar}>
                  <Input
                    appearance="search"
                    aria-label={t('Tìm quyền hoặc vai trò')}
                    placeholder={t('Tìm quyền hoặc vai trò')}
                    value={search}
                    onChangeText={setSearch}
                  />
                  <FieldGroup name="selection" label={t(labels[mode])}>
                    <p className={styles.summary} aria-live="polite">
                      {mode === 'roles'
                        ? t('Đã chọn {0} vai trò', selected.length)
                        : t('Đã chọn {0} quyền', selected.length)}
                    </p>
                  </FieldGroup>
                </div>
                {mode === 'roles' ? (
                  <div className={styles.list}>
                    {filteredOptions.map((item) => optionRow(item, roleLabel(item.code, item.name), item.description))}
                  </div>
                ) : (
                  groupPermissionsByResource(filteredOptions).map((group) => (
                    <section key={group.resource} className={styles.group} aria-label={uiText(group.resource)}>
                      <div className={styles.groupHeader}>
                        <span className={styles.groupTitle}>{uiText(group.resource)}</span>
                        <span className={styles.groupCount}>
                          {group.members.filter((item) => selected.includes(item.code)).length}/{group.members.length}
                        </span>
                      </div>
                      <div className={styles.grid}>
                        {group.members.map((item) => optionRow(item, uiText(permissionPresentation(item.code).action)))}
                      </div>
                    </section>
                  ))
                )}
                {!selection?.options.length && <Text muted>{t('Không có mục khả dụng.')}</Text>}
                {!!selection?.options.length && !filteredOptions.length && (
                  <Text muted>{t('Không có quyền phù hợp.')}</Text>
                )}
                {mode === 'roles' && (
                  <section className={styles.preview} aria-label={t('Quyền sau thay đổi')}>
                    <p className={styles.previewTitle}>
                      {t('Quyền sau thay đổi · {0} quyền', selection?.rolePermissions.length ?? 0)}
                    </p>
                    {permissionChips(selection?.rolePermissions ?? [])}
                  </section>
                )}
              </>
            </>
          ))}
        {request.error && (
          <ToastNotice tone="error" eventKey={request.error}>
            {message(requestError(request.error))}
          </ToastNotice>
        )}
      </DesktopOverlay>
    </Form>
  );
}
