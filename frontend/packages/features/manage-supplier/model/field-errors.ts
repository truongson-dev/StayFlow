import { textFieldCopy, zodFieldErrors, type FieldErrors } from '@repo/shared/lib';
import { createSupplierInputSchema, type CreateSupplierInput } from './manage-supplier';

/** Supplier editor fields in visual order. */
export const supplierFieldOrder = ['name', 'phone', 'email', 'taxCode', 'address', 'note'] as const;
export type SupplierField = (typeof supplierFieldOrder)[number];

/** Contact text is only limited in length, so its one refusal is "too long", worded with the schema's limit. */
const contactCopy = textFieldCopy({ key: 'Tối đa {0} ký tự.' });

/**
 * Why `createSupplierInputSchema` (the rules an update shares) refuses the supplier the editor sends, by field: the name
 * is the only required value and every text has a length limit.
 */
export function supplierFieldErrors(input: CreateSupplierInput): FieldErrors<SupplierField> {
  return zodFieldErrors(createSupplierInputSchema.safeParse(input).error, supplierFieldOrder, {
    name: textFieldCopy({ key: 'Nhập tên nhà cung cấp.' }),
    phone: contactCopy,
    email: contactCopy,
    taxCode: contactCopy,
    address: contactCopy,
    note: contactCopy,
  });
}
