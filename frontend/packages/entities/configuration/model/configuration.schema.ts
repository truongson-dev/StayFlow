import { z } from 'zod';

// ConfigurationKind, BusinessPolicyKey and the *Value classes are the backend authority for these keys/limits.
const MAX_MONEY = 100_000_000;
const MAX_MINUTES_IN_DAY = 1_440;
const MAX_STAY_HOURS = 720;
const int = (min: number, max: number) => z.number().int().min(min).max(max);
// Backend trims and caps seller text; the client sends it already trimmed so the stored value matches the form.
const text = (max: number) =>
  z
    .string()
    .max(max)
    .refine((value) => value === value.trim(), 'Must be trimmed');

export const taskSlaSchema = z
  .strictObject({
    reminderMinutes: z.number().int().positive().max(2147483647),
    escalationMinutes: z.number().int().positive().max(2147483647),
  })
  .refine((value) => value.reminderMinutes < value.escalationMinutes, {
    message: 'Reminder must precede escalation',
    path: ['escalationMinutes'],
  });
export type TaskSla = z.infer<typeof taskSlaSchema>;

const taskProcessingSlaSchema = z
  .strictObject({ reminderMinutes: int(1, 10_079), escalationMinutes: int(2, 10_080) })
  .refine((value) => value.reminderMinutes < value.escalationMinutes, {
    message: 'Reminder must precede escalation',
    path: ['escalationMinutes'],
  });

const clock = z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/);
export const stayCheckInOutSchema = z.strictObject({ checkIn: clock, checkOut: clock });
export type StayCheckInOut = z.infer<typeof stayCheckInOutSchema>;

// The hours an OVERNIGHT stay may fall in (contract 02 §2): from `start` one evening to `end` the next day.
export const stayOvernightSchema = z
  .strictObject({ start: clock, end: clock })
  .refine((value) => value.end < value.start, { message: 'End must come before start the next day', path: ['end'] });
export type StayOvernight = z.infer<typeof stayOvernightSchema>;

export const staySurchargeSchema = z
  .strictObject({
    earlyCheckInPerHour: int(0, MAX_MONEY),
    lateCheckOutPerHour: int(0, MAX_MONEY),
    graceMinutes: int(0, MAX_MINUTES_IN_DAY),
    roundingBlockMinutes: int(1, MAX_MINUTES_IN_DAY),
    halfDayAfterHours: int(1, MAX_STAY_HOURS),
    fullDayAfterHours: int(1, MAX_STAY_HOURS),
    extensionRequiredAfterHours: int(1, MAX_STAY_HOURS),
    halfDayPercent: int(0, 100),
    fullDayPercent: int(0, 100),
    autoApplyToFolio: z.boolean(),
  })
  .refine((value) => value.halfDayAfterHours < value.fullDayAfterHours, {
    message: 'Half day must start before full day',
    path: ['fullDayAfterHours'],
  })
  .refine((value) => value.fullDayAfterHours <= value.extensionRequiredAfterHours, {
    message: 'Full day must not start after the extension threshold',
    path: ['extensionRequiredAfterHours'],
  });
export type StaySurcharge = z.infer<typeof staySurchargeSchema>;

// A guest who never arrives is a no-show at the business day close of `finance.cash_shift_mode`, not after a delay.
export const bookingHoldSchema = z.strictObject({ holdMinutes: int(1, MAX_MINUTES_IN_DAY) });
export type BookingHold = z.infer<typeof bookingHoldSchema>;

// The deposit the desk asks for, as a percent of each room's room price. A suggestion: it never blocks a check-in.
// Off hides only the suggestion and the booking form's deposit section; money can still be taken early elsewhere.
export const bookingDepositSchema = z.strictObject({ enabled: z.boolean(), percent: int(0, 100) });
export type BookingDeposit = z.infer<typeof bookingDepositSchema>;

// VN legal rates (0, 5, 8, 10) are a subset; the backend accepts any integer percent.
export const vatSchema = z.strictObject({ enabled: z.boolean(), percent: int(0, 100) });
export type Vat = z.infer<typeof vatSchema>;

export const cashShiftModes = ['OFF', 'DAILY', 'HANDOVER'] as const;
/**
 * `businessDayClosesAt` is the time of the next morning (00:00-11:59) at which the business day closes: an open
 * shift turns overdue only after it, so night staff keep working past midnight, and arrivals of that day still not
 * checked in become no-shows.
 */
export const cashShiftModeSchema = z.strictObject({
  mode: z.enum(cashShiftModes),
  businessDayClosesAt: z.string().regex(/^(0[0-9]|1[01]):[0-5][0-9]$/),
});
export type CashShiftModePolicy = z.infer<typeof cashShiftModeSchema>;

