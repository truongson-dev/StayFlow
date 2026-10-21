import { GUEST_REQUEST_ELEMENTS as E, GUEST_REQUEST_PROCESS_ID } from './elements';

/** One moment of the case, as the step client takes it. */
export interface GuestRequestStepEvent {
  processId: string;
  elementId: string;
  lifecycle: 'START' | 'COMPLETE' | 'ATE_ABORT';
  next?: string;
}

/**
 * What the guest's request process needs from the shared step client; the app wires `@repo/features/record-process-step`
 * in. `step` never rejects. The case itself is opened by the screen's own call, so the client only adopts it.
 */
export interface GuestRequestProcessPort {
  adoptCase(input: { accommodationId: string; caseId: string }): Promise<void>;
  step(caseId: string, event: GuestRequestStepEvent): Promise<void>;
}

/**
 * Where the token of the case stands. `begun` is the entry task started (the server recorded that when it opened the
 * case) and `typing` the typing task started; `away` is a typing task the guest went back from, whose entry task is
 * due again but not started until the screen is shown again.
 */
type Place = 'idle' | 'begun' | 'typing' | 'away';

export interface GuestRequestProcess {
  /** The request form (or the minimart) is shown: opens the case, or starts the entry task again after a back. */
  shown(): void;
  /** The guest began: the first category pick or keystroke of the form, the first item put in the cart. */
  begun(): void;
  /** The guest went back ("Quay lại dịch vụ") from the form or the minimart. */
  back(): void;
  /** The task or order the case was for was created: the next screen shown opens a new case. */
  submitted(): void;
}

/**
 * Reports the guest's moments of a service request (the form, or a minimart order) to Process_GuestServiceRequest
 * without ever holding up a screen. A screen tells what it shows or what the guest did; this module alone knows the
 * element ids and the back path. The server records the rest: the case opening, the task created, everything staff do.
 *
 * ```text
 * shown ─► Begin ─ pick / keystroke / item ─► TypeText ─ Gửi (the server) ─► ...
 *            ▲                                   │
 *            └─────────── back (ATE_ABORT) ──────┘   Begin starts again when the screen is shown again
 * ```
 *
 * A moment the model has no path for (a back before anything was typed, a keystroke after the task exists) reports
 * nothing. Every moment waits for the case on one chain, so they leave in the order they happened.
 */
export function createGuestRequestProcess({
  accommodationId,
  port,
  openCase,
  onError = () => undefined,
}: {
  accommodationId: string;
  port: GuestRequestProcessPort;
  /**
   * Opens the case this screen works in, or returns the one that is still open; null when no case is wanted (the task
   * already exists). A rejection means the case could not be opened; the screen's submission reports that itself.
   */
  openCase: () => Promise<{ caseId: string } | null>;
  /** Every case that could not be opened. Must not throw. */
  onError?: (cause: unknown) => void;
}): GuestRequestProcess {
  let place: Place = 'idle';
  let caseId: string | undefined;
  let chain: Promise<void> = Promise.resolve();
  const later = (work: () => Promise<void>) => {
    chain = chain.then(work).catch(onError);
  };
  /** Gets the case in hand: a new one is adopted, and an entry task the guest went back to is started again. */
  const enter = async () => {
    let opened: { caseId: string } | null;
    try {
      opened = await openCase();
    } catch (cause) {
      onError(cause);
      return false;
    }
    if (!opened) return false;
    if (opened.caseId !== caseId) {
      await port.adoptCase({ accommodationId, caseId: opened.caseId });
      caseId = opened.caseId;
      place = 'begun';
    } else if (place === 'away') {
      void port.step(opened.caseId, { processId: GUEST_REQUEST_PROCESS_ID, elementId: E.begin, lifecycle: 'START' });
      place = 'begun';
    }
    return true;
  };
  return {
    shown() {
      later(async () => void (await enter()));
    },
    begun() {
      later(async () => {
        if (!(await enter()) || place !== 'begun' || !caseId) return;
        const process = { processId: GUEST_REQUEST_PROCESS_ID };
        void port.step(caseId, { ...process, elementId: E.begin, lifecycle: 'COMPLETE', next: E.typeText });
        void port.step(caseId, { ...process, elementId: E.typeText, lifecycle: 'START' });
        place = 'typing';
      });
    },
    back() {
      later(async () => {
        if (place !== 'typing' || !caseId) return;
        void port.step(caseId, {
          processId: GUEST_REQUEST_PROCESS_ID,
          elementId: E.typeText,
          lifecycle: 'ATE_ABORT',
          next: E.begin,
        });
        place = 'away';
      });
    },
    submitted() {
      later(async () => {
        place = 'idle';
        caseId = undefined;
      });
    },
  };
}
