/** Browser-only vocabulary. No PMS goals, graph or AI policy belongs in this port. */
export type AriaNode =
  | string
  | {
      role: string;
      name?: string;
      text?: string;
      ref?: string;
      children?: AriaNode[];
      [key: string]: unknown;
    };
export type BrowserCandidate = {
  frameId: number;
  ref: string;
  role: string;
  name: string;
  text?: string;
  url?: string;
  /** CSS path: document selector followed by selectors inside open shadow roots. */
  selector?: string[] | null;
  /** Allowlisted identity attributes whose values are not generated per render (id, test ids, labels). */
  attributes?: Record<string, string>;
  ancestors: Array<{ role: string; name: string }>;
};
export type BrowserFrameObservation = {
  frameId: number;
  /** Document URL without its query string (also none in the hash route); the origin alone for opaque frames. */
  url: string;
  documentId: string;
  revision: number;
  tree: AriaNode[];
  candidates: BrowserCandidate[];
};
export type BrowserObservation = { frames: BrowserFrameObservation[] };
/**
 * The only reasons `BrowserNavigationPort.execute` may give for an action it could not run: the page runtime's
 * checks of the approved control, then the port's own. An error's text is never one of them.
 */
export const BROWSER_EXECUTION_CODES = [
  'NAVIGATION_UNAPPROVED_ACTION',
  'NAVIGATION_FRAME_OUT_OF_SCOPE',
  'NAVIGATION_UNKNOWN_REF',
  'NAVIGATION_STALE_OBSERVATION',
  'NAVIGATION_STALE_REF',
  'NAVIGATION_TARGET_CHANGED',
  'NAVIGATION_NOT_ACTIONABLE',
  'NAVIGATION_TARGET_COVERED',
  'NAVIGATION_FRAME_GEOMETRY',
  'NAVIGATION_ORIGIN_CHANGED',
  'NAVIGATION_TAB_UNAVAILABLE',
  'NAVIGATION_DEBUGGER_DETACHED',
  'NAVIGATION_EXECUTION_FAILED',
] as const;
export type BrowserExecutionCode = (typeof BROWSER_EXECUTION_CODES)[number];
export const isBrowserExecutionCode = (value: unknown): value is BrowserExecutionCode =>
  BROWSER_EXECUTION_CODES.some((code) => code === value);
export type BrowserRefAction = { kind: 'CLICK' | 'HOVER'; frameId: number; ref: string; locator?: string | null };
/**
 * Where an opened address landed, once the tab had loaded and settled: on the address itself (`SHOWN`), on the PMS's
 * sign-in page (`SIGN_IN`), or on another page of the PMS (`MOVED`, with the settled address it moved to, such as a
 * start page the PMS now redirects elsewhere).
 */
export type BrowserLanding = { kind: 'SHOWN' } | { kind: 'SIGN_IN' } | { kind: 'MOVED'; url: string };
export interface BrowserNavigationPort {
  observe(signal: AbortSignal): Promise<BrowserObservation>;
  /**
   * Opens `url`, an address of the run's own origin, in the run's tab and waits until it has loaded and settled; any
   * other origin is refused. It never signs in: a PMS that shows its login page instead is left there. Says where the
   * tab landed (`BrowserLanding`), also when a single-page PMS sends it elsewhere from its own script after the load.
   * A port that does not know the PMS's sign-in page reports every other landing as `SIGN_IN`.
   */
  open(url: string, signal: AbortSignal): Promise<BrowserLanding>;
  /**
   * `ticket` is the server's approval of this one action; executors refuse to act without it. It throws an `Error` whose
   * message is a `BrowserExecutionCode` when it could not run the action.
   */
  execute(
    action: BrowserRefAction,
    observation: BrowserObservation,
    ticket: string,
    signal: AbortSignal,
  ): Promise<void>;
  settle(signal: AbortSignal): Promise<void>;
  /**
   * Scrolls the run's tab to the end of what it shows, as a person scrolls a list to load more: each scrollable area
   * of its frames, and the page itself, to its bottom. It presses and types nothing. A tab that is not shown does not
   * load more as it scrolls, so it throws `NAVIGATION_TAB_HIDDEN` rather than let an unloaded list look ended.
   */
  scroll(signal: AbortSignal): Promise<void>;
}
