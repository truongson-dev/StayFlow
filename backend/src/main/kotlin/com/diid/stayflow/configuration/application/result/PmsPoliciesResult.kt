package com.diid.stayflow.configuration.application.result

import java.time.LocalTime

/** Effective PMS business policies of one accommodation; absent rows resolve to catalog defaults. */
data class PmsPoliciesResult(
    val stayCheckInOut: StayCheckInOutPolicy,
    val stayOvernight: StayOvernightPolicy,
    val staySurcharge: StaySurchargePolicy,
    val bookingHold: BookingHoldPolicy,
    val bookingDeposit: BookingDepositPolicy,
    val vat: VatPolicy,
    val cashShiftMode: CashShiftModePolicy,
    val einvoiceConfig: EinvoiceConfigPolicy,
    val identityRetention: IdentityRetentionPolicy,
)

data class StayCheckInOutPolicy(
    val checkIn: LocalTime,
    val checkOut: LocalTime,
)

/** OVERNIGHT sells one night from [start] to [end] the next day; [end] is before [start]. */
data class StayOvernightPolicy(
    val start: LocalTime,
    val end: LocalTime,
)

/** Money is VND per hour. */
data class StaySurchargePolicy(
    val earlyCheckInPerHour: Long,
    val lateCheckOutPerHour: Long,
    val graceMinutes: Int,
    val roundingBlockMinutes: Int,
    val halfDayAfterHours: Int,
    val fullDayAfterHours: Int,
    val extensionRequiredAfterHours: Int,
    val halfDayPercent: Int,
    val fullDayPercent: Int,
    val autoApplyToFolio: Boolean,
)

data class BookingHoldPolicy(
    val holdMinutes: Int,
)

data class BookingDepositPolicy(
    val enabled: Boolean,
    val percent: Int,
)

data class VatPolicy(
    val enabled: Boolean,
    val percent: Int,
)

/** [mode] `OFF`, `DAILY` or `HANDOVER`; a business date's cash day closes at [businessDayClosesAt] the next morning. */
data class CashShiftModePolicy(
    val mode: String,
    val businessDayClosesAt: LocalTime,
)

/** issueMode `MANUAL_DRAFT`/`PROVIDER_API`; provider null or `MISA`; providerMode `SANDBOX`/`PRODUCTION`. */
data class EinvoiceConfigPolicy(
    val issueMode: String,
    val provider: String?,
    val providerMode: String,
    val sellerName: String,
    val sellerTaxCode: String,
    val sellerAddress: String,
    val sellerPhone: String,
    val sellerEmail: String,
    val sellerBankAccount: String,
    val sellerBankName: String,
    val serial: String,
    val template: String,
)

data class IdentityRetentionPolicy(
    val purgeAfterCheckoutHours: Int,
    val unusedDeclarationDays: Int,
)
