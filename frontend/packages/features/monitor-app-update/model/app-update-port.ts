import type { AppUpdateNotice, InstalledApp } from '@repo/entities/app-update';

export type UpdateActionResult = 'started' | 'cancelled' | 'busy';
export interface AppUpdatePort {
  check(signal: AbortSignal): Promise<AppUpdateNotice | null>;
  /** Revalidate platform availability and activity before any reload/restart. */
  apply(notice: AppUpdateNotice): Promise<UpdateActionResult>;
  active(): boolean;
  subscribe(listener: (force?: boolean) => void): () => void;
  /** Desktop can stay open all day; native uses foreground events only. */
  poll: boolean;
  /** Time between polls while visible; 15 minutes when omitted. */
  pollInterval?: number;
  /** The running build; null when the platform cannot tell. */
  installed?(): Promise<InstalledApp | null>;
  /** Download progress 0..1 while the platform downloads the update (Google Play), null otherwise. */
  progress?(listener: (fraction: number | null) => void): () => void;
  /** Remembers the notice id whose banner the user closed, so only a newer release shows it again. */
  dismissal?: { read(): Promise<string | null>; write(id: string): Promise<void> };
}
export interface AppUpdateState {
  notice: AppUpdateNotice | null;
  applying: boolean;
  error: 'busy' | 'failed' | null;
  /**
   * Outcome of the latest check, shown to the user rather than swallowed: `idle` before the first one, `done` after a
   * successful read (with or without a notice), `failed` when the latest read failed.
   */
  check: 'idle' | 'checking' | 'done' | 'failed';
  installed: InstalledApp | null;
  progress: number | null;
  /** Notice id whose banner was closed; the Settings card still offers it. */
  dismissed: string | null;
}
export interface AppUpdateController {
  getSnapshot(): AppUpdateState;
  subscribe(listener: () => void): () => void;
  connect(): () => void;
  /** `manual` is the user's "Kiểm tra cập nhật": it skips the automatic throttle. */
  check(options?: { manual?: boolean }): Promise<void>;
  apply(): Promise<void>;
  /** Close the banner for the current notice only. */
  dismiss(): void;
  clearError(): void;
}
