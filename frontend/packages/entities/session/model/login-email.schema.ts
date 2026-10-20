import { z } from 'zod';

const LOCAL_ATOM = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+$/;
const LABEL = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
const TOP_LEVEL = /^(?:[a-z]{2,63}|xn--[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)$/;

/**
 * The backend's rule for the address of a sign-in account (Staff, Agency and Owner accounts, when created or edited):
 * syntax only, `local@domain`, at most 254 characters, dot-separated labels of letters, digits and hyphens that do not
 * start or end with one, and a top-level label of letters only (2 to 63) or an `xn--` punycode label. Judged after
 * trimming and lower-casing, as the backend normalizes first. `backend/src/test/resources/login-email-cases.txt` is
 * the table every copy of the rule (Staff, Agency, Authentication and this one) is tested against.
 */
export function isLoginEmail(value: string): boolean {
  const email = value.trim().toLowerCase();
  const parts = email.split('@');
  if (email.length > 254 || parts.length !== 2) return false;
  const [local, domain] = parts as [string, string];
  if (local.length > 64 || local.split('.').some((atom) => !LOCAL_ATOM.test(atom))) return false;
  const labels = domain.split('.');
  return (
    labels.length >= 2 &&
    labels.every((label) => label.length <= 63 && LABEL.test(label)) &&
    TOP_LEVEL.test(labels[labels.length - 1]!)
  );
}

/** A sign-in email typed into a form: required, at most 254 characters, and `isLoginEmail`. */
export const loginEmailSchema = z.string().trim().min(1).max(254).refine(isLoginEmail);

/** An edit preserves a stored legacy address; assigning a different normalized address uses the creation rule. */
export function loginEmailSchemaForEdit(originalEmail?: string) {
  if (originalEmail === undefined) return loginEmailSchema;
  return z
    .string()
    .trim()
    .min(1)
    .max(254)
    .refine((value) => value.toLowerCase() === originalEmail.trim().toLowerCase() || isLoginEmail(value));
}
