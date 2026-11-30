import { describe, expect, it, vi } from 'vitest';
import { createCheckInProcess, type CheckInProcessPort, type CheckInStepEvent } from './index';

function setup(open: () => Promise<{ caseId: string }> = () => Promise.resolve({ caseId: 'case-1' })) {
  const sent: { caseId: string; event: CheckInStepEvent }[] = [];
  const openCase = vi.fn(open);
  const port: CheckInProcessPort = {
    openCase,
    step: (caseId, event) => {
      sent.push({ caseId, event });
      return Promise.resolve();
    },
  };
  const onError = vi.fn();
  const process = createCheckInProcess({ accommodationId: 'hotel', port, onError });
  /** The steps sent so far, as `LIFECYCLE element[>next]`. */
  const steps = async () => {
    await vi.waitFor(() => expect(openCase).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0));
    return sent.map(
      ({ event }) =>
        `${event.lifecycle} ${event.elementId.replace('Task_', '')}${event.next ? `>${event.next.replace('Task_', '')}` : ''}`,
    );
  };
  return { process, openCase, onError, sent, steps };
}

describe('check-in process', () => {
  it('opens an ARRIVAL case on the arrival choice and starts Classify', async () => {
    const { process, openCase, steps } = setup();
    process.arrivalShown();
    process.arrivalShown();
    expect(openCase).toHaveBeenCalledTimes(1);
    expect(openCase).toHaveBeenCalledWith({
      accommodationId: 'hotel',
      processId: 'Process_CheckIn',
      subject: { type: 'ARRIVAL', id: 'hotel' },
    });
    expect(await steps()).toEqual(['START ClassifyGuestFlow']);
  });

  it('walks the code branch: scan, match, room, assign, approve, QR', async () => {
    const { process, steps } = setup();
    process.arrivalShown();
    process.codeEntryShown();
    process.codeOpened();
    process.wizardStep('rooms', 'code');
    process.wizardStep('people', 'code');
    process.wizardStep('review', 'code');
    await steps();
    expect(process.commitCaseId()).toBe('case-1');
    process.committed(false);
    process.accessIssued();
    expect(await steps()).toEqual([
      'START ClassifyGuestFlow',
      'COMPLETE ClassifyGuestFlow>ScanOrEnterCheckInQR',
      'START ScanOrEnterCheckInQR',
      'COMPLETE ScanOrEnterCheckInQR',
      'START MatchGuestInfo',
      'COMPLETE MatchGuestInfo>CheckRoomAndSelect',
      'START CheckRoomAndSelect',
      'COMPLETE CheckRoomAndSelect>AssignGuestsToRoom',
      'START AssignGuestsToRoom',
      'COMPLETE AssignGuestsToRoom',
      'START ApproveCheckIn',
      'COMPLETE IssueAccessQR>EndEvent_GuestGrantedAccess',
    ]);
  });

  it('goes through Edit when the desk corrects a declared person', async () => {
    const { process, steps } = setup();
    process.arrivalShown();
    process.codeEntryShown();
    process.codeOpened();
    process.editBegan();
    process.editBegan();
    process.wizardStep('rooms', 'code');
    expect((await steps()).slice(5)).toEqual([
      'COMPLETE MatchGuestInfo>EditGuestInfo',
      'START EditGuestInfo',
      'COMPLETE EditGuestInfo>CheckRoomAndSelect',
      'START CheckRoomAndSelect',
    ]);
  });

  it('walks the manual branch with no scan, match or edit', async () => {
    const { process, steps } = setup();
    process.arrivalShown();
    process.manualChosen();
    process.wizardStep('rooms', 'manual');
    process.wizardStep('people', 'manual');
    process.wizardStep('review', 'manual');
    process.committed(false);
    process.accessIssued();
    expect(await steps()).toEqual([
      'START ClassifyGuestFlow',
      'COMPLETE ClassifyGuestFlow>CheckRoomAndSelect',
      'START CheckRoomAndSelect',
      'COMPLETE CheckRoomAndSelect>InputAndAssignGuests',
      'START InputAndAssignGuests',
      'COMPLETE InputAndAssignGuests',
      'START ApproveCheckIn',
      'COMPLETE IssueAccessQR>EndEvent_GuestGrantedAccess',
    ]);
  });

  it('skips the room step when the booking room is already assigned', async () => {
    const { process, steps } = setup();
    process.arrivalShown();
    process.codeEntryShown();
    process.codeOpened();
    process.wizardStep('people', 'code');
    process.wizardStep('people', 'code');
    expect((await steps()).slice(5)).toEqual([
      'COMPLETE MatchGuestInfo>CheckRoomAndSelect',
      'START CheckRoomAndSelect',
      'COMPLETE CheckRoomAndSelect>AssignGuestsToRoom',
      'START AssignGuestsToRoom',
    ]);
  });

  it('reports each of the six back boundaries', async () => {
    const run = async (drive: (p: ReturnType<typeof setup>['process']) => void) => {
      const { process, steps } = setup();
      drive(process);
      return steps();
    };
    const toWizard = (p: ReturnType<typeof setup>['process']) => {
      p.arrivalShown();
      p.codeEntryShown();
      p.codeOpened();
    };
    // Scan -> Classify
    expect((await run((p) => (p.arrivalShown(), p.codeEntryShown(), p.arrivalShown()))).slice(-2)).toEqual([
      'ATE_ABORT ScanOrEnterCheckInQR>ClassifyGuestFlow',
      'START ClassifyGuestFlow',
    ]);
    // Match -> Scan
    expect((await run((p) => (toWizard(p), p.codeEntryShown()))).slice(-2)).toEqual([
      'ATE_ABORT MatchGuestInfo>ScanOrEnterCheckInQR',
      'START ScanOrEnterCheckInQR',
    ]);
    // Edit -> Scan
    expect((await run((p) => (toWizard(p), p.editBegan(), p.codeEntryShown()))).slice(-2)).toEqual([
      'ATE_ABORT EditGuestInfo>ScanOrEnterCheckInQR',
      'START ScanOrEnterCheckInQR',
    ]);
    // Assign -> CheckRoom
    expect(
      (await run((p) => (toWizard(p), p.wizardStep('people', 'code'), p.wizardStep('rooms', 'code')))).slice(-2),
    ).toEqual(['ATE_ABORT AssignGuestsToRoom>CheckRoomAndSelect', 'START CheckRoomAndSelect']);
    // InputAndAssign -> CheckRoom
    expect(
      (
        await run(
          (p) => (
            p.arrivalShown(),
            p.manualChosen(),
            p.wizardStep('people', 'manual'),
            p.wizardStep('rooms', 'manual')
          ),
        )
      ).slice(-2),
    ).toEqual(['ATE_ABORT InputAndAssignGuests>CheckRoomAndSelect', 'START CheckRoomAndSelect']);
    // Approve -> Assign (code), Approve -> CheckRoom
    const approve = (target: 'people' | 'rooms') =>
      run((p) => (toWizard(p), p.wizardStep('review', 'code'), p.wizardStep(target, 'code')));
    expect((await approve('people')).slice(-2)).toEqual([
      'ATE_ABORT ApproveCheckIn>AssignGuestsToRoom',
      'START AssignGuestsToRoom',
    ]);
    expect((await approve('rooms')).slice(-2)).toEqual([
      'ATE_ABORT ApproveCheckIn>CheckRoomAndSelect',
      'START CheckRoomAndSelect',
    ]);
    // Approve -> InputAndAssign (manual)
    expect(
      (
        await run(
          (p) => (
            p.arrivalShown(),
            p.manualChosen(),
            p.wizardStep('review', 'manual'),
            p.wizardStep('people', 'manual')
          ),
        )
      ).slice(-2),
    ).toEqual(['ATE_ABORT ApproveCheckIn>InputAndAssignGuests', 'START InputAndAssignGuests']);
  });

  it('starts the next room of the same arrival at the Phòng step while people are still without a room', async () => {
    const { process, openCase, steps } = setup();
    process.arrivalShown();
    process.codeEntryShown();
    process.codeOpened();
    process.wizardStep('people', 'code');
    process.wizardStep('review', 'code');
    process.committed(true);
    process.accessIssued();
    process.codeOpened();
    process.wizardStep('rooms', 'code');
    process.wizardStep('people', 'code');
    expect(openCase).toHaveBeenCalledTimes(1);
    expect((await steps()).slice(-4)).toEqual([
      'COMPLETE IssueAccessQR>CheckRoomAndSelect',
      'START CheckRoomAndSelect',
      'COMPLETE CheckRoomAndSelect>AssignGuestsToRoom',
      'START AssignGuestsToRoom',
    ]);
  });

  it('ends the case at the QR of the room that seats the last person, and the group screen it returns to reports nothing', async () => {
    const { process, openCase, steps } = setup();
    process.arrivalShown();
    process.codeEntryShown();
    process.codeOpened();
    process.wizardStep('people', 'code');
    process.wizardStep('review', 'code');
    process.committed(false);
    process.accessIssued();
    process.codeOpened();
    process.wizardStep('rooms', 'code');
    expect(process.commitCaseId()).toBeUndefined();
    expect((await steps()).at(-1)).toBe('COMPLETE IssueAccessQR>EndEvent_GuestGrantedAccess');
    // The next arrival opens its own case.
    process.arrivalShown();
    expect(openCase).toHaveBeenCalledTimes(2);
  });

  it('opens a fresh case when the arrival choice returns to a case that moved on', async () => {
    const { process, openCase } = setup();
    process.arrivalShown();
    process.manualChosen();
    process.arrivalShown();
    expect(openCase).toHaveBeenCalledTimes(2);
  });

  it('reports nothing for a wizard opened without the arrival', async () => {
    const { process, openCase } = setup();
    process.wizardStep('rooms', 'manual');
    process.wizardStep('people', 'code');
    process.arrivalShown();
    process.wizardStep('rooms', 'manual');
    expect(process.commitCaseId()).toBeUndefined();
    expect(openCase).toHaveBeenCalledTimes(1);
  });

  it('names a case in the commit only at the confirm step', () => {
    const { process } = setup();
    process.arrivalShown();
    process.manualChosen();
    process.wizardStep('people', 'manual');
    expect(process.commitCaseId()).toBeUndefined();
  });

  it('survives a case that cannot be opened: no steps, no commit case, the failure reported', async () => {
    const failure = new Error('offline');
    const { process, sent, onError } = setup(() => Promise.reject(failure));
    process.arrivalShown();
    process.manualChosen();
    process.wizardStep('review', 'manual');
    await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(failure));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(sent).toEqual([]);
    expect(process.commitCaseId()).toBeUndefined();
  });
});
