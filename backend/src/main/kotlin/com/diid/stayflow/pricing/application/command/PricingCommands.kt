package com.diid.stayflow.pricing.application.command

import java.time.Instant
import java.time.LocalDate

data class PricingActor(
    val type: String,
    val id: String,
    val accommodationId: String?,
)

/** A PATCH field that was sent; a null [value] clears it. An absent field is a null `PricingChange`. */
data class PricingChange<out T>(
    val value: T,
)

data class UpdateRoomTypeRateCommand(
    val actor: PricingActor,
    val accommodationId: String,
    val roomTypeId: String,
    val priceDay: Long,
    val priceFirstHour: Long,
    val priceExtraHour: Long,
    val priceOvernight: Long,
)

data class CreateSeasonCommand(
    val actor: PricingActor,
    val accommodationId: String,
    val name: String,
    val roomTypeId: String?,
    val fromDate: LocalDate,
    val toDate: LocalDate,
    val deltaPct: Int,
    val isActive: Boolean = true,
)

data class UpdateSeasonCommand(
    val actor: PricingActor,
    val accommodationId: String,
    val seasonId: String,
    val name: String? = null,
    val roomTypeId: PricingChange<String?>? = null,
    val fromDate: LocalDate? = null,
    val toDate: LocalDate? = null,
    val deltaPct: Int? = null,
    val isActive: Boolean? = null,
)

data class DeleteSeasonCommand(
    val actor: PricingActor,
    val accommodationId: String,
    val seasonId: String,
)

/** [type] is `PERCENT` or `FIXED`; a null [code] generates `V<YY>-<NNNN>`. */
data class CreateVoucherCommand(
    val actor: PricingActor,
    val accommodationId: String,
    val code: String?,
    val type: String,
    val value: Long,
    val maxDiscount: Long = 0,
    val minSpend: Long = 0,
    val validFrom: Instant? = null,
    val validTo: Instant? = null,
    val quota: Int = 0,
    val isActive: Boolean = true,
)

/** The code is immutable because bookings keep it; deactivate instead of deleting. */
data class UpdateVoucherCommand(
    val actor: PricingActor,
    val accommodationId: String,
    val voucherId: String,
    val version: Long,
    val type: String? = null,
    val value: Long? = null,
    val maxDiscount: Long? = null,
    val minSpend: Long? = null,
    val validFrom: PricingChange<Instant?>? = null,
    val validTo: PricingChange<Instant?>? = null,
    val quota: Int? = null,
    val isActive: Boolean? = null,
)

/**
 * Booking redeems in its own transaction. Re-redeeming for the same booking re-prices its redemption without
 * counting it twice; a redemption the booking holds on another voucher is released first. [givenUp] is the room price
 * that left with this change, negative when a room came back.
 */
data class RedeemVoucherCommand(
    val accommodationId: String,
    val bookingId: String,
    val code: String,
    val subtotal: Long,
    val givenUp: Long = 0,
)

data class ReleaseVoucherCommand(
    val accommodationId: String,
    val bookingId: String,
)
