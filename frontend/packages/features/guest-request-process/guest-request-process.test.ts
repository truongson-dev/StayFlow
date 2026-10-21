import { describe, expect, it, vi } from 'vitest';
import { createGuestRequestProcess, type GuestRequestProcessPort, type GuestRequestStepEvent } from './index';

function setup(open: () => Promise<{ caseId: string } | null> = () => Promise.resolve({ caseId: 'case-1' })) {
  const sent: { caseId: string; event: GuestRequestStepEvent }[] = [];
  const openCase = vi.fn(open);
  const adoptCase = vi.fn<GuestRequestProcessPort['adoptCase']>(() => Promise.resolve());
  const port: GuestRequestProcessPort = {
    adoptCase,
    step: (caseId, event) => {
      sent.push({ caseId, event });
      return Promise.resolve();
    },
  };
  const onError = vi.fn();
  const process = createGuestRequestProcess({ accommodationId: 'hotel', port, openCase, onError });
  /** The steps sent so far, as `LIFECYCLE element[>next]`, once everything the process was told has settled. */
  const steps = async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    return sent.map(
      ({ event }) =>
        `${event.lifecycle} ${event.elementId.replace('Task_', '')}${event.next ? `>${event.next.replace('Task_', '')}` : ''}`,
    );
  };
  return { process, openCase, adoptCase, onError, sent, steps };
}

