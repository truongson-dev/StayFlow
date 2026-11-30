import { CHECK_IN_ELEMENTS as E, CHECK_IN_PROCESS_ID, type CheckInElement } from './elements';

/** One moment of the case, as the step client takes it. */
export interface CheckInStepEvent {
  processId: string;
  elementId: string;
  lifecycle: 'START' | 'COMPLETE' | 'ATE_ABORT';
  next?: string;
}

/**
 * What the check-in process needs from the shared step client; the app wires `@repo/features/record-process-step`
 * in. `step` never rejects and `openCase` rejects when no case can be opened.
 */
export interface CheckInProcessPort {
  openCase(input: {
    accommodationId: string;
    processId: string;
    subject: { type: 'ARRIVAL'; id: string };
  }): Promise<{ caseId: string }>;
  step(caseId: string, event: CheckInStepEvent): Promise<void>;
}

/** The three steps of the room check-in wizard, in order. */
export type CheckInWizardStep = 'rooms' | 'people' | 'review';
/** How the guests of a wizard come in: from a declaration code, or typed at the desk ("Nhập tay"). */
export type CheckInEntry = 'code' | 'manual';

/**
 * Where the token of the arrival's case stands. `awaiting-room` is the token between two room check-ins (after
 * "Nhập tay" was chosen, or after a room's QR was issued with people still to seat): the next Phòng step starts the
 * room choice. `ended` is a case whose whole arrival has a room: the screens it returns to report nothing until the
 * desk begins another arrival.
 */
type Place = { kind: 'none' } | { kind: 'at'; element: CheckInElement } | { kind: 'awaiting-room' } | { kind: 'ended' };

export interface CheckInProcess {
  /** The arrival choice ("Mã khai báo" / "Nhập tay") is shown: opens the arrival's case. */
  arrivalShown(): void;
  /** The code entry (or the QR hand-off dialog) is shown. */
  codeEntryShown(): void;
  /** "Nhập tay" was chosen on the arrival choice. */
  manualChosen(): void;
  /** The declaration's group screen is shown: the code was opened. */
  codeOpened(): void;
  /** The desk began correcting a declared person. */
  editBegan(): void;
  /** A wizard step is shown (the wizard opens on `people` when its room is already assigned). */
  wizardStep(step: CheckInWizardStep, entry: CheckInEntry): void;
  /** The case to name in the room check-in commit: only while the case stands at the confirm step. */
  commitCaseId(): string | undefined;
  /**
   * The commit succeeded: the server recorded Approve, Activate and the start of the access QR. `moreToSeat` says
   * whether people of this arrival are still without a room, which answers "Còn người chưa có phòng?".
   */
  committed(moreToSeat: boolean): void;
  /** The access QR was handed over ("Xong" or "In mã QR"): the next room's Phòng step is due, or the case ends. */
  accessIssued(): void;
}

/**
 * Reports an arrival's moments to Process_CheckIn without ever holding up a screen. A screen tells what it shows or
 * what the desk did; this module alone knows the element ids, the branches and the back paths.
 *
 * ```text
 * Classify ─ code ─► Scan ─► Match ─► (Edit) ─► CheckRoom ─► Assign ──────────┐
 *     └──── manual ───────────────────────────► CheckRoom ─► InputAndAssign ─┴► Approve ─► IssueAccessQR
 * ```
 *
 * A moment the model has no path for (a screen stack back that leaves the wizard, a screen reopened for a finished
 * case) reports nothing: the token stays where it was and the next arrival choice opens a fresh case.
 */