export const einvoiceIssueModes = ['MANUAL_DRAFT', 'PROVIDER_API'] as const;
export const einvoiceProviders = ['MISA'] as const;
export const einvoiceProviderModes = ['SANDBOX', 'PRODUCTION'] as const;
// Empty text means "not configured yet"; every field is always sent (the backend rejects a partial shape).
export const einvoiceConfigSchema = z.strictObject({
  issueMode: z.enum(einvoiceIssueModes),
  provider: z.enum(einvoiceProviders).nullable(),
  providerMode: z.enum(einvoiceProviderModes),
  sellerName: text(400),
  sellerTaxCode: text(14).regex(/^[0-9-]*$/),
  sellerAddress: text(500),
  sellerPhone: text(20).regex(/^[0-9+() .-]*$/),
  sellerEmail: text(254).refine((value) => value === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), 'Invalid email'),
  sellerBankAccount: text(50),
  sellerBankName: text(200),
  serial: text(20),
  template: text(20),
});
export type EinvoiceConfig = z.infer<typeof einvoiceConfigSchema>;

export const identityRetentionSchema = z.strictObject({
  purgeAfterCheckoutHours: int(1, MAX_STAY_HOURS),
  unusedDeclarationDays: int(1, 365),
});
export type IdentityRetention = z.infer<typeof identityRetentionSchema>;

export const processMonitoringThresholdSchema = z.strictObject({
  processId: text(500).min(1),
  processVersion: int(1, 2147483647),
  elementId: text(500).min(1),
  metricType: z.enum(['WAITING', 'PROCESSING']),
  thresholdSeconds: int(1, 2147483647),
});
export const processMonitoringSchema = z
  .strictObject({ entries: processMonitoringThresholdSchema.array().max(1000), revision: int(0, 2147483647) })
  .refine(
    (value) =>
      new Set(
        value.entries.map((entry) =>
          JSON.stringify([entry.processId, entry.processVersion, entry.elementId, entry.metricType]),
        ),
      ).size === value.entries.length,
    'Duplicate process step threshold',
  );
export type ProcessMonitoringThreshold = z.infer<typeof processMonitoringThresholdSchema>;
export type ProcessMonitoringPolicy = z.infer<typeof processMonitoringSchema>;

/** Business policy keys in the backend catalog order; `task.sla` stays first as the collection's primary entry. */
export const businessPolicyValueSchemas = {
  'task.sla': taskSlaSchema,
  'task.processing_sla': taskProcessingSlaSchema,
  'task.manager_alerts': z.strictObject({ mode: z.enum(['ON_DUTY', 'ALL_ACTIVE_MANAGERS']) }),
  'task.housekeeping': z.strictObject({
    scheduled: z.boolean(),
    intervalDays: int(1, 30),
    serviceAt: clock,
    inspectionRequired: z.boolean(),
  }),
  'stay.check_in_out': stayCheckInOutSchema,
  'stay.overnight': stayOvernightSchema,
  'stay.surcharge': staySurchargeSchema,
  'booking.hold': bookingHoldSchema,
  'booking.deposit': bookingDepositSchema,
  'tax.vat': vatSchema,
  'finance.cash_shift_mode': cashShiftModeSchema,
  'einvoice.config': einvoiceConfigSchema,
  'guest.identity_retention': identityRetentionSchema,
  'process.monitoring': processMonitoringSchema,
} as const;
export type BusinessPolicyKey = keyof typeof businessPolicyValueSchemas;
export type BusinessPolicyValue<K extends BusinessPolicyKey = BusinessPolicyKey> = z.infer<
  (typeof businessPolicyValueSchemas)[K]
>;
export const businessPolicyKeys = Object.keys(businessPolicyValueSchemas) as BusinessPolicyKey[];
export const businessPolicyKeySchema = z.enum(businessPolicyKeys as [BusinessPolicyKey, ...BusinessPolicyKey[]]);
export const systemFlagKeySchema = z.enum(['task.sla.reminder_enabled']);
export type SystemFlagKey = z.infer<typeof systemFlagKeySchema>;

export const configurationCollectionSchema = z.enum(['business-policies', 'system-flags']);
export type ConfigurationCollection = z.infer<typeof configurationCollectionSchema>;
export const configurationKeySchema = z.enum([...businessPolicyKeySchema.options, ...systemFlagKeySchema.options]);
export type ConfigurationKey = z.infer<typeof configurationKeySchema>;

const entryFields = {
  id: z.string().nullable(),
  accommodationId: z.string(),
  stored: z.boolean(),
  source: z.enum(['STORED', 'DEFAULT']),
  enabled: z.boolean().nullable(),
  createdAt: z.iso.datetime({ offset: true }).nullable(),
  updatedAt: z.iso.datetime({ offset: true }).nullable(),
};
const businessEntry = <K extends BusinessPolicyKey, S extends z.ZodType>(key: K, value: S) =>
  z.object({ ...entryFields, key: z.literal(key), value: z.nullable(value) });
