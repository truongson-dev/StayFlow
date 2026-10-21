import type { Message } from '@repo/shared/i18n';

// The authorization role templates (`authorization_role_templates.code`). The catalog keeps English template
// names, so people see these Vietnamese source messages, translated by each app's catalog.
const labels: ReadonlyMap<string, Message> = new Map(
  Object.entries({
    manager: { key: 'Quản lý' },
    receptionist: { key: 'Lễ tân' },
    housekeeper: { key: 'Buồng phòng' },
    accountant: { key: 'Kế toán' },
    storekeeper: { key: 'Thủ kho' },
  }),
);

/** The name of a staff role code; undefined for a code outside the catalog, which the caller shows as it has it. */
export const staffRoleLabel = (code: string): Message | undefined => labels.get(code);
