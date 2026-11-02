import { describe, expect, it } from 'vitest';
import {
  invalidTrialRequestFields,
  trialRequestDraft,
  trialRequestFormMessage,
  type TrialRequestPort,
} from './use-trial-request-form';

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.append(name, value);
  return data;
};
const valid = { fullname: ' Nguyễn Văn A ', phone: '0901234567', email: 'a@example.test', need: 'Dùng thử 10 phòng' };
const copy = {
  submitting: 'sending',
  successTitle: 'got it',
  error: 'failed',
  validation: 'fill in',
  captcha: 'tick',
  unavailable: 'email us',
  duplicate: 'check your mailbox',
};

describe('trial request form', () => {
  it('reads the website field names into untrimmed API fields', () => {
    expect(trialRequestDraft(form({ ...valid, note: ' xem demo ' }))).toEqual({
      fullName: ' Nguyễn Văn A ',
      phone: '0901234567',
      email: 'a@example.test',
      need: 'Dùng thử 10 phòng',
      note: ' xem demo ',
    });
    expect(trialRequestDraft(form({}))).toEqual({ fullName: '', phone: '', email: '', need: '', note: '' });
  });
  it('names rejected fields by their website name so the form can highlight them', () => {
    const port: TrialRequestPort = {
      invalidFields: () => ['fullName', 'email', 'note'],
      submit: async () => undefined,
      failure: () => 'request',
    };
    expect(invalidTrialRequestFields(port, trialRequestDraft(form(valid)))).toEqual(['fullname', 'email', 'note']);
  });
  it('raises a toast for every state, warning for fixable input, error for failed requests and info for a duplicate', () => {
    expect(trialRequestFormMessage({ kind: 'idle' }, copy)).toBeNull();
    expect(trialRequestFormMessage({ kind: 'submitting' }, copy)).toEqual({ tone: 'info', text: 'sending' });
    expect(trialRequestFormMessage({ kind: 'success' }, copy)).toEqual({ tone: 'success', text: 'got it' });
    expect(trialRequestFormMessage({ kind: 'error', reason: 'validation', fields: ['need'] }, copy)).toEqual({
      tone: 'warning',
      text: 'fill in',
    });
    expect(trialRequestFormMessage({ kind: 'error', reason: 'captcha' }, copy)).toEqual({
      tone: 'warning',
      text: 'tick',
    });
    expect(trialRequestFormMessage({ kind: 'error', reason: 'request' }, copy)).toEqual({
      tone: 'error',
      text: 'failed',
    });
    expect(trialRequestFormMessage({ kind: 'error', reason: 'unavailable' }, copy)).toEqual({
      tone: 'error',
      text: 'email us',
    });
    expect(trialRequestFormMessage({ kind: 'error', reason: 'duplicate' }, copy)).toEqual({
      tone: 'info',
      text: 'check your mailbox',
    });
  });
});
