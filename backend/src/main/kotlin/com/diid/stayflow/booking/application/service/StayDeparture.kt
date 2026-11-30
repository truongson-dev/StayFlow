package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.outbound.BookingRoomCatalog
import com.diid.stayflow.booking.application.port.outbound.BookingSurcharges
import com.diid.stayflow.booking.application.port.outbound.SurchargeQuote
import com.diid.stayflow.booking.domain.model.Booking
import com.diid.stayflow.booking.domain.model.BookingRoom
import com.diid.stayflow.booking.domain.model.RatePlan
import com.diid.stayflow.booking.domain.model.StayInterval
import com.diid.stayflow.booking.domain.model.StayPrice
import com.diid.stayflow.booking.domain.service.DepartureChange
import com.diid.stayflow.booking.domain.service.LateCheckOutQuote
import com.diid.stayflow.booking.domain.service.OverdueStay
import com.diid.stayflow.booking.domain.service.QuotedNights
import java.time.Instant
import java.time.LocalDate

/**
 * B30 early departure: the room charge of in-house rows settled to a guest leaving now, shared by the checkout charges
 * step and the check-out of one room. Like OPERA, the guest pays the nights slept, not the unused ones:
 *
 * ```text
 * DAY / OVERNIGHT row ─► keep the priced dates before today (at least the first), drop the rest with their price
 *   └► a nightly row cut short earlier whose guest stayed on: the slept dates up to min(today, check-out date) are quoted
 *      again, the priced ones keep their price
 * HOUR row, row priced before the per-date breakdown ─► unchanged (priced for the booked block)
 * ```
 *
 * A nightly row left on past the booked check-out also owes the nights it slept after it ([overdue], [bill]); that is
 * not an early departure and is never confirmed as one.
 *
 * Reads pricing only (room rates and the late check-out surcharge); the caller writes the rows and replaces the folio
 * room charges.
 */
