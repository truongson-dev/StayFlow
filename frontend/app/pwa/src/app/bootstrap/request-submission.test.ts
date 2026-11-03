import { describe, expect, it, vi } from 'vitest';
import type { CreateTaskInput } from '@repo/features/create-task';
import { ApiRequestError } from '@repo/shared/api';
import type { FileInput } from '@repo/shared/platform';
import { createRequestSubmission, REQUEST_CASE_MAX_AGE_MS, requestSubmissionFailure } from './request-submission';

const input = { category: 'house-keeping' as const, content: 'Thêm khăn tắm' };
const conflict = (code: string, status: number) => new ApiRequestError({ kind: 'http', status, code, message: code });
const file: FileInput = { kind: 'blob', name: 'photo.png', mediaType: 'image/png', size: 3, blob: new Blob(['png']) };
function setup(now?: () => number) {
  let started = 0;
  const actions = {
    startCase: vi.fn(async () => ({ caseId: `case-${++started}` })),
    create: vi.fn<(input: CreateTaskInput) => Promise<{ id: string }>>(async () => ({ id: 'task-1' })),
    send: vi.fn(async () => undefined),
    messageId: vi.fn(() => 'message-1'),
    created: vi.fn(),
  };
  return { actions, workflow: createRequestSubmission(now ? { ...actions, now } : actions) };
}
describe('guest request submission', () => {
  it('creates a text-only request without sending an empty media message', async () => {
    const { actions, workflow } = setup();
    expect(await workflow.submit(input, [])).toBe('task-1');
    expect(actions.send).not.toHaveBeenCalled();
  });
  it('validates before creating a request', async () => {
    const { actions, workflow } = setup();
    await expect(
      workflow.submit(
        input,
        Array.from({ length: 11 }, () => file),
      ),
    ).rejects.toThrow();
    await expect(workflow.submit(input, [{ ...file, size: 26 * 1024 * 1024 }])).rejects.toThrow();
    await expect(workflow.submit(input, [{ ...file, mediaType: 'application/pdf' }])).rejects.toThrow();
    expect(actions.create).not.toHaveBeenCalled();
  });
  it('retries failed uploads on the same task with the same idempotency key and files', async () => {
    const { actions, workflow } = setup();
    actions.send.mockRejectedValueOnce(new Error('Connection lost after upload'));
    await expect(workflow.submit(input, [file])).rejects.toThrow('Connection lost');
    expect(actions.created).toHaveBeenCalledWith('task-1');
    expect(await workflow.submit(input, [])).toBe('task-1');
    expect(actions.create).toHaveBeenCalledTimes(1);
    expect(actions.messageId).toHaveBeenCalledTimes(1);
    expect(actions.send.mock.calls).toEqual([
      ['task-1', 'message-1', [file]],
      ['task-1', 'message-1', [file]],
    ]);
  });
  it('prevents a second submission while creation is in flight', async () => {
    const { actions, workflow } = setup();
    let finish!: (value: { id: string }) => void;
    actions.create.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const pending = workflow.submit(input, [file]);
    await expect(workflow.submit(input, [file])).rejects.toThrow('already pending');
    finish({ id: 'task-1' });
    await pending;
    expect(actions.create).toHaveBeenCalledTimes(1);
  });
  it('allows a new request after completing or explicitly leaving the old one', async () => {
    const { actions, workflow } = setup();
    await workflow.submit(input, [file]);
    workflow.reset();
    await workflow.submit(input, []);
    expect(actions.create).toHaveBeenCalledTimes(2);
  });
  it('opens one case when the form is shown and creates the request with it', async () => {
    const { actions, workflow } = setup();
    const [first, second] = await Promise.all([workflow.openCase(), workflow.openCase()]);
    expect(second).toBe(first);
    expect(await workflow.submit(input, [])).toBe('task-1');
    expect(actions.startCase).toHaveBeenCalledTimes(1);
    expect(actions.create).toHaveBeenCalledWith({
      ...input,
      caseId: 'case-1',
    });
  });
  it('reuses the case when creation fails transiently and starts a new one for the next request', async () => {
    const { actions, workflow } = setup();
    actions.create.mockRejectedValueOnce(new Error('Connection lost'));
    await expect(workflow.submit(input, [])).rejects.toThrow('Connection lost');
    workflow.reset();
    await workflow.openCase();
    await workflow.submit(input, []);
    workflow.reset();
    await workflow.openCase();
    await workflow.submit(input, []);
    expect(actions.create.mock.calls.map(([value]) => value.caseId)).toEqual(['case-1', 'case-1', 'case-2']);
  });
  it('opens a new case for a form kept open until the backend would abandon the old one', async () => {
    let clock = 0;
    const { actions, workflow } = setup(() => clock);
    await workflow.openCase();
    clock = REQUEST_CASE_MAX_AGE_MS - 1;
    await workflow.openCase();
    expect(actions.startCase).toHaveBeenCalledTimes(1);
    clock = REQUEST_CASE_MAX_AGE_MS;
    expect(await workflow.submit(input, [])).toBe('task-1');
    expect(actions.startCase).toHaveBeenCalledTimes(2);
    expect(actions.create.mock.calls.map(([value]) => value.caseId)).toEqual(['case-2']);
  });
  it('hands no case out once the request exists, which keeps its own', async () => {
    const { actions, workflow } = setup();
    await workflow.submit(input, [file]);
    expect(await workflow.openCase()).toBeNull();
    expect(actions.startCase).toHaveBeenCalledTimes(1);
    workflow.reset();
    expect(await workflow.openCase()).toMatchObject({ caseId: 'case-2' });
  });
  it('retries a failed case start instead of creating without a case', async () => {
    const { actions, workflow } = setup();
    actions.startCase.mockRejectedValueOnce(conflict('ANALYTIC_UNAVAILABLE', 503));
    await expect(workflow.openCase()).rejects.toMatchObject({ error: { status: 503 } });
    actions.startCase.mockRejectedValueOnce(conflict('ANALYTIC_UNAVAILABLE', 503));
    await expect(workflow.submit(input, [])).rejects.toThrow();
    expect(actions.create).not.toHaveBeenCalled();
    expect(await workflow.submit(input, [])).toBe('task-1');
    expect(actions.startCase).toHaveBeenCalledTimes(3);
  });
  it.each([
    ['TASK_PROCESS_CONFLICT', 409, 'case-used'],
    ['TASK_PROCESS_INVALID_INPUT', 400, 'case-invalid'],
  ] as const)('discards a case rejected with %s', async (code, status, failure) => {
    const { actions, workflow } = setup();
    actions.create.mockRejectedValueOnce(conflict(code, status));
    const error = await workflow.submit(input, []).catch((value: unknown) => value);
    expect(requestSubmissionFailure(error)).toBe(failure);
    await workflow.submit(input, []);
    expect(actions.create.mock.calls.map(([value]) => value.caseId)).toEqual(['case-1', 'case-2']);
  });
  it('treats other failures as retryable', () => {
    expect(requestSubmissionFailure(conflict('CONFLICT', 409))).toBe('failed');
    expect(requestSubmissionFailure(new ApiRequestError({ kind: 'network', message: 'offline' }))).toBe('failed');
    expect(requestSubmissionFailure(new Error('x'))).toBe('failed');
  });
  it('classifies an archived missing upload without treating it as a retryable network failure', async () => {
    const { actions, workflow } = setup();
    actions.send.mockRejectedValueOnce(conflict('COMMUNICATION_CHANNEL_READ_ONLY', 409));
    const error = await workflow.submit(input, [file]).catch((value: unknown) => value);
    expect(requestSubmissionFailure(error)).toBe('upload-closed');
    expect(actions.created).toHaveBeenCalledWith('task-1');
    expect(actions.create).toHaveBeenCalledTimes(1);
    expect(actions.messageId).toHaveBeenCalledTimes(1);
    expect(actions.send.mock.calls).toEqual([['task-1', 'message-1', [file]]]);
  });
});
