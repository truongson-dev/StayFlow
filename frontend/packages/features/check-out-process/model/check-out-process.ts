import { CHECK_OUT_ELEMENTS as E, CHECK_OUT_PROCESS_ID, type CheckOutElement } from './elements';

/** One moment of the case, as the step client takes it. */
export interface CheckOutStepEvent {
  processId: string;
  elementId: string;
  lifecycle: 'START' | 'COMPLETE' | 'ATE_ABORT';
  next?: string;
}

/**
 * What the checkout process needs from the shared step client; the app wires `@repo/features/record-process-step`
 * in. `step` never rejects and `openCase` rejects when no case can be opened.
 */
export interface CheckOutProcessPort {
  openCase(input: {
    accommodationId: string;
    processId: string;
    subject: { type: 'BOOKING_ROOM'; id: string };
  }): Promise<{ caseId: string; created: boolean }>;
  step(caseId: string, event: CheckOutStepEvent): Promise<void>;
  /** The guest dropped the attempt the case holds; never rejects. */
  abandon(caseId: string, event: { processId: string; reason: 'guest_cancelled' }): Promise<void>;
}

/** Who began the checkout: the guest's confirm dialog, the desk for a booking (or its last room), or the desk for one room. */
export type CheckOutOpener = 'guest' | 'reception' | 'room';
/** The three steps of the desk's checkout dialog, in order: inspection, extra charges, payment. */
export type CheckOutDeskStep = 'inspection' | 'charges' | 'payment';

export interface CheckOutProcess {
  /**
   * The checkout screen is shown for these stays (booking-room ids): opens each stay's case, or takes the one the stay
   * already has (the guest's request, an earlier visit), and begins the opener when this call opened it.
   */
  opened(stayIds: readonly string[], opener: CheckOutOpener): void;
  /**
   * The guest left the confirm dialog without confirming (Hủy, close, back, or the screen went away): the case the dialog
   * opened ends there. Nothing for a dialog the desk opened, or one already dropped.
   */
  dismissed(): void;
  /** A desk step is shown, also the one a reopened dialog lands on. Going back from payment to the charges aborts the invoice step. */
  stepShown(step: CheckOutDeskStep): void;
  /** The key is ticked as returned. Only the first tick counts: unticking, or ticking again, reports nothing. */
  keyReturned(): void;
}

type Place = 'none' | 'opener' | 'summarize' | 'print' | 'key';

/**
 * Reports a checkout's moments to Process_Checkout without ever holding up a screen. A screen tells what it shows or
 * what the desk did; this module alone knows the element ids and the back path. What the business itself records
 * (the choice of inspection, the charges sent, the print, the payments, the finalize) is not reported here.
 *
 * ```text
 * opener ─► (inspection) ─► SummarizeCharges ─► PrintInvoiceConfirm ─► … ─► ReturnKey ─► FinalizeCheckout
 *                                  ▲                   │ Quay lại
 *                                  └───────────────────┘ (ATE_ABORT)
 * ```
 *
 * One screen may be about several stays (a booking's rooms): every moment goes to each of their cases.
 */
export function createCheckOutProcess({
  accommodationId,
  port,
  onError = () => undefined,
}: {
  accommodationId: string;
  port: CheckOutProcessPort;
  /** Every case that could not be opened. Must not throw. */
  onError?: (cause: unknown) => void;
}): CheckOutProcess {
  let place: Place = 'none';
  let askedByGuest = false;
  let keyed = false;
  let openings: Promise<string | undefined>[] = [];
  let generation = 0;

  const emit = (event: Omit<CheckOutStepEvent, 'processId'>) => {
    // Steps wait for their case on its promise, so they leave in the order they happened.
    for (const opening of openings)
      void opening.then((id) => (id ? port.step(id, { processId: CHECK_OUT_PROCESS_ID, ...event }) : undefined));
  };
  const start = (element: CheckOutElement, to: Place) => {
    emit({ elementId: element, lifecycle: 'START' });
    place = to;
  };
  const opener = (kind: CheckOutOpener): CheckOutElement =>
    kind === 'guest' ? E.guestRequest : kind === 'reception' ? E.initiate : E.checkOutRoom;

  return {
    opened(stayIds, kind) {
      const mine = ++generation;
      keyed = false;
      place = 'opener';
      askedByGuest = kind === 'guest';
      openings = stayIds.map((id) =>
        port.openCase({ accommodationId, processId: CHECK_OUT_PROCESS_ID, subject: { type: 'BOOKING_ROOM', id } }).then(
          async (opened) => {
            // A case someone began earlier (the guest's request, an earlier visit) already has its opener.
            if (opened.created && mine === generation) {
              await port.step(opened.caseId, {
                processId: CHECK_OUT_PROCESS_ID,
                elementId: opener(kind),
                lifecycle: 'START',
              });
            }
            return opened.caseId;
          },
          (cause: unknown) => {
            onError(cause);
            return undefined;
          },
        ),
      );
    },
    dismissed() {
      if (!askedByGuest) return;
      askedByGuest = false;
      place = 'none';
      for (const opening of openings) {
        void opening.then((id) =>
          id ? port.abandon(id, { processId: CHECK_OUT_PROCESS_ID, reason: 'guest_cancelled' }) : undefined,
        );
      }
      openings = [];
    },
    stepShown(step) {
      if (step === 'inspection') return;
      if (step === 'charges') {
        if (place === 'summarize' || place === 'key') return;
        if (place === 'print') emit({ elementId: E.printInvoice, lifecycle: 'ATE_ABORT', next: E.summarize });
        start(E.summarize, 'summarize');
        return;
      }
      if (place === 'print' || place === 'key') return;
      start(E.printInvoice, 'print');
    },
    keyReturned() {
      if (keyed) return;
      keyed = true;
      // The tick hands the key back and begins the checkout's last step in the same moment.
      start(E.returnKey, 'key');
      emit({ elementId: E.returnKey, lifecycle: 'COMPLETE' });
      emit({ elementId: E.finalize, lifecycle: 'START' });
    },
  };
}
