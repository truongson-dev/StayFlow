package com.diid.stayflow.pricing.application.result

import java.time.Instant
import java.time.LocalDate

enum class PricingOperationFailureKind {
    INVALID_INPUT,
    UNAUTHENTICATED,
    FORBIDDEN,
    NOT_FOUND,
    CONFLICT,
    UNAVAILABLE,
}

/** Public failure contract of every pricing use case; [code] is the stable `PRICING_*` client code. */
class PricingOperationException(
    val code: String,
    val kind: PricingOperationFailureKind,
    message: String,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(message)

data class PricingPage<T>(
    val items: List<T>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
)

data class RoomRateResult(
    val priceDay: Long,
    val priceFirstHour: Long,
    val priceExtraHour: Long,
    val priceOvernight: Long,
    val updatedAt: Instant,
)

/** Every room type of the accommodation; [rate] is null while the type cannot be sold. */
data class RoomTypeRateResult(
    val roomTypeId: String,
    val roomTypeCode: String,
    val roomTypeName: String,
    val roomTypeActive: Boolean,
    val rate: RoomRateResult?,
)

data class SeasonResult(
    val id: String,
    val name: String,
    val roomTypeId: String?,
    val fromDate: LocalDate,
    val toDate: LocalDate,
    val deltaPct: Int,
    val isActive: Boolean,
    val createdAt: Instant,
    val updatedAt: Instant,
)

data class VoucherResult(
    val id: String,
    val code: String,
    val type: String,
    val value: Long,
    val maxDiscount: Long,
    val minSpend: Long,
    val validFrom: Instant?,
    val validTo: Instant?,
    val quota: Int,
    val usedCount: Int,
    val isActive: Boolean,
    val version: Long,
    val createdAt: Instant,
    val updatedAt: Instant,
)

/** One business date of a room's charge, its seasons applied. */
data class PricedDateResult(
    val date: LocalDate,
    val seasonPct: Int,
    val amount: Long,
)

/**
 * [hours] is set for HOUR, [nights] for DAY and OVERNIGHT; the other is 0. [dates] sum to [roomTotal]; [seasonPct] is
 * the percentage they share or, when they differ, the effective uplift of [roomTotal] over [baseAmount].
 */
data class RoomQuoteResult(
    val roomTypeId: String,
    val ratePlan: String,
    val nights: Long,
    val hours: Long,
    val baseAmount: Long,
    val seasonPct: Int,
    val roomTotal: Long,
    val dates: List<PricedDateResult>,
)

/**
 * VND before VAT; [vat] is what the folio adds at [vatPercent] and [totalWithVat] what the guest pays. [nights] and
 * [hours] are the longest room's.
 */
data class StayQuoteResult(
    val rooms: List<RoomQuoteResult>,
    val nights: Long,
    val hours: Long,
    val subtotal: Long,
    val discount: Long,
    val total: Long,
    val voucherCode: String?,
    val vatPercent: Int,
    val vat: Long,
    val totalWithVat: Long,
)

data class VoucherRedemptionResult(
    val voucherId: String,
    val code: String,
    val discount: Long,
    val usedCount: Int,
)

data class VoucherReleaseResult(
    val released: Boolean,
    val code: String?,
)

/**
 * [tier] is NONE, HOURLY, HALF_DAY or FULL_DAY; [earlyMinutes] counts started minutes before [scheduledCheckIn], the
 * time the surcharge runs from. [amount] never exceeds [dailyRate], the cap when it was needed: the arrival night, or
 * for an HOUR package the package price (B85).
 */
data class EarlyCheckInQuoteResult(
    val tier: String,
    val scheduledCheckIn: Instant,
    val earlyMinutes: Long,
    val billedMinutes: Long,
    val amount: Long,
    val dailyRate: Long?,
    val autoApplyToFolio: Boolean,
)

/**
 * [tier] is NONE, HOURLY, OVERNIGHT, HALF_DAY or FULL_DAY. [scheduledCheckOut] is the check-out time the lateness counts
 * from. A stay left on a whole day or more owes [overdueNights] whole nights from it (the caller prices them by their
 * dates): a DAY or OVERNIGHT stay once late by the extension threshold, an HOUR stay at every 24 hours; [lateMinutes],
 * the tier and [amount] then describe only the rest, counted from [scheduledCheckOut] plus those nights. For a DAY or
 * OVERNIGHT stay [dailyRate] is the one-day DAY price of every room from where the tiers count, with seasons and
 * without voucher, only computed for the day tiers; for an HOUR stay (late cascade) it is the day price of the date
 * the rest counts from.
 */
data class LateCheckOutQuoteResult(
    val tier: String,
    val lateMinutes: Long,
    val billedMinutes: Long,
    val amount: Long,
    val dailyRate: Long?,
    val autoApplyToFolio: Boolean,
    val scheduledCheckOut: Instant,
    val overdueNights: Int = 0,
)
