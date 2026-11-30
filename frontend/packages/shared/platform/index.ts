/** Persist only data explicitly owned by the consumer, e.g. stable device IDs. */
export interface StoragePort {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

/** Cross-context exclusion serializes read/rotate/write for single-use credentials. */
export interface CoordinatedStoragePort extends StoragePort {
  exclusive<T>(key: string, operation: () => Promise<T>): Promise<T>;
  subscribe?(key: string, listener: () => void): () => void;
}

/** Metadata stays accessible before platform-specific multipart conversion. */
export type FileInput = {
  name: string;
  mediaType: string;
  size: number;
} & ({ kind: 'blob'; blob: Blob } | { kind: 'uri'; uri: string });

export type MultipartPart =
  | { kind: 'text'; name: string; value: string }
  | { kind: 'json'; name: string; value: unknown }
  | { kind: 'file'; name: string; file: FileInput };

/** App adapters provide JSON parts as application/json and preserve repeated file parts. */
export interface MultipartPort {
  build(parts: readonly MultipartPart[], signal?: AbortSignal): Promise<FormData>;
}

export interface VoiceBackgroundAccessPort {
  getState(): 'checking' | 'required' | 'allowed' | 'unavailable';
  subscribe(listener: () => void): () => void;
  check(): Promise<boolean>;
  request(): Promise<void>;
  dispose(): void;
}

/** What the platform must grant before a voice channel can be joined. */
export type VoicePermission = 'microphone' | 'notifications' | 'background';
/** `blocked`: the system will not ask again, so only the app settings can grant it. */
export type VoicePermissionStatus = 'granted' | 'denied' | 'blocked';
export interface VoicePermissionState {
  permission: VoicePermission;
  status: VoicePermissionStatus;
  /** The join cannot go on without it. An optional one is asked once; declining, skipping or a block never stops it. */
  required: boolean;
  /** The user already answered the question for this permission or chose to go on without it. */
  asked: boolean;
}
/**
 * Platform permissions are resolved before the join starts, so no prompt can outlive a join budget or a foreground
 * service start. A platform that needs none leaves `VoiceMediaPort.permissions` unset.
 */
export interface VoicePermissionsPort {
  /** Current status of every permission this platform needs, in display order. */
  check(): Promise<readonly VoicePermissionState[]>;
  /** Asks for one permission and returns its status afterwards. */
  request(permission: VoicePermission): Promise<VoicePermissionStatus>;
  /** The user chose to go on without an optional permission: it is not asked about again. */
  skip(permission: VoicePermission): Promise<void>;
  /** Opens the app's system settings, the only way to grant a `blocked` permission. */
  openSettings(): Promise<void>;
  /** The user came back to the app, possibly after changing a permission in the settings. */
  subscribe(listener: () => void): () => void;
}

export type VoiceBackgroundEvent =
  | { type: 'wake'; wakeId?: string }
  | { type: 'foreground' | 'standby' | 'left' | 'transmit-end' }
  | { type: 'token'; token: string };
export interface VoiceBackgroundRegistration {
  deviceId: string;
  channelUuid: string;
  token: string;
}
/** Platform supplies wake/lifetime signals; shared workflow owns API credentials and leases. */
export interface VoiceBackgroundPort {
  prepare(expiresAt: string): Promise<VoiceBackgroundRegistration>;
  setExpiry(expiresAt: string): Promise<void>;
  subscribe(listener: (event: VoiceBackgroundEvent) => void): () => void;
  parkMedia(): Promise<void>;
  leave(): Promise<void>;
}

/** Media SDK lifecycle belongs to the platform; credentials come from an owning feature. */
export interface VoiceMediaPort {
  background?: VoiceBackgroundPort;
  backgroundAccess?: VoiceBackgroundAccessPort;
  permissions?: VoicePermissionsPort;
  /** Current local microphone level, normalized to 0..1; zero when muted. */
  getAudioLevel?(): Promise<number>;
  /** Rejects with `VoiceMediaError` when the platform can say which step failed. */
  connect(input: { url: string; token: string }): Promise<void>;
  setTransmitting(enabled: boolean): Promise<void>;
  disconnect(): Promise<void>;
  /** Android owns the sole heartbeat scheduler while native media is connected. */
  startHeartbeat?(input: {
    sessionId: string;
    intervalMs: number;
    leaseMs: number;
    leaseDeadlineMs: number;
    onFailure(error: unknown): void;
  }): Promise<void>;
  pauseHeartbeat?(): Promise<void>;
  resumeHeartbeat?(): Promise<void>;
}

/** Native device push token, not an Expo relay token. Subscription returns cleanup. */
export interface PushTokenPort {
  getToken(): Promise<string>;
  subscribe(listener: (token: string) => void): () => void;
}

export {
  VOICE_MEDIA_FAILURES,
  VoiceMediaError,
  VoiceTeardownError,
  type VoiceMediaFailure,
  type VoiceTeardownStep,
} from './voice-media-error';

/** User-selected source for a single image/video attachment. */
export type MediaPickerSource = 'camera-photo' | 'camera-video' | 'library';

export { BROWSER_EXECUTION_CODES, isBrowserExecutionCode } from './browser-navigation';
export type {
  AriaNode,
  BrowserCandidate,
  BrowserExecutionCode,
  BrowserFrameObservation,
  BrowserLanding,
  BrowserObservation,
  BrowserRefAction,
  BrowserNavigationPort,
} from './browser-navigation';
