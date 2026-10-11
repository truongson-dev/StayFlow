package com.diid.stayflow.reporting.domain.service

import com.diid.stayflow.reporting.domain.model.PostedChargeFact
import com.diid.stayflow.reporting.domain.model.ReportRange
import com.diid.stayflow.reporting.domain.model.RevenueAccountFact
import com.diid.stayflow.reporting.domain.model.RoomChargeFact
import com.diid.stayflow.reporting.domain.model.StayRevenueFact
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.LocalDate

/**
 * Revenue of one business date (B38), before VAT: [room] is the room revenue of the nights stayed that date,
 * [discount] (positive) its share of the booking discounts, the other parts are lines posted that date; [fees] are
 * the no-show and cancellation fees posted that date net of their waivers, whatever the booking's status (B72).
 */
data class RevenueDay(
    val date: LocalDate,
    val bookings: Set<String>,
    val room: Long,
    val discount: Long,
    val service: Long,
    val surcharge: Long,
    val adjustment: Long,
    val fees: Long,
    val vat: Long,
) {
    val revenue: Long get() = room - discount + service + surcharge + adjustment + fees
}

/**
 * What one [AccountRevenue.account] earned over a range, recognized as [RevenueDay] does, so the two always add up alike; a cancelled
 * or no-show booking earns its fees only.
 */
data class AccountRevenue(
    val account: RevenueAccountFact,
    val revenue: Long,
    val vat: Long,
)

/**
 * Accrual revenue of B38, the way OPERA Cloud and Mews post room revenue each night of the stay rather than when the
 * folio is settled:
 *
 * ```text
 * room      per stay date of every sold booking room (pricing's priced dates)
 * discount  the booking's DISCOUNT lines spread over its stay dates in proportion to their room revenue
 * VAT       ROOM + DISCOUNT VAT spread the same way; other lines' VAT on their posting date
 * service, surcharge, adjustment             on the business date the line was posted
 * fees      CANCELLATION_FEE lines net of their FEE_WAIVER adjustments, on the business date posted
 * ```
 *
 * Spreading is cumulative over the booking's dates in order (`round(x · soldSoFar / roomLines)` minus the share
 * before it), so a fully stayed booking always adds up to its folio exactly. Room nights and the other lines count
 * for checked-in and checked-out bookings only; fees count for every booking, a cancelled or no-show one included
 * (B72: OPERA posts them to their revenue code on the business date, and a waiver reverses the same code). [days]
 * adds the shares up per date and [bookings] per revenue account, so the by-source and guests reports total the daily
 * revenue report over any range.
 */
object RevenueRecognition {
    private val SERVICE = setOf("SERVICE", "EXTRA")
    private const val SURCHARGE = "SURCHARGE"
    private const val ADJUSTMENT = "ADJUSTMENT"
    private const val CANCELLATION_FEE = "CANCELLATION_FEE"

    fun days(
        range: ReportRange,
        stays: List<StayRevenueFact>,
        lines: List<PostedChargeFact>,
        rooms: List<RoomChargeFact>,
        bookings: Map<String, RevenueAccountFact>,
    ): List<RevenueDay> {
        val byDate = shares(range, stays, lines, rooms, bookings).groupBy { it.date }
        return range.dates.map { date ->
            val day = byDate[date].orEmpty()
            RevenueDay(
                date,
                day.mapTo(mutableSetOf()) { it.accountId },
                day.sumOf { it.room },
                day.sumOf { it.discount },
                day.sumOf { it.service },
                day.sumOf { it.surcharge },
                day.sumOf { it.adjustment },
                day.sumOf { it.fees },
                day.sumOf { it.vat },
            )
        }
    }

