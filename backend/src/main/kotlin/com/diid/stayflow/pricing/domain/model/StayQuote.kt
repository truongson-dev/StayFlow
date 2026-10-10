package com.diid.stayflow.pricing.domain.model

import com.diid.stayflow.pricing.domain.exception.invalid
import com.diid.stayflow.pricing.domain.service.PricingArithmetic
import java.time.Instant
import java.time.LocalDate

enum class RatePlan { HOUR, DAY, OVERNIGHT }

/**
 * One sold room of a stay; a null plan lets the engine pick HOUR (up to 6 hours) or DAY. [pricedUntil] is the
 * check-out an in-house room was already priced to: the quote then covers only what the stay adds after it.
 */
data class StayRoom(
    val roomTypeId: String,
    val ratePlan: RatePlan?,
    val pricedUntil: Instant? = null,
) {
    init {
        if (roomTypeId.isBlank()) invalid("roomTypeId is required", "roomTypeId")
    }
}

/** One business date of a room's charge: [amount] is that date's price with its [seasonPct] applied. */
data class PricedDate(
    val date: LocalDate,
    val seasonPct: Int,
    val amount: Long,
)

/**
 * Priced room: [hours] is set for HOUR, [nights] for DAY (business dates) and OVERNIGHT (always 1); the other is 0.
 * [dates] lists every business date charged and [roomTotal] is the sum of their amounts, before any voucher.
 * [seasonPct] is the percentage every date shares or, when they differ, the effective uplift of [roomTotal] over
 * [baseAmount].
 */
data class RoomQuote(
    val roomTypeId: String,
    val ratePlan: RatePlan,
    val nights: Long,
    val hours: Long,
    val baseAmount: Long,
    val seasonPct: Int,
    val roomTotal: Long,
    val dates: List<PricedDate>,
)

/** Prices are before VAT; [vatPercent] is the rate the folio will add on top of them. */
data class StayQuote(
    val rooms: List<RoomQuote>,
    val subtotal: Long,
    val discount: Long = 0,
    val voucherCode: String? = null,
    val vatPercent: Int = 0,
) {
    init {
        require(discount in 0..subtotal) { "Discount must stay within the subtotal" }
        require(vatPercent in 0..100) { "VAT percent must be 0-100" }
    }

    /** A multi-room booking reports the longest room. */
    val nights: Long get() = rooms.maxOf { it.nights }
    val hours: Long get() = rooms.maxOf { it.hours }
    val total: Long get() = subtotal - discount

    /** VAT as the folio charges it: each room line and the discount line are rounded on their own. */
    val vat: Long get() =
        rooms.fold(0L) { sum, room -> PricingArithmetic.plus(sum, vatOf(room.roomTotal)) } - vatOf(discount)

    private fun vatOf(amount: Long) = PricingArithmetic.roundHalfUp(PricingArithmetic.times(amount, vatPercent.toLong()), 100)

    fun discounted(
        code: String,
        amount: Long,
    ) = copy(discount = amount, voucherCode = code)
}
