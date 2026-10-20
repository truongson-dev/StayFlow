import { staffAccessSelectionLimit as LIMIT, type StaffAccessMode } from '@repo/entities/access';
import type { FieldErrors } from '@repo/shared/lib';

/** A staff access change has one refusable value: the selected permissions or roles. */
export const staffAccessFieldOrder = ['selection'] as const;
export type StaffAccessField = (typeof staffAccessFieldOrder)[number];

/**
 * Problems of a staff access change (grant, revoke, roles, delegations). `available` lists the codes the actor may
 * still grant; `policy` is `staffAccessSelection(...)`, whose role rule (no permission outside the actor's
 * delegation) is reported as an out-of-scope role choice. Roles locked for the actor (`rolesLocked`: the staff is a
 * manager) are no problem of the choice: the action shows that reason instead.
 */
export function staffAccessFieldErrors(input: {
  mode: StaffAccessMode;
  selected: readonly string[];
  available: readonly string[];
  policy: { valid: boolean; rolesLocked: boolean };
}): FieldErrors<StaffAccessField> {
  const { mode, selected, available, policy } = input;
  if (policy.rolesLocked) return {};
  if ((mode === 'grant' || mode === 'revoke') && !selected.length)
    return {
      selection: mode === 'grant' ? { key: 'Chọn ít nhất một quyền để cấp.' } : { key: 'Chọn quyền cần gỡ.' },
    };
  if (selected.length > LIMIT)
    return {
      selection:
        mode === 'roles'
          ? { key: 'Chọn tối đa {0} vai trò.', values: [LIMIT] }
          : { key: 'Chọn tối đa {0} quyền mỗi lần. Gỡ bớt mục đã chọn.', values: [LIMIT] },
    };
  if (mode === 'grant' && selected.some((code) => !available.includes(code)))
    return { selection: { key: 'Gỡ các quyền không còn khả dụng khỏi danh sách.' } };
  if (!policy.valid)
    return {
      selection: { key: 'Vai trò đã chọn làm thay đổi quyền ngoài phạm vi bạn được cấp. Chọn vai trò khác.' },
    };
  return {};
}

/** Problems of adding the checked actions of one function to the grant list. */
export function grantPermissionPickFieldErrors(picked: number, selected: number): FieldErrors<'actions'> {
  if (!picked) return { actions: { key: 'Chọn ít nhất một thao tác để thêm.' } };
  if (selected + picked > LIMIT)
    return { actions: { key: 'Danh sách đã chọn tối đa {0} quyền. Gỡ bớt trước khi thêm.', values: [LIMIT] } };
  return {};
}
