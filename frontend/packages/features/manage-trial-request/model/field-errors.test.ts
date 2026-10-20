import { describe, expect, it, vi } from 'vitest';
import { TRIAL_REQUEST_CANCEL_NOTE_MAX } from '@repo/entities/trial-request';
import { trialCancelFieldErrors, trialRangeFieldErrors } from './field-errors';

describe('trial request field errors', () => {
  it('needs a reason, and a description for OTHER within the limit', () => {
    expect(trialCancelFieldErrors({ reason: 'INVALID', note: '' })).toEqual({});
    expect(Object.keys(trialCancelFieldErrors({ reason: '', note: '' }))).toEqual(['reason']);
    expect(trialCancelFieldErrors({ reason: 'OTHER', note: '  ' }).note).toEqual({
      key: 'Nhập mô tả khi chọn Lý do khác.',
    });
    expect(
      trialCancelFieldErrors({ reason: 'OTHER', note: 'x'.repeat(TRIAL_REQUEST_CANCEL_NOTE_MAX + 1) }).note,
    ).toEqual({ key: 'Tối đa {0} ký tự.', values: [TRIAL_REQUEST_CANCEL_NOTE_MAX] });
  });

  it('places every schema refusal of the cancel on a field', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const drafts = [
      { reason: 'NOPE', note: '' },
      { reason: 'OTHER', note: '' },
      { reason: 'INVALID', note: 'x'.repeat(TRIAL_REQUEST_CANCEL_NOTE_MAX + 1) },
    ];
    for (const draft of drafts) expect(Object.keys(trialCancelFieldErrors(draft)).length).toBeGreaterThan(0);
    expect(trialCancelFieldErrors({ reason: 'NOPE', note: '' })).toEqual({ reason: { key: 'Chọn lý do hủy.' } });
    expect(trialCancelFieldErrors({ reason: 'OTHER', note: ' Lý do ' })).toEqual({});
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('needs both days of a custom range in order', () => {
    expect(trialRangeFieldErrors({ start: '2026-10-01', end: '2026-10-01' })).toEqual({});
    expect(trialRangeFieldErrors({ start: '2026-10-02', end: '2026-10-01' }).range).toBeDefined();
    expect(trialRangeFieldErrors({ start: '2026-10-01', end: null }).range).toBeDefined();
  });
});
