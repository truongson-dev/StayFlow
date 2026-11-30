import { createSecureStorage } from '../storage';

const storage = createSecureStorage();
export const rememberedEmailStorageKey = 'stayflow.preferences.login-email.v1';

export interface RememberedEmailPort {
  /** The email kept by the remember-email choice, or an empty string when none is kept. */
  get(): Promise<string>;
  /** Keeps the email; an empty string forgets it. */
  set(email: string): Promise<void>;
}

/** Only the sign-in email is kept, never the password. */
export const rememberedEmail: RememberedEmailPort = {
  async get() {
    return ((await storage.get(rememberedEmailStorageKey)) ?? '').slice(0, 254);
  },
  set(email) {
    return email ? storage.set(rememberedEmailStorageKey, email) : storage.remove(rememberedEmailStorageKey);
  },
};
