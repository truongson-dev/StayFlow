import { formatPhone, textFieldCopy } from '@repo/shared/lib';
import type { Debt } from './debt.schema';

type StoredContact = Pick<Debt, 'contactName' | 'contactPhone' | 'contactEmail'>;

/** What a form holds of a debt's contact; every part is optional and a blank part means none. */
export interface DebtContactDraft {
  contactName: string;
  contactPhone: string;
  contactEmail: string;
}
export const noDebtContact: DebtContactDraft = { contactName: '', contactPhone: '', contactEmail: '' };
/** A stored contact as a form's draft. */
export const debtContactDraft = (contact: StoredContact): DebtContactDraft => ({
  contactName: contact.contactName ?? '',
  contactPhone: contact.contactPhone ?? '',
  contactEmail: contact.contactEmail ?? '',
});
/** A new debt sends only the parts that were typed. */
export const createContactInput = (draft: DebtContactDraft) => ({
  ...(draft.contactName.trim() ? { contactName: draft.contactName } : {}),
  ...(draft.contactPhone.trim() ? { contactPhone: draft.contactPhone } : {}),
  ...(draft.contactEmail.trim() ? { contactEmail: draft.contactEmail } : {}),
});
/** What each contact field says when `debtContactInput` refuses it. */
export const debtContactFieldCopy = {
  contactName: textFieldCopy({ key: 'Nhập tên người liên hệ.' }),
  contactPhone: textFieldCopy({ key: 'Nhập số điện thoại.' }),
  contactEmail: textFieldCopy({ key: 'Nhập email hợp lệ, ví dụ ten@congty.vn.' }),
};
/**
 * Whom to call, for a list of debts or debtors: the person and their phone, or the email when neither is recorded;
 * null without a contact.
 */
export function debtContactLine(contact: StoredContact) {
  const reach = [contact.contactName, contact.contactPhone ? formatPhone(contact.contactPhone) : null].filter(Boolean);
  const line = (reach.length ? reach : [contact.contactEmail]).filter(Boolean).join(' · ');
  return line || null;
}
