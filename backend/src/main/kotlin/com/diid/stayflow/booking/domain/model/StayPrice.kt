package com.diid.stayflow.booking.domain.model

import java.time.LocalDate

/** The same immutable nightly price snapshot is used for booked arrivals and direct walk-in stays. */
data class StayPrice(
    val ratePlan: RatePlan,
    val baseAmount: Long,
    val total: Long,
    val dates: List<PricedDate>,
) {
    /** Nights already consumed retain their hosting room and room type after a move. */
    fun hosted(
        today: LocalDate,
        roomId: String,
        roomTypeId: String,
    ) = copy(
        dates =
            dates.map {
                if (it.date.isBefore(today) && it.roomTypeId == null) it.copy(roomId = roomId, roomTypeId = roomTypeId) else it
            },
    )

    fun departing(today: LocalDate): StayPrice {
        if (ratePlan == RatePlan.HOUR || dates.isEmpty()) return this
        return keeping(dates.filter { it.date.isBefore(today) }.ifEmpty { dates.take(1) })
    }

    /**
     * The nights priced for the stay past its booked departure on [departureDate] dropped, with their price. An HOUR
     * stay holds the hours of its first date, so the nights it owes come after the departure date.
     */
    fun withoutOverdue(departureDate: LocalDate): StayPrice {
        if (dates.isEmpty()) return this
        val first = firstOverdueDate(ratePlan, departureDate)
        return keeping(dates.filter { it.date.isBefore(first) }.ifEmpty { dates.take(1) })
    }

    /**
     * The leading [kept] dates of this price; the dropped ones take their price with them. A nightly price is the same
     * on every date, so the base is shared by dates; an HOUR price is its hours and its nights, shared by amounts.
     */
    private fun keeping(kept: List<PricedDate>): StayPrice {
        if (kept.size == dates.size) return this
        val dropped = dates.drop(kept.size).fold(0L) { sum, date -> Math.addExact(sum, date.amount) }
        val held = dates.fold(0L) { sum, date -> Math.addExact(sum, date.amount) }
        val (keptShare, wholeShare) =
            if (ratePlan == RatePlan.HOUR && held > 0) {
                Math.subtractExact(held, dropped) to held
            } else {
                kept.size.toLong() to dates.size.toLong()
            }
        return copy(
            baseAmount =
                baseAmount
                    .toBigInteger()
                    .multiply(keptShare.toBigInteger())
                    .divide(wholeShare.toBigInteger())
                    .longValueExact(),
            total = maxOf(0L, Math.subtractExact(total, dropped)),
            dates = kept,
        )
    }

    fun extended(
        addedBase: Long,
        addedTotal: Long,
        addedDates: List<PricedDate>,
    ) = copy(
        baseAmount = Math.addExact(baseAmount, addedBase),
        total = Math.addExact(total, addedTotal),
        dates =
            PricedDate.merge(dates + addedDates),
    )

    companion object {
        /**
         * The first business date of the nights a stay left on past its booked departure on [departureDate] owes: the
         * departure date itself for a nightly stay, the day after for an HOUR stay, whose first date holds its hours.
         */
        fun firstOverdueDate(
            ratePlan: RatePlan,
            departureDate: LocalDate,
        ): LocalDate = if (ratePlan == RatePlan.HOUR) departureDate.plusDays(1) else departureDate
    }
}
