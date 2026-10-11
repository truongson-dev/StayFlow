package com.diid.stayflow.booking.domain.model

import java.time.Instant

/** Commercial stay facts alongside the existing room/access aggregate; a booking is optional provenance. */
data class ManagedReservation(
    override val id: String,
    override val accommodationId: String,
    override val bookingId: String?,
    override val roomId: String,
    override val roomTypeId: String,
    override val ratePlan: RatePlan,
    override val status: BookingRoomStatus,
    override val checkedInAt: Instant,
    override val checkedOutAt: Instant?,
    val baseAmount: Long,
    val roomTotal: Long,
    val pricedDates: List<PricedDate>,
    val updatedAt: Instant = checkedInAt,
    override val code: String,
    override val expiresAt: Instant,
) : AdmittedStay {
    override val price get() = StayPrice(ratePlan, baseAmount, roomTotal, pricedDates)

    fun priced(
        price: StayPrice,
        now: Instant,
    ) = copy(
        ratePlan = price.ratePlan,
        baseAmount = price.baseAmount,
        roomTotal = price.total,
        pricedDates = price.dates,
        updatedAt = now,
    )
}