class StayDeparture(
    private val desk: BookingDesk,
    private val catalog: BookingRoomCatalog,
    private val surcharges: BookingSurcharges,
) {
    /**
     * The late check-out surcharge of [row] leaving now, priced alone: its own plan and a cap at its own night. B74, as
     * ezCloud: a departure before the booked date counts from the standard check-out time of the day the guest leaves
     * ([departureDate]), with the same tiers and cap.
     */
    private fun surcharge(
        scope: BookingScope,
        booking: Booking,
        row: BookingRoom,
    ): SurchargeQuote =
        surcharges.lateCheckOut(
            scope.id,
            booking.checkOutAt,
            scope.now,
            listOf(row.roomTypeId),
            listOf(row.ratePlan.name),
            departureDate(scope, booking),
        )

    /**
     * [rows] leaving together each owe their own late check-out surcharge ([surcharge]), like a Mews late check-out fee
     * per reservation; sorted by room code (unassigned last) like the tape chart, so the desk sees a stable breakdown.
     */
    fun lateQuotes(
        scope: BookingScope,
        booking: Booking,
        rows: List<BookingRoom>,
    ): List<RoomLateQuote> {
        val assigned = rows.mapNotNullTo(HashSet()) { it.roomId }
        val codes = if (assigned.isEmpty()) emptyMap() else catalog.rooms(scope.id, assigned).associate { it.roomId to it.roomCode }
        return rows
            .map { row ->
                val quote = surcharge(scope, booking, row)
                RoomLateQuote(
                    row,
                    row.roomId?.let(codes::get),
                    LateCheckOutQuote(quote.tier, quote.amount, quote.autoApplyToFolio, quote.overdueNights),
                    quote.scheduledCheckOut,
                    quote.overMinutes,
                )
            }.sortedWith(compareBy(nullsLast()) { quote: RoomLateQuote -> quote.roomCode }.thenBy { it.row.id })
    }

    /**
     * The nights each room of [quotes] owes for staying past its booked check-out, by row id; rooms owing none are
     * absent. Nights the row is not priced for are quoted at the DAY rate of their dates, as an extension is, in one
     * quote for all rooms. An HOUR stay owes a night for every 24 hours (its first date holds its hours, so its nights
     * are dated from the next one).
     */
    fun overdue(
        scope: BookingScope,
        booking: Booking,
        quotes: List<RoomLateQuote>,
    ): Map<String, OverdueStay> {
        val owing = quotes.filter { it.quote.overdueNights > 0 }
        if (owing.isEmpty()) return emptyMap()
        val firsts =
            owing.associate {
                it.row.id to StayPrice.firstOverdueDate(it.row.ratePlan, scope.accommodation.dateOf(it.scheduledCheckOut))
            }
        val end = owing.maxOf { firsts.getValue(it.row.id).plusDays(it.quote.overdueNights.toLong()) }
        val priced by lazy {
            val types = catalog.roomTypes(scope.id).associateBy { it.id }
            val plans =
                owing.map {
                    PlannedRoom(it.row, types[it.row.roomTypeId] ?: error("Room type of an in-house row is gone"), null, RatePlan.DAY)
                }
            desk.quote(scope, StayInterval(booking.checkInAt, scope.accommodation.startOf(end)), plans, null, booking.id).rooms
        }
        return owing.withIndex().associate { (index, owed) ->
            owed.row.id to
                OverdueStay.of(firsts.getValue(owed.row.id), owed.quote.overdueNights, owed.row.pricedDates) {
                    priced[index].let { QuotedNights(it.dates, it.baseAmount) }
                }
        }
    }

    /** [settled] with the nights of [overdue] each row is not priced for yet added to its price. */
    fun bill(
        settled: List<Pair<BookingRoom, BookingRoom>>,
        overdue: Map<String, OverdueStay>,
        now: Instant,
    ): List<Pair<BookingRoom, BookingRoom>> =
        settled.map { (before, after) ->
            val owed = overdue[after.id]?.takeIf { it.added.isNotEmpty() }
            before to (owed?.let { after.extended(it.addedBase, it.addedTotal, it.added, now) } ?: after)
        }

    /** Each of [inHouse] with its settled version, in order. */
    fun settle(
        scope: BookingScope,
        booking: Booking,
        inHouse: List<BookingRoom>,
    ): List<Pair<BookingRoom, BookingRoom>> {
        val today = scope.accommodation.today(scope.now)
        val trimmed = inHouse.map { it to it.departing(today, scope.now) }
        return refill(scope, booking, trimmed, minOf(today, scope.accommodation.dateOf(booking.checkOutAt)))
    }

    /**
     * B73 cancelled checkout: the guests stay on, so each of [inHouse] cut short by the checkout gets back its nights up
     * to the booked check-out, quoted again (priced dates keep their price), and gives back the nights the checkout
     * charged past it. Returns only the rows that changed.
     */
    fun restore(
        scope: BookingScope,
        booking: Booking,
        inHouse: List<BookingRoom>,
    ): List<BookingRoom> {
        val departure = scope.accommodation.dateOf(booking.checkOutAt)
        return refill(scope, booking, inHouse.map { it to it.withoutOverdue(departure, scope.now) }, departure)
            .filter { (before, after) -> before != after }
            .map { it.second }
    }

    /**
     * B74: the date the guest leaves when it is before the booked departure date, which the late check-out surcharge
     * then counts from (ezCloud); null for a departure on or after the booked date. The first night is always kept, as
     * in [settle], so a guest leaving on the arrival date departs the next day.
     */
    fun departureDate(
        scope: BookingScope,
        booking: Booking,
    ): LocalDate? {
        val leaving = maxOf(scope.accommodation.today(scope.now), scope.accommodation.dateOf(booking.checkInAt).plusDays(1))
        return leaving.takeIf { it.isBefore(scope.accommodation.dateOf(booking.checkOutAt)) }
    }

    /** [trimmed] (before → after) with the unpriced dates before [end] of every nightly after-row quoted and added to it. */
    private fun refill(
        scope: BookingScope,
        booking: Booking,
        trimmed: List<Pair<BookingRoom, BookingRoom>>,
        end: LocalDate,
    ): List<Pair<BookingRoom, BookingRoom>> {
        val gaps = trimmed.mapNotNull { (_, row) -> row.unpricedFrom(end)?.let { row to it } }
        if (gaps.isEmpty()) return trimmed
        val types = catalog.roomTypes(scope.id).associateBy { it.id }
        val plans =
            gaps.map { (row, _) ->
                val type = types[row.roomTypeId] ?: error("Room type of an in-house row is gone")
                // Added nights use the day rate, including an extended OVERNIGHT stay. Quote the valid original
                // window and select missing dates below: a midnight gap boundary may precede a 02:00 arrival.
                PlannedRoom(row, type, null, RatePlan.DAY)
            }
        val quote = desk.quote(scope, StayInterval(booking.checkInAt, scope.accommodation.startOf(end)), plans, null, booking.id)
        val filled =
            gaps.zip(quote.rooms).associate { (gap, priced) ->
                val added = priced.dates.filter { !it.date.isBefore(gap.second) && it.date.isBefore(end) }
                val addedBase = Math.multiplyExact(priced.baseAmount / priced.dates.size, added.size.toLong())
                gap.first.id to gap.first.extended(addedBase, added.sumOf { it.amount }, added, scope.now)
            }
        return trimmed.map { (before, after) -> before to (filled[after.id] ?: after) }
    }

    /** What [settle] changes for [inHouse] leaving now; nothing changes for a booking not CHECKED_IN. */
    fun preview(
        scope: BookingScope,
        booking: Booking,
        inHouse: List<BookingRoom>,
    ): DepartureChange = DepartureChange.of(scope.accommodation.today(scope.now), settle(scope, booking, inHouse))

    /**
     * Replaces the folio's room charges with the booking's sold rows, [changed] ones in place; the voucher is redeemed
     * again against the whole stay.
     */
    fun charge(
        scope: BookingScope,
        booking: Booking,
        rows: List<BookingRoom>,
        changed: List<BookingRoom>,
    ) {
        val byId = changed.associateBy { it.id }
        val sold = rows.map { byId[it.id] ?: it }.filter { it.status.charged }
        desk.charge(scope, booking, sold, sold.fold(0L) { sum, row -> Math.addExact(sum, row.roomTotal) })
    }
}

/** One room's late check-out surcharge at the booking checkout: [row] owns its folio line, [roomCode] names it. */
data class RoomLateQuote(
    val row: BookingRoom,
    val roomCode: String?,
    val quote: LateCheckOutQuote,
    /** Where the lateness counts from, and the minutes of it left after the overdue nights. */
    val scheduledCheckOut: Instant,
    val overMinutes: Long,
)
