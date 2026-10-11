package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.outbound.BookingPricing
import com.diid.stayflow.booking.application.port.outbound.BookingSurcharges
import com.diid.stayflow.booking.application.port.outbound.QuoteRoomRequest
import com.diid.stayflow.booking.application.port.outbound.SurchargeQuote
import com.diid.stayflow.booking.application.result.OverdueNightResult
import com.diid.stayflow.booking.application.result.OverdueStayResult
import com.diid.stayflow.booking.domain.model.ManagedReservation
import com.diid.stayflow.booking.domain.model.RatePlan
import com.diid.stayflow.booking.domain.model.Reservation
import com.diid.stayflow.booking.domain.model.StayPrice
import com.diid.stayflow.booking.domain.service.DepartureChange
import com.diid.stayflow.booking.domain.service.EarlyDepartureRule
import com.diid.stayflow.booking.domain.service.LateCheckOutQuote
import com.diid.stayflow.booking.domain.service.LateSurchargeRule
import com.diid.stayflow.booking.domain.service.OverdueStay
import com.diid.stayflow.booking.domain.service.QuotedNights

/** Calculates the departure quote without posting charges or changing the stay. */
class ReservationDeparturePricing(
    private val pricing: BookingPricing,
    private val surcharges: BookingSurcharges,
    private val access: BookingAccess,
) {
    fun quote(
        scope: BookingScope,
        row: ManagedReservation,
        stay: Reservation,
        confirmEarlyDeparture: Boolean?,
        applyLateSurcharge: Boolean?,
    ): Pair<StayPrice, Long> {
        val today = scope.accommodation.today(scope.now)
        val end = minOf(today, scope.accommodation.dateOf(stay.expiresAt))
        var price = row.price.departing(today)
        val gap =
            price.dates
                .lastOrNull()
                ?.date
                ?.plusDays(1)
        if (row.ratePlan != RatePlan.HOUR && gap != null && gap.isBefore(end)) {
            val quote =
                pricing
                    .quote(
                        scope.id,
                        row.checkedInAt,
                        scope.accommodation.startOf(end),
                        listOf(QuoteRoomRequest(row.roomTypeId, "DAY")),
                        null,
                        row.bookingId,
                    ).rooms
                    .single()
            val added = quote.dates.filter { !it.date.isBefore(gap) && it.date.isBefore(end) }
            val base = Math.multiplyExact(quote.baseAmount / quote.dates.size, added.size.toLong())
            price = price.extended(base, added.fold(0L) { sum, date -> Math.addExact(sum, date.amount) }, added)
        }
        val change = DepartureChange(today, row.pricedDates.size - price.dates.size, row.roomTotal, price.total)
        EarlyDepartureRule.require(change, confirmEarlyDeparture, access.seesFolio(scope))
        val surcharge = lateQuote(scope, row, stay)
        val late =
            LateSurchargeRule.decide(
                LateCheckOutQuote(surcharge.tier, surcharge.amount, surcharge.autoApplyToFolio, surcharge.overdueNights),
                applyLateSurcharge,
                access.seesFolio(scope),
            )
        // Not an early departure: the nights slept past the booked check-out are priced after that rule has passed.
        val owed = overdue(scope, row, surcharge, price)?.takeIf { it.added.isNotEmpty() }
        return (owed?.let { price.extended(it.addedBase, it.addedTotal, it.added) } ?: price) to late
    }

    /** The nights [row] owes for staying past its booked check-out, or null when it owes none; writes nothing. */
    fun overdue(
        scope: BookingScope,
        row: ManagedReservation,
        stay: Reservation,
    ): OverdueStayResult? {
        val surcharge = lateQuote(scope, row, stay)
        return overdue(scope, row, surcharge, row.price)?.let { owed ->
            OverdueStayResult(
                surcharge.scheduledCheckOut,
                scope.now,
                surcharge.overMinutes,
                surcharge.amount,
                owed.nights.map { OverdueNightResult(it.date, it.amount) },
            )
        }
    }

    private fun lateQuote(
        scope: BookingScope,
        row: ManagedReservation,
        stay: Reservation,
    ): SurchargeQuote {
        val today = scope.accommodation.today(scope.now)
        val departureDate =
            maxOf(today, scope.accommodation.dateOf(row.checkedInAt).plusDays(1))
                .takeIf { it.isBefore(scope.accommodation.dateOf(stay.expiresAt)) }
        return surcharges.lateCheckOut(
            scope.id,
            stay.expiresAt,
            scope.now,
            listOf(row.roomTypeId),
            listOf(row.ratePlan.name),
            departureDate,
        )
    }

    /** The nights of [surcharge] from the first date they are owed for; those [price] holds keep their price, the rest is quoted by date. */
    private fun overdue(
        scope: BookingScope,
        row: ManagedReservation,
        surcharge: SurchargeQuote,
        price: StayPrice,
    ): OverdueStay? {
        if (surcharge.overdueNights == 0) return null
        val first = StayPrice.firstOverdueDate(row.ratePlan, scope.accommodation.dateOf(surcharge.scheduledCheckOut))
        return OverdueStay.of(first, surcharge.overdueNights, price.dates) {
            val quote =
                pricing
                    .quote(
                        scope.id,
                        row.checkedInAt,
                        scope.accommodation.startOf(first.plusDays(surcharge.overdueNights.toLong())),
                        listOf(QuoteRoomRequest(row.roomTypeId, "DAY")),
                        null,
                        row.bookingId,
                    ).rooms
                    .single()
            QuotedNights(quote.dates, quote.baseAmount)
        }
    }
}
