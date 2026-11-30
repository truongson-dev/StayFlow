import { expect, it } from 'vitest';
import {
  clockTime,
  nonBlankText,
  passwordLengthRange,
  positiveNumber,
  retryAfterSeconds,
  toMegabytes,
  uploadLimitMegabytes,
} from './error-params';

it('reads a positive number and drops zero, negative and non-number values', () => {
  expect(positiveNumber(3)).toBe(3);
  expect([positiveNumber(0), positiveNumber(-1), positiveNumber('3'), positiveNumber(undefined)]).toEqual([
    null,
    null,
    null,
    null,
  ]);
});

it('reads a text with content and drops a blank or non-text value', () => {
  expect(nonBlankText(' An ')).toBe(' An ');
  expect([nonBlankText('  '), nonBlankText(''), nonBlankText(5)]).toEqual([null, null, null]);
});

it('reads only an HH:mm clock time', () => {
  expect(clockTime('14:00')).toBe('14:00');
  expect([clockTime('2pm'), clockTime('1400'), clockTime('14:00:00'), clockTime(1400)]).toEqual([
    null,
    null,
    null,
    null,
  ]);
});

it('shows bytes as megabytes with one decimal only when needed', () => {
  expect(toMegabytes(25 * 1024 * 1024)).toBe(25);
  expect(toMegabytes(1.5 * 1024 * 1024)).toBe(1.5);
  expect(toMegabytes(1)).toBe(0);
});

it('reads the upload limit, keeping a limit that rounds to zero', () => {
  expect(uploadLimitMegabytes({ maxBytes: 10 * 1024 * 1024 })).toBe(10);
  expect(uploadLimitMegabytes({ maxBytes: 1 })).toBe(0);
  expect(uploadLimitMegabytes({ maxBytes: 0 })).toBeNull();
  expect(uploadLimitMegabytes({})).toBeNull();
});

it('reads the retry delay and the password length range only when complete', () => {
  expect(retryAfterSeconds({ retryAfterSeconds: 30 })).toBe(30);
  expect(retryAfterSeconds({ retryAfterSeconds: 0 })).toBeNull();
  expect(passwordLengthRange({ min: 8, max: 64 })).toEqual({ min: 8, max: 64 });
  expect(passwordLengthRange({ min: 8 })).toBeNull();
  expect(passwordLengthRange({ max: 64 })).toBeNull();
});
