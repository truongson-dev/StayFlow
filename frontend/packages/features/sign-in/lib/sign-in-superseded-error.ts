/** A newer identity transition owns the session; the old response is discarded. */
export class SignInSupersededError extends Error {
  constructor() {
    super('Sign-in was superseded by a newer session transition');
    this.name = 'SignInSupersededError';
  }
}
