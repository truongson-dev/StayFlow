import { expect, it, vi } from 'vitest';
import type { Notification } from '@repo/entities/notification';
import { selectNotification } from './notification-selection';
const notification: Notification = {
  id: 'n',
  kind: 'TASK_ASSIGNED',
  requestId: 't',
  title: 'Task',
  body: '',
  createdAt: '2026-09-11T00:00:00Z',
  readAt: null,
  pushStatus: 'PENDING',
};
it('keeps the inbox open until read succeeds and never navigates after a failed read', async () => {
  const open = vi.fn();
  let done!: () => void;
  const reading = selectNotification(
    notification,
    () =>
      new Promise<void>((resolve) => {
        done = resolve;
      }),
    () => true,
    open,
  );
  expect(open).not.toHaveBeenCalled();
  done();
  await reading;
  expect(open).toHaveBeenCalledWith(notification);
  open.mockClear();
  await expect(
    selectNotification(
      notification,
      async () => {
        throw new Error('network');
      },
      () => true,
      open,
    ),
  ).rejects.toThrow('network');
  expect(open).not.toHaveBeenCalled();
});
it('ignores a read response after page or session changes', async () => {
  const open = vi.fn();
  let current = true;
  let done!: () => void;
  const reading = selectNotification(
    notification,
    () =>
      new Promise<void>((resolve) => {
        done = resolve;
      }),
    () => current,
    open,
  );
  current = false;
  done();
  await reading;
  expect(open).not.toHaveBeenCalled();
});