export function createCheckInProcess({
  accommodationId,
  port,
  onError = () => undefined,
}: {
  accommodationId: string;
  port: CheckInProcessPort;
  /** Every case that could not be opened. Must not throw. */
  onError?: (cause: unknown) => void;
}): CheckInProcess {
  let place: Place = { kind: 'none' };
  let entry: CheckInEntry | null = null;
  let caseId: string | undefined;
  let moreToSeat = false;
  let opening: Promise<string | undefined> | null = null;
  let generation = 0;

  const at = (element: CheckInElement) => place.kind === 'at' && place.element === element;
  const moveTo = (element: CheckInElement) => {
    place = { kind: 'at', element };
  };
  const emit = (event: Omit<CheckInStepEvent, 'processId'>) => {
    // Steps wait for the case on one promise, so they leave in the order they happened.
    void opening?.then((id) => (id ? port.step(id, { processId: CHECK_IN_PROCESS_ID, ...event }) : undefined));
  };
  const start = (element: CheckInElement) => {
    emit({ elementId: element, lifecycle: 'START' });
    moveTo(element);
  };
  const complete = (element: CheckInElement, next?: CheckInElement) =>
    emit({ elementId: element, lifecycle: 'COMPLETE', ...(next ? { next } : {}) });
  const abortTo = (element: CheckInElement, next: CheckInElement) => {
    emit({ elementId: element, lifecycle: 'ATE_ABORT', next });
    start(next);
  };
  const begin = () => {
    const mine = ++generation;
    caseId = undefined;
    entry = null;
    opening = port
      .openCase({ accommodationId, processId: CHECK_IN_PROCESS_ID, subject: { type: 'ARRIVAL', id: accommodationId } })
      .then(
        (opened) => {
          if (mine === generation) caseId = opened.caseId;
          return opened.caseId;
        },
        (cause: unknown) => {
          onError(cause);
          return undefined;
        },
      );
    start(E.classify);
  };
  const toScan = () => {
    if (at(E.scan)) return;
    if (place.kind === 'at' && (place.element === E.match || place.element === E.edit)) {
      abortTo(place.element, E.scan);
      return;
    }
    if (!at(E.classify)) begin();
    complete(E.classify, E.scan);
    start(E.scan);
    entry = 'code';
  };
  const chain = () => [E.checkRoom, entry === 'manual' ? E.inputAndAssign : E.assign, E.approve] as const;

  const process: CheckInProcess = {
    arrivalShown() {
      if (at(E.classify)) return;
      if (at(E.scan)) return abortTo(E.scan, E.classify);
      begin();
    },
    codeEntryShown: toScan,
    manualChosen() {
      if (!at(E.classify)) return;
      complete(E.classify, E.checkRoom);
      place = { kind: 'awaiting-room' };
      entry = 'manual';
    },
    codeOpened() {
      // The group screen a finished arrival returns to is not a new arrival.
      if (place.kind === 'ended') return;
      if (place.kind === 'none' || at(E.classify)) toScan();
      if (!at(E.scan)) return;
      complete(E.scan);
      start(E.match);
    },
    editBegan() {
      if (!at(E.match)) return;
      complete(E.match, E.edit);
      start(E.edit);
    },
    wizardStep(step, kind) {
      // The stay list opens a wizard without an arrival, and a manual wizard needs "Nhập tay" chosen first.
      if (kind === 'code' && (at(E.classify) || at(E.scan))) process.codeOpened();
      if (entry !== kind) return;
      if (place.kind === 'at' && (place.element === E.match || place.element === E.edit)) {
        complete(place.element, E.checkRoom);
        start(E.checkRoom);
      } else if (place.kind === 'awaiting-room') start(E.checkRoom);
      const steps = chain();
      const standing = place.kind === 'at' ? place.element : null;
      const from = steps.findIndex((element) => element === standing);
      const to = (['rooms', 'people', 'review'] as const).indexOf(step);
      if (from < 0 || from === to) return;
      if (to < from) return abortTo(steps[from]!, steps[to]!);
      for (let index = from; index < to; index += 1) {
        complete(steps[index]!, index === 0 ? steps[1] : undefined);
        start(steps[index + 1]!);
      }
    },
    commitCaseId: () => (at(E.approve) ? caseId : undefined),
    committed(more) {
      if (!at(E.approve)) return;
      moreToSeat = more;
      moveTo(E.issueAccessQr);
    },
    accessIssued() {
      if (!at(E.issueAccessQr)) return;
      if (moreToSeat) {
        complete(E.issueAccessQr, E.checkRoom);
        place = { kind: 'awaiting-room' };
        return;
      }
      complete(E.issueAccessQr, E.end);
      place = { kind: 'ended' };
    },
  };
  return process;
}
