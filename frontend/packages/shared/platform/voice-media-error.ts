/**
 * Steps of bringing local voice media up that stopped a join; the backend records them as the reason it ended. A
 * platform adapter names the first six; `CONNECT_TIMEOUT` is the join's own deadline for the connect running out.
 */
export const VOICE_MEDIA_FAILURES = [
  'MICROPHONE_DENIED',
  'BACKGROUND_ACCESS_DENIED',
  'APP_INACTIVE',
  'SERVICE_UNAVAILABLE',
  'AUDIO_SESSION_FAILED',
  'CONNECT_FAILED',
  'CONNECT_TIMEOUT',
] as const;
export type VoiceMediaFailure = (typeof VOICE_MEDIA_FAILURES)[number];

/**
 * Rejection of a voice join that says which step failed: from `VoiceMediaPort.connect` when the adapter can name it,
 * or from the join itself when the connect outlived its budget. Any other rejection is an unclassified failure.
 */
export class VoiceMediaError extends Error {
  readonly failure: VoiceMediaFailure;
  constructor(failure: VoiceMediaFailure, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'VoiceMediaError';
    this.failure = failure;
  }
}

/** The steps that switch voice off on this phone when a session ends. */
export type VoiceTeardownStep = 'STOP_TRANSMITTING' | 'MEDIA_DISCONNECT' | 'BACKGROUND_LEAVE';

/**
 * Rejection of a leave whose local teardown did not complete: [steps] failed or outlived their budget, so voice may
 * still be on. Steps that only reach the server never raise it, because a lease the server was not told about expires
 * on its own. The causes of the individual steps are kept in `cause`.
 */
export class VoiceTeardownError extends Error {
  readonly steps: readonly VoiceTeardownStep[];
  constructor(steps: readonly VoiceTeardownStep[], message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'VoiceTeardownError';
    this.steps = steps;
  }
}
