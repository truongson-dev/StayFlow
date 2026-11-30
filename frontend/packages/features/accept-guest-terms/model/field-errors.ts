import type { FieldErrors } from '@repo/shared/lib';

/** A guest accepts the terms of use before using the service or declaring a stay. */
export const guestTermsFieldOrder = ['terms'] as const;
export type GuestTermsField = (typeof guestTermsFieldOrder)[number];

/** Why the guest cannot continue: the terms of use are not accepted. */
export function guestTermsFieldErrors(accepted: boolean): FieldErrors<GuestTermsField> {
  return accepted ? {} : { terms: { key: 'Hãy đồng ý với Điều khoản sử dụng để tiếp tục.' } };
}
