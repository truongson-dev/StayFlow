import { describe, expect, it } from 'vitest';
import { grantPermissionPickFieldErrors, staffAccessFieldErrors } from './field-errors';

const many = Array.from({ length: 101 }, (_, index) => `p.${index}`);
const errors = (input: Partial<Parameters<typeof staffAccessFieldErrors>[0]>) =>
  staffAccessFieldErrors({
    mode: 'grant',
    selected: ['task.read'],
    available: ['task.read'],
    policy: { valid: true, rolesLocked: false },
    ...input,
  });

describe('staff access field errors', () => {
  it('accepts a change the policy allows', () => {
    expect(errors({})).toEqual({});
    expect(errors({ mode: 'delegations', selected: [] })).toEqual({});
    expect(errors({ mode: 'roles', selected: [] })).toEqual({});
  });

  it('asks for a permission to grant or revoke', () => {
    expect(errors({ selected: [] }).selection).toEqual({ key: 'Chọn ít nhất một quyền để cấp.' });
    expect(errors({ mode: 'revoke', selected: [] }).selection).toEqual({ key: 'Chọn quyền cần gỡ.' });
  });

  it('keeps a change within 100 items', () => {
    expect(errors({ mode: 'roles', selected: many, policy: { valid: false, rolesLocked: false } }).selection).toEqual({
      key: 'Chọn tối đa {0} vai trò.',
      values: [100],
    });
    expect(
      errors({ mode: 'delegations', selected: many, available: many, policy: { valid: false, rolesLocked: false } })
        .selection,
    ).toBeDefined();
  });

  it('asks to drop a permission that is no longer grantable', () => {
    expect(errors({ selected: ['task.delete'] }).selection).toEqual({
      key: 'Gỡ các quyền không còn khả dụng khỏi danh sách.',
    });
  });

  it('reports a role change outside the actor scope', () => {
    expect(
      errors({ mode: 'roles', selected: ['manager'], policy: { valid: false, rolesLocked: false } }).selection,
    ).toBeDefined();
  });

  it('leaves roles the actor may not change to the action, not to the choice', () => {
    expect(errors({ mode: 'roles', selected: ['editor'], policy: { valid: false, rolesLocked: true } })).toEqual({});
  });

  it('adds checked actions only while the list stays within 100', () => {
    expect(grantPermissionPickFieldErrors(0, 0).actions).toBeDefined();
    expect(grantPermissionPickFieldErrors(2, 99).actions).toBeDefined();
    expect(grantPermissionPickFieldErrors(1, 99)).toEqual({});
  });
});
