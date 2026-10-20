import { z } from 'zod';

/** Backend `SubmitTrialRequestRequest` / `TrialRequest` invariants, checked before the form leaves the browser. */
export const TRIAL_REQUEST_LIMITS = { fullName: 120, phone: 32, email: 254, need: 500, note: 2000 } as const;
/** Same pattern as the backend `TrialRequest` email invariant, deliberately looser than `z.email()`. */
const EMAIL = /^[^\s@]+@[^\s@]+$/;
const required = (max: number) => z.string().trim().min(1).max(max);

/** Contact fields as typed by the visitor; parsing trims every value. */
export const trialRequestFieldsSchema = z.object({
  fullName: required(TRIAL_REQUEST_LIMITS.fullName),
  phone: required(TRIAL_REQUEST_LIMITS.phone),
  email: required(TRIAL_REQUEST_LIMITS.email).regex(EMAIL),
  need: required(TRIAL_REQUEST_LIMITS.need),
  note: z.string().trim().max(TRIAL_REQUEST_LIMITS.note).optional(),
});

export type TrialRequestDraft = z.input<typeof trialRequestFieldsSchema>;
export type TrialRequestDraftField = keyof TrialRequestDraft;

/** Public POST body; `captchaToken` is the single-use reCAPTCHA response. */
export interface SubmitTrialRequestInput {
  fullName: string;
  phone: string;
  email: string;
  need: string;
  note?: string;
  captchaToken: string;
}

/** Backend `TrialRequestSubmittedResponse`; personal data is never echoed back. */
export const trialRequestReceiptSchema = z.object({
  id: z.string(),
  code: z.string(),
  status: z.string(),
  createdAt: z.string(),
});
export type TrialRequestReceipt = z.infer<typeof trialRequestReceiptSchema>;

const FIELD_ORDER: readonly TrialRequestDraftField[] = ['fullName', 'phone', 'email', 'need', 'note'];

/** Fields that are blank, too long or (for email) malformed, in form order; empty when the draft can be sent. */
export function invalidTrialRequestFields(draft: TrialRequestDraft): TrialRequestDraftField[] {
  const parsed = trialRequestFieldsSchema.safeParse(draft);
  if (parsed.success) return [];
  const invalid = new Set(parsed.error.issues.map((issue) => issue.path[0]));
  return FIELD_ORDER.filter((field) => invalid.has(field));
}

/** Trimmed request body for a valid draft, without an empty note; `null` when any field is invalid. */
export function trialRequestInput(draft: TrialRequestDraft, captchaToken: string): SubmitTrialRequestInput | null {
  const parsed = trialRequestFieldsSchema.safeParse(draft);
  if (!parsed.success) return null;
  const { note, ...fields } = parsed.data;
  return note ? { ...fields, captchaToken, note } : { ...fields, captchaToken };
}
