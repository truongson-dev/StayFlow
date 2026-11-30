package com.diid.stayflow.reporting.domain.model

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

data class ReportingAccommodation(
    val id: String,
    val zone: ZoneId,
    val native: Boolean,
) {
    fun today(now: Instant): LocalDate = now.atZone(zone).toLocalDate()

    /** The business date of [instant] in the accommodation's time zone. */
    fun dateOf(instant: Instant): LocalDate = instant.atZone(zone).toLocalDate()

    /** The instant business date [date] ends, local midnight of the next date. */
    fun endOf(date: LocalDate): Instant = date.plusDays(1).atStartOfDay(zone).toInstant()
}

data class RevenueAccountFact(
    val id: String,
    val status: String,
    val source: String,
    val bookerGuestId: String?,
    val nights: Int,
    val bookingId: String? = id,
    val reservationId: String? = null,
) {
    init {
        require(id.isNotBlank() && nights >= 0)
        require((bookingId == null) != (reservationId == null)) { "A revenue origin is either a Booking or a Reservation" }
        require(bookingId?.isBlank() != true && reservationId?.isBlank() != true)
    }

    /** Admitted or departed accounts earn stay revenue; pre-arrival accounts earn posted fees only. */
    val stayed: Boolean get() = status in STAYED

    private companion object {
        val STAYED = setOf("CHECKED_IN", "IN_HOUSE", "CHECKED_OUT")
    }
}

/** Room revenue (before VAT and discount) a sold booking room earns on stay date [date] (B38). */
data class StayRevenueFact(
    val accountId: String,
    val roomTypeId: String,
    val date: LocalDate,
    val amount: Long,
)

/**
 * Pre-VAT sum and VAT of the [type] lines (not ROOM or DISCOUNT) a booking's folio received on [postedOn];
 * [feeWaiver] marks ADJUSTMENT lines that waive no-show and cancellation fees.
 */
data class PostedChargeFact(
    val accountId: String,
    val postedOn: LocalDate,
    val type: String,
    val amount: Long,
    val vat: Long,
    val feeWaiver: Boolean = false,
)

/** A booking folio's ROOM and DISCOUNT lines before VAT ([discount] ≤ 0) with their VAT. */
data class RoomChargeFact(
    val accountId: String,
    val room: Long,
    val roomVat: Long,
    val discount: Long,
    val discountVat: Long,
)

data class PostedRevenueFacts(
    val lines: List<PostedChargeFact>,
    val rooms: List<RoomChargeFact>,
)

/** A room's stay in MAINTENANCE (out of order, B57); [endedAt] is null while it lasts. */
data class OutOfOrderFact(
    val roomId: String,
    val startedAt: Instant,
    val endedAt: Instant?,
)

/**
 * B75: [sold] distinct rooms with an overnight night sold on [date] and [revenue] their room revenue; HOUR stays are
 * [dayUse] with [dayUseRevenue], kept out of rooms sold.
 */
data class OccupancyDayFact(
    val date: LocalDate,
    val sold: Long,
    val revenue: Long,
    val dayUse: Long = 0,
    val dayUseRevenue: Long = 0,
)

data class RoomTypeNightsFact(
    val roomTypeId: String,
    val nights: Long,
    val revenue: Long,
)

data class RoomTypeFact(
    val id: String,
    val name: String,
)

/** [status] is the physical status `READY`, `OCCUPIED`, `DIRTY` or `MAINTENANCE`. */
data class RoomFact(
    val id: String,
    val code: String,
    val active: Boolean,
    val status: String,
    val createdAt: Instant = Instant.MIN,
    val capacityKnownFrom: Instant? = null,
    val activePeriods: List<RoomActiveFact> = emptyList(),
)

data class ServiceSaleFact(
    val name: String,
    val qty: Long,
    val revenue: Long,
    val vat: Long = 0,
)

