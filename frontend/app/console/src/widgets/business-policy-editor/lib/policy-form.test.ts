import { describe, expect, it } from 'vitest';
import { businessPolicyKeys } from '@repo/entities/configuration';
import { draftChanged, draftOf, policySections, valueOf, type PolicySection } from './policy-form';

const section = (key: PolicySection['key']) => policySections.find((item) => item.key === key)!;

describe('business policy form', () => {
  it('validates a bounded housekeeping schedule independently of inspection', () => {
    const policy = section('task.housekeeping');
    const draft = { scheduled: false, intervalDays: '1', serviceAt: '10:00', inspectionRequired: true };
    expect(valueOf(policy, draft)).toEqual({ ...draft, intervalDays: 1 });
    expect(valueOf(policy, { ...draft, intervalDays: '0' })).toBeNull();
    expect(valueOf(policy, { ...draft, intervalDays: '31' })).toBeNull();
    expect(valueOf(policy, { ...draft, serviceAt: '24:00' })).toBeNull();
  });

  it('covers every PMS policy key once, in catalog order, except those edited elsewhere', () => {
    // Thresholds of process steps are edited on the Operations page, next to the step they judge.
    expect(policySections.map((item) => item.key)).toEqual(
      businessPolicyKeys.filter((key) => key !== 'task.sla' && key !== 'process.monitoring'),
    );
  });

  it('validates processing deadlines independently of waiting SLA', () => {
    const processing = section('task.processing_sla');
    expect(valueOf(processing, { reminderMinutes: '30', escalationMinutes: '60' })).toEqual({
      reminderMinutes: 30,
      escalationMinutes: 60,
    });
    expect(valueOf(processing, { reminderMinutes: '60', escalationMinutes: '30' })).toBeNull();
    expect(valueOf(processing, { reminderMinutes: '30', escalationMinutes: '10081' })).toBeNull();
    expect(valueOf(processing, { reminderMinutes: '', escalationMinutes: '60' })).toBeNull();
  });

  it('keeps units beside the value, never inside the label', () => {
    const fields = policySections.flatMap((item) => item.fields);
    expect(fields.filter((field) => /\((VND|%|phút|giờ|ngày)/.test(field.label))).toEqual([]);
    expect(fields.filter((field) => field.kind === 'money').map((field) => field.name)).toEqual([
      'earlyCheckInPerHour',
      'lateCheckOutPerHour',
    ]);
    const units = Object.fromEntries(
      fields.flatMap((field) => (field.kind === 'number' ? [[field.name, field.unit]] : [])),
    );
    expect(units).toMatchObject({ graceMinutes: 'phút', halfDayAfterHours: 'giờ', halfDayPercent: '%', percent: '%' });
  });

  it('round-trips the backend defaults into the exact value shape', () => {
    const surcharge = {
      earlyCheckInPerHour: 100000,
      lateCheckOutPerHour: 100000,
      graceMinutes: 15,
      roundingBlockMinutes: 30,
      halfDayAfterHours: 3,
      fullDayAfterHours: 6,
      extensionRequiredAfterHours: 24,
      halfDayPercent: 50,
      fullDayPercent: 100,
      autoApplyToFolio: false,
    };
    const surchargeDraft = draftOf(section('stay.surcharge'), surcharge, 'vi-VN');
    // Money reads grouped by thousands, the way MoneyInput shows it; the other numbers stay plain digits.
    expect(surchargeDraft).toMatchObject({ earlyCheckInPerHour: '100.000', graceMinutes: '15' });
    expect(valueOf(section('stay.surcharge'), surchargeDraft)).toEqual(surcharge);
    expect(draftOf(section('stay.surcharge'), surcharge, 'en-US').lateCheckOutPerHour).toBe('100,000');
    expect(valueOf(section('stay.surcharge'), { ...surchargeDraft, lateCheckOutPerHour: '120.000' })).toMatchObject({
      lateCheckOutPerHour: 120000,
    });
    expect(valueOf(section('stay.surcharge'), { ...surchargeDraft, lateCheckOutPerHour: '' })).toBeNull();
    for (const deposit of [
      { enabled: true, percent: 25 },
      { enabled: false, percent: 25 },
    ])
      expect(valueOf(section('booking.deposit'), draftOf(section('booking.deposit'), deposit, 'vi-VN'))).toEqual(
        deposit,
      );
    const vat = { enabled: false, percent: 8 };
    expect(valueOf(section('tax.vat'), draftOf(section('tax.vat'), vat, 'vi-VN'))).toEqual(vat);
    const cash = section('finance.cash_shift_mode');
    const shift = { mode: 'DAILY', businessDayClosesAt: '06:00' };
    expect(valueOf(cash, draftOf(cash, shift, 'vi-VN'))).toEqual(shift);
    // The business day closes the next morning, before noon, as the backend requires.
    expect(valueOf(cash, { mode: 'DAILY', businessDayClosesAt: '12:00' })).toBeNull();
  });

  it('only exposes unused-declaration retention while preserving the deprecated wire setting', () => {
    const retention = section('guest.identity_retention');
    expect(retention.fields.map((field) => field.name)).toEqual(['unusedDeclarationDays']);
    const draft = draftOf(retention, { purgeAfterCheckoutHours: 24, unusedDeclarationDays: 7 }, 'vi-VN');
    expect(valueOf(retention, { ...draft, unusedDeclarationDays: '14' })).toEqual({
      purgeAfterCheckoutHours: 24,
      unusedDeclarationDays: 14,
    });
  });

  it('trims text, sends an empty provider as null and rejects what the backend rejects', () => {
    const einvoice = section('einvoice.config');
    const draft = draftOf(
      einvoice,
      {
        issueMode: 'MANUAL_DRAFT',
        provider: null,
        providerMode: 'SANDBOX',
        sellerName: '',
        sellerTaxCode: '',
        sellerAddress: '',
        sellerPhone: '',
        sellerEmail: '',
        sellerBankAccount: '',
        sellerBankName: '',
        serial: '',
        template: '',
      },
      'vi-VN',
    );
    expect(draft.provider).toBe('');
    expect(valueOf(einvoice, { ...draft, sellerName: '  StayFlow Hotel ' })).toMatchObject({
      provider: null,
      sellerName: 'StayFlow Hotel',
    });
    expect(valueOf(einvoice, { ...draft, sellerEmail: 'not-an-email' })).toBeNull();
    const hold = section('booking.hold');
    expect(valueOf(hold, { holdMinutes: '1.5' })).toBeNull();
    expect(valueOf(hold, { holdMinutes: '' })).toBeNull();
    expect(valueOf(hold, { holdMinutes: '45' })).toEqual({ holdMinutes: 45 });
    const stay = section('stay.check_in_out');
    expect(valueOf(stay, { checkIn: '14:00', checkOut: '24:00' })).toBeNull();
    const overnight = section('stay.overnight');
    expect(valueOf(overnight, draftOf(overnight, { start: '22:00', end: '12:00' }, 'vi-VN'))).toEqual({
      start: '22:00',
      end: '12:00',
    });
    expect(valueOf(overnight, { start: '08:00', end: '12:00' })).toBeNull();
    const surcharge = section('stay.surcharge');
    const tiers = draftOf(
      surcharge,
      {
        earlyCheckInPerHour: 0,
        lateCheckOutPerHour: 0,
        graceMinutes: 0,
        roundingBlockMinutes: 30,
        halfDayAfterHours: 6,
        fullDayAfterHours: 6,
        extensionRequiredAfterHours: 24,
        halfDayPercent: 50,
        fullDayPercent: 100,
        autoApplyToFolio: true,
      },
      'vi-VN',
    );
    expect(valueOf(surcharge, tiers)).toBeNull();
  });

  it('tells an edited section from one that still holds its stored value', () => {
    const vat = section('tax.vat');
    const baseline = draftOf(vat, { enabled: true, percent: 8 }, 'vi-VN');
    expect(draftChanged(vat, { ...baseline }, baseline)).toBe(false);
    // Surrounding spaces are not a change; the saved value trims them.
    expect(draftChanged(vat, { ...baseline, percent: ' 8 ' }, baseline)).toBe(false);
    expect(draftChanged(vat, { ...baseline, percent: '10' }, baseline)).toBe(true);
    expect(draftChanged(vat, { ...baseline, enabled: false }, baseline)).toBe(true);
    const surcharge = section('stay.surcharge');
    const stored = draftOf(surcharge, { earlyCheckInPerHour: 100000, lateCheckOutPerHour: 50000 }, 'vi-VN');
    const english = draftOf(surcharge, { earlyCheckInPerHour: 100000, lateCheckOutPerHour: 50000 }, 'en-US');
    // The same amount grouped for another language is not an edit; another amount is.
    expect(draftChanged(surcharge, stored, english)).toBe(false);
    expect(draftChanged(surcharge, { ...stored, lateCheckOutPerHour: '60.000' }, english)).toBe(true);
  });
});
