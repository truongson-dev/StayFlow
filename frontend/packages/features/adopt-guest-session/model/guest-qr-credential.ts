import { z } from 'zod';
import { guestCredentialSchema, type GuestCredential } from './guest-credential';

const claimsSchema = z.object({
  sub: z.string().min(1),
  subject_type: z.literal('GUEST'),
  exp: z.number().int().positive().max(8640000000000),
});
/** Claims are an untrusted candidate only. createAdoptGuestSession MUST verify /me. */
export function guestCredentialFromQr(input: string): GuestCredential {
  try {
    const value = input.trim();
    const fragment = value.includes('#')
      ? value.slice(value.indexOf('#') + 1)
      : value.startsWith('access_token=')
        ? value
        : null;
    const params = fragment === null ? null : new URLSearchParams(fragment);
    if (params && (params.getAll('access_token').length !== 1 || params.has('q'))) throw new Error();
    const accessToken = params === null ? value : params.get('access_token');
    if (!accessToken || accessToken.length > 16384) throw new Error();
    const parts = accessToken.split('.');
    if (parts.length !== 3 || parts.some((part) => !/^[A-Za-z0-9_-]+$/.test(part))) throw new Error();
    const payload = parts[1]!;
    const bytes = Uint8Array.from(
      atob(
        payload
          .replace(/-/g, '+')
          .replace(/_/g, '/')
          .padEnd(Math.ceil(payload.length / 4) * 4, '='),
      ),
      (character) => character.charCodeAt(0),
    );
    const claims = claimsSchema.parse(JSON.parse(new TextDecoder().decode(bytes)));
    return guestCredentialSchema.parse({
      accessToken,
      expiresAt: new Date(claims.exp * 1000).toISOString(),
      reservationId: claims.sub,
    });
  } catch {
    throw new Error('Invalid guest QR credential');
  }
}