data class StockFact(
    val name: String,
    val active: Boolean,
    val stock: Long,
    val received: Long,
    val issued: Long,
    val consumed: Long,
    val lastUnitCost: Long?,
    val low: Boolean,
)

data class GuestFact(
    val id: String,
    val name: String,
    val phone: String?,
)

data class DebtFact(
    val kind: String,
    val partyName: String,
    val total: Long,
    val settled: Long,
    val remaining: Long,
    val agingBucket: String,
    val dueDate: LocalDate?,
)

data class ActorFact(
    val type: String,
    val id: String,
)

data class CashShiftFact(
    val id: String,
    val businessDate: LocalDate,
    val openedBy: ActorFact,
    val openedAt: Instant,
    val openingCash: Long,
    val expectedCash: Long,
    val countedCash: Long?,
    val variance: Long?,
)

data class CashFacts(
    val closed: List<CashShiftFact>,
    val open: CashShiftFact?,
)

data class VoucherUsageFact(
    val code: String,
    val type: String,
    val uses: Long,
    val discount: Long,
)

data class IssuedInvoiceFact(
    val issuedOn: LocalDate,
    val invoiceNo: String?,
    val buyerName: String,
    val baseAmount: Long,
    val vatPercent: Int,
    val vatAmount: Long,
    val total: Long,
)

data class PendingInvoiceFact(
    val id: String,
    val code: String,
    val status: String,
    val since: Instant,
)

data class InvoiceFacts(
    val issued: List<IssuedInvoiceFact>,
    val pending: List<PendingInvoiceFact>,
    val pendingTotal: Long = pending.size.toLong(),
)

data class InHouseBookingFact(
    val bookingId: String?,
    val code: String,
    val overdue: Boolean,
    val checkOutAt: Instant,
    val reservationId: String? = null,
    val reservationCode: String? = null,
)

/** [businessStates] are the read-time states `RESERVED`, `ARRIVING`, `DEPARTING`, `OVERDUE` of contract 03 §3. */
data class RoomBookingFact(
    val roomId: String,
    val businessStates: Set<String>,
    val inHouse: List<InHouseBookingFact>,
)

data class BookingAttentionFact(
    val state: String,
    val unassigned: Boolean,
)

data class StaleTaskFact(
    val taskId: String,
    val roomId: String?,
    val createdAt: Instant,
)

data class OpenTaskFacts(
    val openByCategory: Map<String, Long>,
    val stale: List<StaleTaskFact>,
    val staleTotal: Long = stale.size.toLong(),
)

data class RoomActiveFact(
    val startedAt: Instant,
    val endedAt: Instant?,
)

/** Whether historical room/deadline snapshots cover the requested cutoff without migration fallback. */
data class StayHistoryCoverage(
    val complete: Boolean,
    val knownFrom: Instant?,
)

/**
 * One arrival of a period: a booking, or a stay a desk checked in without one ([desk]). [status] is the booking's status
 * (`CONFIRMED`, `CHECKED_IN`, `CHECKED_OUT`, `CANCELLED`, `NO_SHOW`) or `CHECKED_IN` / `CHECKED_OUT` for a desk stay.
 */
data class StayArrivalFact(
    val stayId: String,
    val desk: Boolean,
    val status: String,
    val source: String,
    val createdAt: Instant,
    val checkInAt: Instant,
    val nights: Int,
)

/** The common data one declared guest of a stay shares; nothing that identifies the guest. */
data class StayGuestFact(
    val stayId: String,
    val ageGroup: String,
    val gender: String?,
    val birthYear: Int?,
    val nationality: String?,
)

/**
 * The cash book lines entered in one hour of the hotel's time zone ([hour] is that hour's first instant): one [direction],
 * [group] and [method]. A line voided inside the period and its reversal are left out, a reversal of an earlier line is
 * money out.
 */
data class CashHourFact(
    val hour: Instant,
    val direction: String,
    val group: String,
    val method: String,
    val amount: Long,
    val entries: Long,
)
