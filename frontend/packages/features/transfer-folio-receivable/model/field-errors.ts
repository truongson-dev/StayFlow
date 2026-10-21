import { debtContactFieldCopy } from '@repo/entities/debt';
import { apiErrorField } from '@repo/shared/api';
import { textFieldCopy, zodFieldErrors, type FieldErrors } from '@repo/shared/lib';
import { transferFolioReceivableBodySchema } from './input';
import { receivablePartyInput, type ReceivablePartyDraft } from './party';

/** Receivable transfer fields in visual order. */
export const receivableFieldOrder = [
  'amount',
  'partyName',
  'contactName',
  'contactPhone',
  'contactEmail',
  'note',
] as const;
export type ReceivableField = (typeof receivableFieldOrder)[number];

const contactFields: readonly ReceivableField[] = ['contactName', 'contactPhone', 'contactEmail'];

/** The desk types a contact only for a new party; a picked party's stored contact has no field to show a problem on. */
const typedFields = (party: ReceivablePartyDraft) =>
  party.mode === 'create'
    ? receivableFieldOrder
    : receivableFieldOrder.filter((field) => !contactFields.includes(field));

/**
 * Why `transferFolioReceivableBodySchema` refuses a receivable transfer, by field: an amount above 0 (null when the
 * text does not parse), the party that owes it, a new party's optional contact, and the optional note as typed (blank
 * is left out).
 */
export function receivableFieldErrors(input: {
  amount: number | null;
  party: ReceivablePartyDraft;
  note?: string;
}): FieldErrors<ReceivableField> {
  const note = input.note?.trim();
  const shown = typedFields(input.party);
  return zodFieldErrors(
    transferFolioReceivableBodySchema
      .omit({ idempotencyKey: true })
      .safeParse({ amount: input.amount, ...receivablePartyInput(input.party), ...(note ? { note } : {}) }).error,
    shown,
    {
      amount: { key: 'Nhập số tiền nguyên lớn hơn 0 (VND).' },
      partyName:
        input.party.mode === 'search'
          ? { key: 'Chọn bên trả hoặc tạo bên mới.' }
          : textFieldCopy({ key: 'Nhập tên bên trả.' }),
      ...debtContactFieldCopy,
      note: textFieldCopy({ key: 'Tối đa {0} ký tự.' }),
    },
  );
}

/** The field a refused transfer names, when the popup shows that field for this party. */
export function receivableServerField(error: unknown, party: ReceivablePartyDraft): ReceivableField | undefined {
  const field = apiErrorField(error);
  return typedFields(party).find((name) => name === field);
}