describe('guest request process', () => {
  it('opens the case when the screen is shown and sends nothing: the server started the entry task', async () => {
    const { process, openCase, adoptCase, steps } = setup();
    process.shown();
    process.shown();
    expect(await steps()).toEqual([]);
    expect(openCase).toHaveBeenCalled();
    expect(adoptCase).toHaveBeenCalledOnce();
    expect(adoptCase).toHaveBeenCalledWith({ accommodationId: 'hotel', caseId: 'case-1' });
  });

  it('finishes the entry task and starts typing at the first pick, once', async () => {
    const { process, steps } = setup();
    process.shown();
    process.begun();
    process.begun();
    process.begun();
    expect(await steps()).toEqual(['COMPLETE BeginRequest>TypeTextRequest', 'START TypeTextRequest']);
  });

  it('names Process_GuestServiceRequest and the case on every step', async () => {
    const { process, steps, sent } = setup();
    process.shown();
    process.begun();
    await steps();
    expect(sent.map(({ caseId, event }) => [caseId, event.processId])).toEqual([
      ['case-1', 'Process_GuestServiceRequest'],
      ['case-1', 'Process_GuestServiceRequest'],
    ]);
  });

  it('opens the case at the first pick when showing it did not succeed', async () => {
    let attempts = 0;
    const { process, steps, adoptCase } = setup(() =>
      ++attempts === 1 ? Promise.reject(new Error('offline')) : Promise.resolve({ caseId: 'case-1' }),
    );
    process.shown();
    process.begun();
    expect(await steps()).toEqual(['COMPLETE BeginRequest>TypeTextRequest', 'START TypeTextRequest']);
    expect(adoptCase).toHaveBeenCalledOnce();
  });

  it('reports a case that could not be opened and sends nothing', async () => {
    const failure = new Error('offline');
    const { process, steps, onError, adoptCase } = setup(() => Promise.reject(failure));
    process.shown();
    process.begun();
    expect(await steps()).toEqual([]);
    expect(onError).toHaveBeenCalledWith(failure);
    expect(adoptCase).not.toHaveBeenCalled();
  });

  it('sends nothing when no case is wanted (the task already exists)', async () => {
    const { process, steps, adoptCase } = setup(() => Promise.resolve(null));
    process.shown();
    process.begun();
    process.back();
    expect(await steps()).toEqual([]);
    expect(adoptCase).not.toHaveBeenCalled();
  });

  describe('back', () => {
    it('sends nothing when only the entry task was started', async () => {
      const { process, steps } = setup();
      process.shown();
      process.back();
      process.shown();
      expect(await steps()).toEqual([]);
    });

    it('aborts typing back to the entry task, which starts again when the screen is shown again', async () => {
      const { process, steps } = setup();
      process.shown();
      process.begun();
      process.back();
      process.shown();
      expect(await steps()).toEqual([
        'COMPLETE BeginRequest>TypeTextRequest',
        'START TypeTextRequest',
        'ATE_ABORT TypeTextRequest>BeginRequest',
        'START BeginRequest',
      ]);
    });

    it('goes round again: the next pick completes the new entry task and starts typing', async () => {
      const { process, steps } = setup();
      process.shown();
      process.begun();
      process.back();
      process.shown();
      process.begun();
      process.back();
      expect(await steps()).toEqual([
        'COMPLETE BeginRequest>TypeTextRequest',
        'START TypeTextRequest',
        'ATE_ABORT TypeTextRequest>BeginRequest',
        'START BeginRequest',
        'COMPLETE BeginRequest>TypeTextRequest',
        'START TypeTextRequest',
        'ATE_ABORT TypeTextRequest>BeginRequest',
      ]);
    });

    it('sends nothing for a second back, or for the screen shown again while still typing', async () => {
      const { process, steps } = setup();
      process.shown();
      process.begun();
      process.shown();
      process.back();
      process.back();
      expect(await steps()).toEqual([
        'COMPLETE BeginRequest>TypeTextRequest',
        'START TypeTextRequest',
        'ATE_ABORT TypeTextRequest>BeginRequest',
      ]);
    });

    it('starts the entry task again at the first pick when the screen was not shown in between', async () => {
      const { process, steps } = setup();
      process.shown();
      process.begun();
      process.back();
      process.begun();
      expect(await steps()).toEqual([
        'COMPLETE BeginRequest>TypeTextRequest',
        'START TypeTextRequest',
        'ATE_ABORT TypeTextRequest>BeginRequest',
        'START BeginRequest',
        'COMPLETE BeginRequest>TypeTextRequest',
        'START TypeTextRequest',
      ]);
    });
  });

  describe('submitted', () => {
    it('ends the case: the next screen shown adopts a new one and the typing starts over', async () => {
      // Opening hands out the case still open until the task exists, then a new one.
      let opened = 0;
      let current: string | undefined;
      const { process, steps, adoptCase, sent } = setup(() =>
        Promise.resolve({ caseId: (current ??= `case-${++opened}`) }),
      );
      process.shown();
      process.begun();
      await steps();
      process.submitted();
      current = undefined;
      process.shown();
      process.begun();
      expect(await steps()).toHaveLength(4);
      expect(sent.map(({ caseId }) => caseId)).toEqual(['case-1', 'case-1', 'case-2', 'case-2']);
      expect(adoptCase.mock.calls.map(([input]) => input.caseId)).toEqual(['case-1', 'case-2']);
    });

    it('sends nothing for a back once the task exists', async () => {
      const { process, steps } = setup();
      process.shown();
      process.begun();
      process.submitted();
      process.back();
      expect(await steps()).toEqual(['COMPLETE BeginRequest>TypeTextRequest', 'START TypeTextRequest']);
    });
  });

  it('moves to the new case when the one it works in is replaced (it grew too old)', async () => {
    let opened = 0;
    const { process, steps, sent } = setup(() => Promise.resolve({ caseId: `case-${++opened > 2 ? 2 : 1}` }));
    process.shown();
    process.begun();
    process.shown();
    process.begun();
    expect(await steps()).toHaveLength(4);
    expect(sent.map(({ caseId }) => caseId)).toEqual(['case-1', 'case-1', 'case-2', 'case-2']);
  });

  it('keeps going after the journal failed once', async () => {
    const { process, steps, adoptCase } = setup();
    adoptCase.mockRejectedValueOnce(new Error('journal'));
    process.shown();
    process.shown();
    process.begun();
    expect(await steps()).toEqual(['COMPLETE BeginRequest>TypeTextRequest', 'START TypeTextRequest']);
  });
});