const systemFlagEntry = z.object({ ...entryFields, key: systemFlagKeySchema, value: z.null() });
// Each entry's value is parsed with its own key's schema, so a list of mixed policies stays typed.
export const configurationEntrySchema = z.discriminatedUnion('key', [
  businessEntry('task.sla', businessPolicyValueSchemas['task.sla']),
  businessEntry('task.processing_sla', businessPolicyValueSchemas['task.processing_sla']),
  businessEntry('task.manager_alerts', businessPolicyValueSchemas['task.manager_alerts']),
  businessEntry('task.housekeeping', businessPolicyValueSchemas['task.housekeeping']),
  businessEntry('stay.check_in_out', businessPolicyValueSchemas['stay.check_in_out']),
  businessEntry('stay.overnight', businessPolicyValueSchemas['stay.overnight']),
  businessEntry('stay.surcharge', businessPolicyValueSchemas['stay.surcharge']),
  businessEntry('booking.hold', businessPolicyValueSchemas['booking.hold']),
  businessEntry('booking.deposit', businessPolicyValueSchemas['booking.deposit']),
  businessEntry('tax.vat', businessPolicyValueSchemas['tax.vat']),
  businessEntry('finance.cash_shift_mode', businessPolicyValueSchemas['finance.cash_shift_mode']),
  businessEntry('einvoice.config', businessPolicyValueSchemas['einvoice.config']),
  businessEntry('guest.identity_retention', businessPolicyValueSchemas['guest.identity_retention']),
  businessEntry('process.monitoring', businessPolicyValueSchemas['process.monitoring']),
  systemFlagEntry,
]);
export type ConfigurationEntry = z.infer<typeof configurationEntrySchema>;
export type ConfigurationEntryOf<K extends ConfigurationKey> = Extract<ConfigurationEntry, { key: K }>;

const catalogFields = {
  kind: z.enum(['BUSINESS_POLICY', 'SYSTEM_FLAG']),
  defaultEnabled: z.boolean().nullable(),
};
const businessCatalogEntry = <K extends BusinessPolicyKey, S extends z.ZodType>(key: K, value: S) =>
  z.object({ ...catalogFields, key: z.literal(key), defaultValue: z.nullable(value) });
export const configurationCatalogEntrySchema = z.discriminatedUnion('key', [
  businessCatalogEntry('task.sla', businessPolicyValueSchemas['task.sla']),
  businessCatalogEntry('task.processing_sla', businessPolicyValueSchemas['task.processing_sla']),
  businessCatalogEntry('task.manager_alerts', businessPolicyValueSchemas['task.manager_alerts']),
  businessCatalogEntry('task.housekeeping', businessPolicyValueSchemas['task.housekeeping']),
  businessCatalogEntry('stay.check_in_out', businessPolicyValueSchemas['stay.check_in_out']),
  businessCatalogEntry('stay.overnight', businessPolicyValueSchemas['stay.overnight']),
  businessCatalogEntry('stay.surcharge', businessPolicyValueSchemas['stay.surcharge']),
  businessCatalogEntry('booking.hold', businessPolicyValueSchemas['booking.hold']),
  businessCatalogEntry('booking.deposit', businessPolicyValueSchemas['booking.deposit']),
  businessCatalogEntry('tax.vat', businessPolicyValueSchemas['tax.vat']),
  businessCatalogEntry('finance.cash_shift_mode', businessPolicyValueSchemas['finance.cash_shift_mode']),
  businessCatalogEntry('einvoice.config', businessPolicyValueSchemas['einvoice.config']),
  businessCatalogEntry('guest.identity_retention', businessPolicyValueSchemas['guest.identity_retention']),
  businessCatalogEntry('process.monitoring', businessPolicyValueSchemas['process.monitoring']),
  z.object({ ...catalogFields, key: systemFlagKeySchema, defaultValue: z.null() }),
]);
export type ConfigurationCatalogEntry = z.infer<typeof configurationCatalogEntrySchema>;
// Top-level fields describe the collection's primary key; `entries` lists every supported key in catalog order.
export const configurationCatalogSchema = z.object({
  key: configurationKeySchema,
  kind: z.enum(['BUSINESS_POLICY', 'SYSTEM_FLAG']),
  defaultValue: z.record(z.string(), z.unknown()).nullable(),
  defaultEnabled: z.boolean().nullable(),
  entries: z.array(configurationCatalogEntrySchema),
});
export type ConfigurationCatalog = z.infer<typeof configurationCatalogSchema>;
