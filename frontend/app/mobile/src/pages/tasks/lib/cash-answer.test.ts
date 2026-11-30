import { expect, it } from 'vitest';
import { ApiRequestError } from '@repo/shared/api';
import { cashAnswerTotal } from './cash-answer';

const http = (code: string, params?: Record<string, string | number | boolean>) =>
  new ApiRequestError({ kind: 'http', status: 409, message: 'x', code, ...(params ? { params } : {}) });

it('asks whether the guest paid only when the backend needs that answer for a known total', () => {
  expect(cashAnswerTotal(http('INVENTORY_ORDER_CASH_ANSWER_REQUIRED', { total: 20000 }))).toBe(20000);
  expect(cashAnswerTotal(http('INVENTORY_ORDER_CASH_ANSWER_REQUIRED'))).toBeNull();
  expect(cashAnswerTotal(http('TASK_NOT_IN_PROGRESS', { total: 20000 }))).toBeNull();
  expect(cashAnswerTotal(new ApiRequestError({ kind: 'network', message: 'x' }))).toBeNull();
  expect(cashAnswerTotal(new Error('x'))).toBeNull();
});
