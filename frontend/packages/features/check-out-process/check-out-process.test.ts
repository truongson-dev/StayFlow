import { describe, expect, it, vi } from 'vitest';
import { createCheckOutProcess, type CheckOutProcessPort, type CheckOutStepEvent } from './index';

function setup(created: boolean | ((stayId: string) => boolean) = true, fail = false) {
  const sent: { caseId: string; event: CheckOutStepEvent }[] = [];
  const abandoned: { caseId: string; reason: string }[] = [];
  const openCase = vi.fn((input: { subject: { id: string } }) =>
    fail
      ? Promise.reject(new Error('offline'))
      : Promise.resolve({
          caseId: `case-${input.subject.id}`,
          created: typeof created === 'function' ? created(input.subject.id) : created,
        }),
  );
  const port: CheckOutProcessPort = {
    openCase,
    step: (caseId, event) => {
      sent.push({ caseId, event });
      return Promise.resolve();
    },
    abandon: (caseId, event) => {
      abandoned.push({ caseId, reason: event.reason });
      return Promise.resolve();
    },
  };
  const onError = vi.fn();
  const process = createCheckOutProcess({ accommodationId: 'hotel', port, onError });
  /** The steps sent so far, as `case LIFECYCLE element[>next]`. */
  const steps = async () => {
    await vi.waitFor(() => expect(openCase).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0));
    return sent.map(
      ({ caseId, event }) =>
        `${caseId.replace('case-', '')} ${event.lifecycle} ${event.elementId.replace('Task_', '')}${event.next ? `>${event.next.replace('Task_', '')}` : ''}`,
    );
  };
  return { process, openCase, onError, sent, abandoned, steps };
}

describe('check-out process', () => {
  it.each([
    ['guest', 'GuestRequestPWA'],
    ['reception', 'ReceptionInitiate'],
    ['room', 'ReceptionCheckOutRoom'],
  ] as const)('opens the stay case and starts the %s opener', async (kind, element) => {
    const { process, openCase, steps } = setup();
    process.opened(['stay-1'], kind);
    expect(openCase).toHaveBeenCalledWith({
      accommodationId: 'hotel',
      processId: 'Process_Checkout',
      subject: { type: 'BOOKING_ROOM', id: 'stay-1' },
    });
    expect(await steps()).toEqual([`stay-1 START ${element}`]);
  });

  it('starts nothing for a case that was already open (the guest asked first, or an earlier visit)', async () => {
    const { process, steps } = setup(false);
    process.opened(['stay-1'], 'reception');
    process.stepShown('charges');
    expect(await steps()).toEqual(['stay-1 START SummarizeCharges']);
  });

  it('opening again after a cancelled guest dialog opens no second opener', async () => {
    let first = true;
    const { process, steps } = setup(() => {
      const fresh = first;
      first = false;
      return fresh;
    });
    process.opened(['stay-1'], 'guest');
    await steps();
    process.opened(['stay-1'], 'guest');
    expect(await steps()).toEqual(['stay-1 START GuestRequestPWA']);
  });

  it('ends the case the guest dialog opened when the dialog is dismissed, once, after the opener step', async () => {
    const { process, steps, abandoned } = setup();
    process.opened(['stay-1'], 'guest');
    process.dismissed();
    process.dismissed();
    expect(await steps()).toEqual(['stay-1 START GuestRequestPWA']);
    expect(abandoned).toEqual([{ caseId: 'case-stay-1', reason: 'guest_cancelled' }]);
  });

  it('asking again after a dismissal opens the case again and starts the opener again', async () => {
    const { process, steps, abandoned } = setup();
    process.opened(['stay-1'], 'guest');
    await steps();
    process.dismissed();
    process.opened(['stay-1'], 'guest');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(await steps()).toEqual(['stay-1 START GuestRequestPWA', 'stay-1 START GuestRequestPWA']);
    expect(abandoned).toHaveLength(1);
  });

  it('ends nothing when the desk opened the case, or when nothing was shown', async () => {
    const { process, steps, abandoned } = setup();
    process.dismissed();
    process.opened(['stay-1'], 'reception');
    process.dismissed();
    await steps();
    expect(abandoned).toEqual([]);
  });

  it('reports the charges step, the payment step and the key tick in order, key and finalize in one tick', async () => {
    const { process, steps } = setup();
    process.opened(['stay-1'], 'reception');
    process.stepShown('inspection');
    process.stepShown('charges');
    process.stepShown('charges');
    process.stepShown('payment');
    process.stepShown('payment');
    process.keyReturned();
    process.keyReturned();
    expect(await steps()).toEqual([
      'stay-1 START ReceptionInitiate',
      'stay-1 START SummarizeCharges',
      'stay-1 START PrintInvoiceConfirm',
      'stay-1 START ReturnKey',
      'stay-1 COMPLETE ReturnKey',
      'stay-1 START FinalizeCheckout',
    ]);
  });

  it('aborts the invoice step when the desk goes back from payment to the charges, and starts the charges again', async () => {
    const { process, steps } = setup();
    process.opened(['stay-1'], 'reception');
    process.stepShown('charges');
    process.stepShown('payment');
    process.stepShown('charges');
    process.stepShown('payment');
    expect(await steps()).toEqual([
      'stay-1 START ReceptionInitiate',
      'stay-1 START SummarizeCharges',
      'stay-1 START PrintInvoiceConfirm',
      'stay-1 ATE_ABORT PrintInvoiceConfirm>SummarizeCharges',
      'stay-1 START SummarizeCharges',
      'stay-1 START PrintInvoiceConfirm',
    ]);
  });

  it('going back from the charges to the inspection review reports nothing', async () => {
    const { process, steps } = setup();
    process.opened(['stay-1'], 'reception');
    process.stepShown('charges');
    process.stepShown('inspection');
    process.stepShown('charges');
    expect(await steps()).toEqual(['stay-1 START ReceptionInitiate', 'stay-1 START SummarizeCharges']);
  });

  it('starts the invoice step when a dialog reopens straight onto the payment step', async () => {
    const { process, steps } = setup(false);
    process.opened(['stay-1'], 'reception');
    process.stepShown('payment');
    expect(await steps()).toEqual(['stay-1 START PrintInvoiceConfirm']);
  });

  it('sends a booking dialog moment to every room case, each in its own order', async () => {
    const { process, steps } = setup();
    process.opened(['a', 'b'], 'reception');
    process.stepShown('charges');
    process.keyReturned();
    const sent = await steps();
    for (const room of ['a', 'b']) {
      expect(sent.filter((step) => step.startsWith(`${room} `))).toEqual([
        `${room} START ReceptionInitiate`,
        `${room} START SummarizeCharges`,
        `${room} START ReturnKey`,
        `${room} COMPLETE ReturnKey`,
        `${room} START FinalizeCheckout`,
      ]);
    }
  });

  it('never throws at the screen: a case that cannot be opened is reported and its steps are dropped', async () => {
    const { process, onError, sent, steps } = setup(true, true);
    process.opened(['stay-1'], 'reception');
    process.stepShown('charges');
    process.keyReturned();
    expect(await steps()).toEqual([]);
    expect(sent).toEqual([]);
    expect(onError).toHaveBeenCalledTimes(1);
  });
});
