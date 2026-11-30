import { expect, it } from 'vitest';
import {
  businessPolicyKeys,
  configurationEntrySchema,
  einvoiceConfigSchema,
  stayOvernightSchema,
  staySurchargeSchema,
} from '../model/configuration.schema';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import {
  configurationCatalogQueryOptions,
  configurationKeys,
  configurationListQueryOptions,
} from './configuration-query';

it('reads a single catalog object and a bare list, with isolated session/accommodation keys', async () => {
  const catalog = {
    key: 'task.sla',
    kind: 'BUSINESS_POLICY',
    defaultValue: { reminderMinutes: 5, escalationMinutes: 10 },
    defaultEnabled: null,
    entries: [
      {
        key: 'task.sla',
        kind: 'BUSINESS_POLICY',
        defaultValue: { reminderMinutes: 5, escalationMinutes: 10 },
        defaultEnabled: null,
      },
      {
        key: 'booking.hold',
        kind: 'BUSINESS_POLICY',
        defaultValue: { holdMinutes: 30 },
        defaultEnabled: null,
      },
    ],
  };
  const client = createHttpClient({
    baseUrl: 'https://test.invalid',
    fetcher: async (url) => Response.json(String(url).endsWith('catalog') ? catalog : []),
  });
  const cache = new QueryClient();
  expect(await cache.fetchQuery(configurationCatalogQueryOptions(client, 's', 'h', 'business-policies'))).toEqual(
    catalog,
  );
  expect(await cache.fetchQuery(configurationListQueryOptions(client, 's', 'h', 'business-policies'))).toEqual([]);
  expect(configurationKeys.list('s', 'h', 'business-policies')).not.toEqual(
    configurationKeys.list('other', 'h', 'business-policies'),
  );
  expect(configurationKeys.list('s', 'h', 'business-policies')).not.toEqual(
    configurationKeys.list('s', 'other', 'business-policies'),
  );
  cache.clear();
});

const entry = (key: string, value: unknown) => ({
  key,
  id: null,
  accommodationId: 'h',
  stored: false,
  source: 'DEFAULT',
  value,
  enabled: null,
  createdAt: null,
  updatedAt: null,
});
const defaults: Record<string, unknown> = {
  'task.sla': { reminderMinutes: 5, escalationMinutes: 10 },
  'task.processing_sla': { reminderMinutes: 30, escalationMinutes: 60 },
  'task.manager_alerts': { mode: 'ON_DUTY' },
  'task.housekeeping': { scheduled: false, intervalDays: 1, serviceAt: '10:00', inspectionRequired: false },
  'stay.check_in_out': { checkIn: '14:00', checkOut: '12:00' },
  'stay.overnight': { start: '22:00', end: '12:00' },
  'stay.surcharge': {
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
  },
  'booking.hold': { holdMinutes: 30 },
  'booking.deposit': { enabled: true, percent: 25 },
  'tax.vat': { enabled: false, percent: 8 },
  'finance.cash_shift_mode': { mode: 'OFF', businessDayClosesAt: '06:00' },
  'einvoice.config': {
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
  'guest.identity_retention': { purgeAfterCheckoutHours: 24, unusedDeclarationDays: 7 },
  'process.monitoring': { entries: [], revision: 0 },
};

it('parses every backend business policy default in catalog order and rejects a value under the wrong key', () => {
  expect(businessPolicyKeys).toEqual(Object.keys(defaults));
  const list = configurationEntrySchema
    .array()
    .parse(Object.entries(defaults).map(([key, value]) => entry(key, value)));
  expect(list.map((item) => item.key)).toEqual(businessPolicyKeys);
  expect(configurationEntrySchema.safeParse(entry('tax.vat', defaults['booking.hold'])).success).toBe(false);
  expect(configurationEntrySchema.safeParse(entry('stay.unknown', {})).success).toBe(false);
});

it('mirrors the backend cross-field and text rules', () => {
  expect(stayOvernightSchema.safeParse({ start: '20:00', end: '09:30' }).success).toBe(true);
  expect(stayOvernightSchema.safeParse({ start: '22:00', end: '22:00' }).success).toBe(false);
  expect(stayOvernightSchema.safeParse({ start: '08:00', end: '12:00' }).success).toBe(false);
  const surcharge = defaults['stay.surcharge'] as Record<string, unknown>;
  expect(staySurchargeSchema.safeParse({ ...surcharge, halfDayAfterHours: 6 }).success).toBe(false);
  expect(staySurchargeSchema.safeParse({ ...surcharge, extensionRequiredAfterHours: 5 }).success).toBe(false);
  const einvoice = defaults['einvoice.config'] as Record<string, unknown>;
  expect(einvoiceConfigSchema.safeParse({ ...einvoice, sellerTaxCode: '0101-ABC' }).success).toBe(false);
  expect(einvoiceConfigSchema.safeParse({ ...einvoice, sellerName: ' Hotel ' }).success).toBe(false);
  expect(einvoiceConfigSchema.safeParse({ ...einvoice, sellerEmail: 'no-at' }).success).toBe(false);
  const partial = { ...einvoice };
  delete partial.template;
  expect(einvoiceConfigSchema.safeParse(partial).success).toBe(false);
});
