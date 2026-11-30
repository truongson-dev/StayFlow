import { expect, it } from 'vitest';
import type { TaskOffer } from '@repo/entities/task';
import { ApiRequestError } from '@repo/shared/api';
import { isTaskForbidden, taskOfferOutcome } from './task-offer-outcome';

const offer = (status: TaskOffer['status'], ownerName: string | null = null): TaskOffer => ({
  id: 'task',
  roomId: 'room',
  category: 'house-keeping',
  content: 'Thêm khăn tắm',
  status,
  ownerStaffId: ownerName ? 'staff-2' : null,
  ownerName,
  updatedAt: '2026-10-05T10:00:00+07:00',
});

it('says who took or finished a stale offer, or that it was withdrawn, never a bare refusal', () => {
  expect(taskOfferOutcome(offer('claimed', 'Trần Minh'))).toEqual({
    key: 'Công việc này đã được {0} nhận.',
    values: ['Trần Minh'],
  });
  expect(taskOfferOutcome(offer('force_assigned'))).toEqual({ key: 'Công việc này đã có người nhận.' });
  expect(taskOfferOutcome(offer('completed', 'Trần Minh'))).toEqual({
    key: 'Công việc này đã được {0} hoàn thành.',
    values: ['Trần Minh'],
  });
  expect(taskOfferOutcome(offer('completed'))).toEqual({ key: 'Công việc này đã hoàn thành.' });
  expect(taskOfferOutcome(offer('cancelled_by_guest'))).toEqual({ key: 'Công việc này đã bị hủy.' });
  expect(taskOfferOutcome(offer('cancelled_by_reception'))).toEqual({ key: 'Công việc này đã bị hủy.' });
  expect(taskOfferOutcome(offer('broadcasted'))).toEqual({ key: 'Công việc này không còn dành cho bạn.' });
});

it('treats only an HTTP 403 as a task the staff member may no longer read', () => {
  expect(isTaskForbidden(new ApiRequestError({ kind: 'http', status: 403, message: 'x' }))).toBe(true);
  expect(isTaskForbidden(new ApiRequestError({ kind: 'http', status: 404, message: 'x' }))).toBe(false);
  expect(isTaskForbidden(new ApiRequestError({ kind: 'network', message: 'x' }))).toBe(false);
  expect(isTaskForbidden(new Error('x'))).toBe(false);
});
