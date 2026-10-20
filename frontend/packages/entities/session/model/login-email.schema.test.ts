import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { isLoginEmail, loginEmailSchema, loginEmailSchemaForEdit } from './login-email.schema';

// The table the Kotlin tests of Staff, Agency and Authentication run too, so the four copies of the rule agree.
const casesFile = fileURLToPath(
  new URL('../../../../../backend/src/test/resources/login-email-cases.txt', import.meta.url),
);
const cases = readFileSync(casesFile, 'utf8')
  .split('\n')
  .filter((line) => line.trim() !== '' && !line.startsWith('#'))
  .map((line) => ({ accepted: line.startsWith('ok\t'), email: line.slice(line.indexOf('\t') + 1) }));

describe('sign-in email rule', () => {
  it('reads both kinds of case from the shared table', () => {
    expect(cases.filter((c) => c.accepted).length).toBeGreaterThan(10);
    expect(cases.filter((c) => !c.accepted).length).toBeGreaterThan(10);
  });

  it.each(cases.filter((c) => c.accepted))('accepts $email', ({ email }) => {
    expect(isLoginEmail(email)).toBe(true);
    expect(loginEmailSchema.safeParse(email).success).toBe(true);
  });

  it.each(cases.filter((c) => !c.accepted))('refuses $email', ({ email }) => {
    expect(isLoginEmail(email)).toBe(false);
    expect(loginEmailSchema.safeParse(email).success).toBe(false);
  });

  it('judges the trimmed, lower-cased address like the backend, and keeps the trimmed value', () => {
    expect(loginEmailSchema.parse('  Ten@CongTy.VN ')).toBe('Ten@CongTy.VN');
    expect(loginEmailSchema.safeParse('  Ten@CongTy.C0M ').success).toBe(false);
    expect(loginEmailSchema.safeParse('ten@example.XN--P1AI').success).toBe(true);
  });

  it('names an empty, an over-long and a malformed address by different issues', () => {
    const codes = (value: string) => loginEmailSchema.safeParse(value).error?.issues.map((issue) => issue.code);
    expect(codes('')?.[0]).toBe('too_small');
    expect(codes(`${'a'.repeat(250)}@x.vn`)?.[0]).toBe('too_big');
    expect(codes('ten@congty.123')).toEqual(['custom']);
  });
});

it('allows only the unchanged normalized legacy email on edit', () => {
  const edit = loginEmailSchemaForEdit('legacy@hotel.123');
  expect(edit.safeParse('  LEGACY@HOTEL.123 ').success).toBe(true);
  expect(edit.safeParse('other@hotel.123').success).toBe(false);
  expect(edit.safeParse('new@hotel.vn').success).toBe(true);
  expect(loginEmailSchema.safeParse('legacy@hotel.123').success).toBe(false);
});
