export {
  createAdoptGuestSession,
  guestCredentialSchema,
  GuestAdoptionSupersededError,
  GuestStayEndedError,
} from './model/create-adopt-guest-session';
export type { AdoptGuestSession, GuestCredential } from './model/create-adopt-guest-session';

export { guestCredentialFromQr } from './model/guest-qr-credential';