    /** The revenue each booking earned on the dates of [range], in booking id order. */
    fun bookings(
        range: ReportRange,
        stays: List<StayRevenueFact>,
        lines: List<PostedChargeFact>,
        rooms: List<RoomChargeFact>,
        bookings: Map<String, RevenueAccountFact>,
    ): List<AccountRevenue> =
        shares(range, stays, lines, rooms, bookings)
            .groupBy { it.accountId }
            .toSortedMap()
            .map { (accountId, shares) ->
                AccountRevenue(bookings.getValue(accountId), shares.sumOf { it.revenue }, shares.sumOf { it.vat })
            }

    /** One share per business date of [range] and booking that earned (or was posted) something that date. */
    private fun shares(
        range: ReportRange,
        stays: List<StayRevenueFact>,
        lines: List<PostedChargeFact>,
        rooms: List<RoomChargeFact>,
        bookings: Map<String, RevenueAccountFact>,
    ): Collection<Share> {
        val shares = linkedMapOf<Pair<LocalDate, String>, Share>()

        fun on(
            date: LocalDate,
            accountId: String,
        ): Share? =
            if (date.isBefore(range.from) || date.isAfter(range.to)) {
                null
            } else {
                shares.getOrPut(date to accountId) { Share(date, accountId) }
            }
        val roomLines = rooms.associateBy { it.accountId }
        stays
            .filter { bookings[it.accountId]?.stayed == true }
            .groupBy { it.accountId }
            .forEach { (accountId, nights) ->
                val ordered = nights.sortedWith(compareBy({ it.date }, { it.roomTypeId }))
                val folio = roomLines[accountId]
                val base = folio?.room?.takeIf { it > 0 } ?: ordered.sumOf { it.amount }
                val discount = -(folio?.discount ?: 0L)
                val vat = (folio?.roomVat ?: 0L) + (folio?.discountVat ?: 0L)
                var sold = 0L
                for (night in ordered) {
                    val before = sold
                    sold += night.amount
                    val day = on(night.date, accountId) ?: continue
                    day.room += night.amount
                    day.discount += share(discount, sold, base) - share(discount, before, base)
                    day.vat += share(vat, sold, base) - share(vat, before, base)
                }
            }
        for (line in lines) {
            val booking = bookings[line.accountId] ?: continue
            val fee = line.type == CANCELLATION_FEE || line.feeWaiver
            if (!fee && !booking.stayed) continue
            val day = on(line.postedOn, line.accountId) ?: continue
            when {
                fee -> day.fees += line.amount
                line.type in SERVICE -> day.service += line.amount
                line.type == SURCHARGE -> day.surcharge += line.amount
                line.type == ADJUSTMENT -> day.adjustment += line.amount
                else -> day.fees += line.amount
            }
            day.vat += line.vat
        }
        return shares.values
    }

    /** Room revenue of the stay dates inside [range] per room type, counting the bookings [days] counts. */
    fun roomByType(
        range: ReportRange,
        stays: List<StayRevenueFact>,
        bookings: Map<String, RevenueAccountFact>,
    ): Map<String, Long> =
        stays
            .filter { bookings[it.accountId]?.stayed == true && !it.date.isBefore(range.from) && !it.date.isAfter(range.to) }
            .groupBy { it.roomTypeId }
            .mapValues { (_, nights) -> nights.sumOf { it.amount } }

    /** `round(amount · min(part, whole) / whole)`, half away from zero; nothing to spread over leaves 0. */
    private fun share(
        amount: Long,
        part: Long,
        whole: Long,
    ): Long {
        if (amount == 0L || whole <= 0) return 0
        return BigDecimal
            .valueOf(amount)
            .multiply(BigDecimal.valueOf(minOf(part, whole)))
            .divide(BigDecimal.valueOf(whole), 0, RoundingMode.HALF_UP)
            .longValueExact()
    }

    private class Share(
        val date: LocalDate,
        val accountId: String,
    ) {
        var room = 0L
        var discount = 0L
        var service = 0L
        var surcharge = 0L
        var adjustment = 0L
        var fees = 0L
        var vat = 0L
        val revenue: Long get() = room - discount + service + surcharge + adjustment + fees
    }
}
