import { createContactInput, debtContactFieldCopy, type DebtContactDraft } from '@repo/entities/debt';
import { textFieldCopy, zodFieldErrors, type FieldErrors } from '@repo/shared/lib';
import { createDebtInputSchema, updateContactInput, updateDebtInputSchema } from './manage-debt';

/** Debt editor fields in visual order (the supplier link and the due date are chosen, never typed). */
export const debtFieldOrder = ['partyName', 'contactName', 'contactPhone', 'contactEmail', 'total', 'note'] as const;
export type DebtField = (typeof debtFieldOrder)[number];

/**
 * Why the debt schema refuses the editor's debt, by field: `updateDebtInputSchema` when it edits a stored debt
 * (`version`), else `createDebtInputSchema`. `total` is the parsed total text (null when unreadable); a receivable
 * names its customer, a payable its partner. The contact is optional: only too long text or an email that is not an
 * address is refused.
 */
export function debtFieldErrors(
  input: DebtContactDraft & {
    kind: 'AR' | 'AP';
    version?: number;
    partyName: string;
    totalText: string;
    total: number | null;
    note: string;
  },
): FieldErrors<DebtField> {
  const { kind, version, partyName, total, note } = input;
  const parsed =
    version === undefined
      ? createDebtInputSchema.safeParse({
          kind,
          partyName,
          total,
          ...(note.trim() ? { note } : {}),
          ...createContactInput(input),
        })
      : updateDebtInputSchema.safeParse({
          version,
          partyName,
          total,
          note: note.trim() || null,
          ...updateContactInput(input),
        });
  return zodFieldErrors(parsed.error, debtFieldOrder, {
    partyName: textFieldCopy(kind === 'AR' ? { key: 'Nhập tên khách hàng.' } : { key: 'Nhập tên đối tác.' }),
    total: input.totalText.trim()
      ? { key: 'Số tiền không hợp lệ. Nhập số nguyên lớn hơn 0 (VND).' }
      : { key: 'Nhập tổng tiền của khoản nợ.' },
    ...debtContactFieldCopy,
    note: textFieldCopy({ key: 'Nhập ghi chú.' }),
  });
}
