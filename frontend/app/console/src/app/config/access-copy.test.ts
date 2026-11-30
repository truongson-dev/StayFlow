import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { staffRoleLabel } from '@repo/entities/access';
import {
  adminPermissionLabel,
  adminPermissionGroupLabel,
  adminTemplateLabel,
  adminTemplateDescription,
} from '@repo/entities/admin-access';
import { translate, type Locale } from '@repo/shared/i18n';
import { consoleI18n, consoleNamespace } from '../../shared/i18n';

const t =
  (locale: Locale) =>
  (key: string, ...values: unknown[]) =>
    translate(consoleI18n, consoleNamespace, key, values, locale);

it('translates every seeded admin permission and its real backend group in all supported languages', () => {
  const sql = readFileSync(
    new URL(
      '../../../../../../backend/src/main/resources/db/migration/V0_0_0__create_schema_and_seed_reference_data.sql',
      import.meta.url,
    ),
    'utf8',
  );
  const section = sql.split('INSERT INTO admin_permissions(')[1]!.split('INSERT INTO admin_permission_templates')[0]!;
  const entries = [...section.matchAll(/\('([^']+)','([^']+)','([^']+)'/g)];
  expect(entries).toHaveLength(21);
  for (const [, code, domain, name] of entries) {
    for (const locale of ['en', 'ko'] as const) {
      expect(adminPermissionLabel(code!, t(locale), name!), code).not.toBe(name);
      expect(adminPermissionGroupLabel(domain!, t(locale)), domain).not.toBe(domain);
    }
    expect(adminPermissionLabel(code!, t('vi'), name!)).not.toMatch(/Agency|Admin|Owner/);
  }
  expect(adminPermissionLabel('future.custom.read', t('en'), 'Quyền tự đặt')).toBe('Quyền tự đặt');
  expect(adminPermissionGroupLabel('Nhóm tự đặt', t('en'))).toBe('Nhóm tự đặt');
});

it('translates all staff roles and preserves unknown roles', () => {
  for (const code of ['manager', 'receptionist', 'housekeeper', 'accountant', 'storekeeper']) {
    const label = staffRoleLabel(code)!;
    expect(label).toBeDefined();
    expect(t('en')(label.key)).not.toBe(label.key);
    expect(t('ko')(label.key)).not.toBe(label.key);
  }
  expect(t('vi')(staffRoleLabel('manager')!.key)).toBe('Quản lý');
  expect(staffRoleLabel('custom')).toBeUndefined();
});

it('translates reference templates but preserves independently edited names and descriptions', () => {
  const presets = [
    { code: 'AGENCY_STANDARD', name: 'Agency tiêu chuẩn', description: 'Quản lý khách hàng và hỗ trợ' },
    { code: 'AGENCY_SUPPORT', name: 'Chăm sóc khách hàng', description: 'Xem khách hàng và xử lý ticket' },
    { code: 'AGENCY_READ_ONLY', name: 'Chỉ xem', description: 'Xem khách hàng và ticket' },
  ];
  for (const preset of presets) {
    for (const locale of ['en', 'ko'] as const) {
      expect(adminTemplateLabel(preset, t(locale))).not.toBe(preset.name);
      expect(adminTemplateDescription(preset, t(locale))).not.toBe(preset.description);
      expect(adminTemplateLabel({ ...preset, name: 'Đối tác' }, t(locale))).toBe('Đối tác');
      expect(adminTemplateDescription({ ...preset, description: 'Hỗ trợ' }, t(locale))).toBe('Hỗ trợ');
    }
  }
  expect(adminTemplateLabel(presets[0]!, t('vi'))).toBe('Đối tác tiêu chuẩn');
  expect(adminTemplateLabel({ code: 'CUSTOM', name: 'Chỉ xem' }, t('en'))).toBe('Chỉ xem');
});
