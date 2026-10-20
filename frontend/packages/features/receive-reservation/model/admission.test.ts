import { expect, it } from 'vitest';
import { ApiRequestError } from '@repo/shared/api';
import { uncertainAdmission } from './admission';

it('treats a lost answer or a server failure as an admission of unknown outcome', () => {
  expect(uncertainAdmission(new ApiRequestError({ kind: 'network', message: 'offline' }))).toBe(true);
  expect(uncertainAdmission(new ApiRequestError({ kind: 'http', status: 503, message: 'down' }))).toBe(true);
});

it('treats a refusal the server answered as final, so the desk edits and sends again', () => {
  expect(uncertainAdmission(new ApiRequestError({ kind: 'http', status: 409, message: 'room taken' }))).toBe(false);
  expect(uncertainAdmission(new ApiRequestError({ kind: 'http', status: 422, message: 'invalid' }))).toBe(false);
  expect(uncertainAdmission(new ApiRequestError({ kind: 'aborted', message: 'scope' }))).toBe(false);
  expect(uncertainAdmission(null)).toBe(false);
  expect(uncertainAdmission(new Error('x'))).toBe(false);
});
