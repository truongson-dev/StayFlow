import { expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { groupPermissionsByResource, permissionLabel, permissionPresentation } from './permission-label';
import { isPermissionSummarized, permissionSummary } from './permission-summary';

const source = (label: string) => label;

it('uses readable resource and action labels without merging distinct grants', () => {
  expect(permissionLabel('staff.account.read', source)).toBe('Nhân viên: Xem');
  expect(permissionLabel('authorization.staff_access.read', source)).toBe('Quyền nhân viên: Xem');
  expect(permissionLabel('communication.message.edit', source)).toBe('Tin nhắn: Chỉnh sửa');
  expect(permissionLabel('task.task.claim', source)).toBe('Công việc: Nhận');
});

it('translates the resource and the action separately', () => {
  const english: Record<string, string> = { 'Nhân viên': 'Staff', Xem: 'View' };
  expect(permissionLabel('staff.account.read', (label) => english[label] ?? label)).toBe('Staff: View');
});

/**
 * The permission catalog as the migrations seed it: every code inserted into `authorization_permissions`, whatever
 * its context prefix, so a context added to the backend without display copy cannot slip past the checks below.
 */
function seededCatalog(): { codes: Set<string>; migrationSql: string } {
  const migrations = new URL('../../../../../backend/src/main/resources/db/migration/', import.meta.url);
  const migrationSql = readdirSync(migrations)
    .filter((name) => /^V\d+_\d+_\d+__.*\.sql$/.test(name))
    .sort()
    .map((name) => readFileSync(new URL(name, migrations), 'utf8'))
    .join('\n');
  const codes = new Set<string>();
  for (const [statement] of migrationSql.matchAll(/INSERT INTO authorization_permissions[^;]*;/g))
    for (const [, code] of statement.matchAll(/'([a-z_]+\.[a-z_]+\.[a-z_]+)'/g)) codes.add(code!);
  for (const [, code] of migrationSql.matchAll(/DELETE FROM authorization_permissions WHERE code = '([^']+)'/g))
    codes.delete(code!);
  // The configuration permissions are generated from a resource x action cross product, not spelled out.
  for (const resource of ['business_policy', 'system_flag'])
    for (const action of ['create', 'read', 'update', 'delete']) codes.add(`configuration.${resource}.${action}`);
  return { codes, migrationSql };
}

it('covers every seeded permission in the backend catalog and preserves unknown assigned permissions', () => {
  const { codes } = seededCatalog();
  // The released catalog plus controlled process replay, business-day read/close, audit history, the AI assistant and the analytics page.
  expect(codes.size).toBe(118);
  for (const code of codes) expect(permissionLabel(code, source), code).not.toBe(code);
});

it('names every context of the catalog, so no group title is a raw code', () => {
  const { codes } = seededCatalog();
  expect(new Set([...codes].map((code) => code.split('.')[0])).size).toBeGreaterThan(15);
  for (const code of codes) {
    const { resource, action } = permissionPresentation(code);
    expect(resource, code).not.toBe(code.slice(0, code.lastIndexOf('.')));
    expect(action, code).not.toBe(code.slice(code.lastIndexOf('.') + 1));
  }
  expect(permissionPresentation('audit.event.read')).toEqual({ resource: 'Nhật ký hoạt động', action: 'Xem' });
  expect(permissionPresentation('chatbot.chat.use')).toEqual({ resource: 'Trợ lý AI', action: 'Sử dụng' });
});

it('keeps an unknown code visible, under the backend name when the caller has one', () => {
  expect(permissionLabel('future.resource.action', source)).toBe('future.resource.action');
  expect(permissionLabel('custom.thing.do', source, 'Quyền riêng')).toBe('Quyền riêng');
  expect(permissionLabel('staff.account.read', source, 'Quyền riêng')).toBe('Nhân viên: Xem');
});

it('separates resource labels from distinct permission actions', () => {
  expect(permissionPresentation('staff.account.read')).toEqual({ resource: 'Nhân viên', action: 'Xem' });
  expect(permissionPresentation('staff.account.update')).toEqual({ resource: 'Nhân viên', action: 'Cập nhật' });
  expect(permissionPresentation('communication.message.edit')).toEqual({ resource: 'Tin nhắn', action: 'Chỉnh sửa' });
  expect(permissionPresentation('future.resource.action')).toEqual({ resource: 'future.resource', action: 'action' });
});

it('groups grants by resource in the order given and keeps an unknown resource visible under its code', () => {
  const groups = groupPermissionsByResource(
    ['booking.booking.read', 'staff.account.read', 'booking.booking.create', 'mystery.thing.read'].map((code) => ({
      code,
    })),
  );
  expect(groups.map((group) => [group.resource, group.members.map((item) => item.code)])).toEqual([
    ['Đặt phòng', ['booking.booking.read', 'booking.booking.create']],
    ['Nhân viên', ['staff.account.read']],
    ['mystery.thing', ['mystery.thing.read']],
  ]);
  expect(groupPermissionsByResource([])).toEqual([]);
});

it('never merges two catalog resources into one group, because every resource has its own display copy', () => {
  const resources = new Set([...seededCatalog().codes].map((code) => code.slice(0, code.lastIndexOf('.'))));
  const labels = [...resources].map((resource) => permissionPresentation(`${resource}.read`).resource);
  expect(resources.size).toBeGreaterThan(40);
  expect(new Set(labels).size).toBe(resources.size);
});

it('tells every seeded permission as a sentence of its own group, so a new code cannot vanish from "Bạn được phép"', () => {
  const { codes } = seededCatalog();
  const translate = (key: string, ...values: unknown[]) =>
    key.replace(/\{(\d+)\}/g, (_, i: string) => String(values[+i]));
  for (const code of codes) {
    expect(isPermissionSummarized(code), `${code} has no sentence or group in permission-summary.ts`).toBe(true);
    const groups = permissionSummary([code], { translate, locale: 'vi-VN' });
    expect(
      groups.map((group) => group.title),
      code,
    ).not.toContain('Quyền khác');
    expect(
      groups.flatMap((group) => group.sentences),
      code,
    ).toHaveLength(1);
  }
  // Told all at once, every code still lands in a named group and none is left over.
  const all = permissionSummary([...codes], { translate, locale: 'vi-VN' });
  expect(all.map((group) => group.title)).not.toContain('Quyền khác');
  expect(all.flatMap((group) => group.sentences).length).toBeGreaterThan(40);
});
