package com.diid.stayflow.reporting.application.port.outbound

import com.diid.stayflow.reporting.domain.model.BookingAttentionFact
import com.diid.stayflow.reporting.domain.model.CashFacts
import com.diid.stayflow.reporting.domain.model.CashHourFact
import com.diid.stayflow.reporting.domain.model.DebtFact
import com.diid.stayflow.reporting.domain.model.GuestFact
import com.diid.stayflow.reporting.domain.model.InvoiceFacts
import com.diid.stayflow.reporting.domain.model.OccupancyDayFact
import com.diid.stayflow.reporting.domain.model.OpenTaskFacts
import com.diid.stayflow.reporting.domain.model.OutOfOrderFact
import com.diid.stayflow.reporting.domain.model.PostedRevenueFacts
import com.diid.stayflow.reporting.domain.model.Report
import com.diid.stayflow.reporting.domain.model.ReportingAccommodation
import com.diid.stayflow.reporting.domain.model.RevenueAccountFact
import com.diid.stayflow.reporting.domain.model.RoomBookingFact
import com.diid.stayflow.reporting.domain.model.RoomFact
import com.diid.stayflow.reporting.domain.model.RoomTypeFact
import com.diid.stayflow.reporting.domain.model.RoomTypeNightsFact
import com.diid.stayflow.reporting.domain.model.ServiceSaleFact
import com.diid.stayflow.reporting.domain.model.StayArrivalFact
import com.diid.stayflow.reporting.domain.model.StayGuestFact
import com.diid.stayflow.reporting.domain.model.StayHistoryCoverage
import com.diid.stayflow.reporting.domain.model.StayRevenueFact
import com.diid.stayflow.reporting.domain.model.StockFact
import com.diid.stayflow.reporting.domain.model.VoucherUsageFact
import java.time.Instant
import java.time.LocalDate

/** One transaction per request: every fact port joins it, so a report reads one consistent snapshot. */
interface ReportingUnitOfWork {
    fun <T> execute(block: () -> T): T
}

data class ReportingActor(
    val type: String,
    val id: String,
    val accommodationId: String?,
)

fun interface ReportingIdentity {
    fun current(): ReportingActor
}

fun interface ReportingAuthorization {
    fun require(
        actor: ReportingActor,
        accommodationId: String,
        permission: String,
    )

    fun allows(
        actor: ReportingActor,
        accommodationId: String,
        permission: String,
    ): Boolean =
        try {
            require(actor, accommodationId, permission)
            true
        } catch (_: RuntimeException) {
            false
        }
}

fun interface ReportingAccommodations {
    fun read(accommodationId: String): ReportingAccommodation
}

/** Business dates `[from, to]` are inclusive everywhere below, at most 366 days. */
interface ReportingBookings {
    fun occupancy(
        accommodationId: String,
        from: LocalDate,
        to: LocalDate,
    ): List<OccupancyDayFact>

    fun roomTypeNights(
        accommodationId: String,
        from: LocalDate,
        to: LocalDate,
    ): List<RoomTypeNightsFact>

    /** Any number of ids; the adapter pages them. */
    fun bookings(
        accommodationId: String,
        bookingIds: Set<String>,
    ): List<RevenueAccountFact>

    fun roomBookings(accommodationId: String): List<RoomBookingFact>

    fun attention(accommodationId: String): List<BookingAttentionFact> = emptyList()

    /** R6-web-05: per room, the bookings that were in house there at [at] past their check-out; no business states. */
    fun overdueStays(
        accommodationId: String,
        at: Instant,
    ): List<RoomBookingFact>

    fun historyCoverage(
        accommodationId: String,
        at: Instant,
    ): StayHistoryCoverage = StayHistoryCoverage(true, null)

    /** Room revenue per stay date of the bookings touching `[from, to]`, each with all its stay dates (B38). */
    fun stayRevenue(
        accommodationId: String,
        from: LocalDate,
        to: LocalDate,
    ): List<StayRevenueFact>
}

interface ReportingBilling {
    /** Non-room lines posted on `[from, to]` and the room lines of [bookingIds] (B38). */
    fun postedRevenue(
        accommodationId: String,
        from: LocalDate,
        to: LocalDate,
        bookingIds: Set<String>,
    ): PostedRevenueFacts
}

interface ReportingFinance {
    /** [CashFacts.openShift] is the shift open at [openAt], the one open now when null. */
    fun cash(
        accommodationId: String,
        from: LocalDate,
        to: LocalDate,
        openAt: Instant? = null,
    ): CashFacts

    fun unsettledDebts(accommodationId: String): List<DebtFact>

    /**
     * The cash book lines entered in `[from, until)`, totalled per hour of the accommodation's time zone, direction, group
     * and method; a line voided and reversed inside the span cancels out.
     */
    fun cashHours(
        accommodationId: String,
        from: Instant,
        until: Instant,
    ): List<CashHourFact>
}

interface ReportingInventory {
    fun stock(
        accommodationId: String,
        from: LocalDate,
        to: LocalDate,
    ): List<StockFact>

    fun serviceSales(
        accommodationId: String,
        from: LocalDate,
        to: LocalDate,
    ): List<ServiceSaleFact>
}

interface ReportingProperty {
    fun rooms(accommodationId: String): List<RoomFact>

    fun roomTypes(accommodationId: String): List<RoomTypeFact>

    /** Periods rooms spent out of order (MAINTENANCE) overlapping `[from, until)` (B57). */
    fun outOfOrder(
        accommodationId: String,
        from: Instant,
        until: Instant,
    ): List<OutOfOrderFact>
}

fun interface ReportingStayArrivals {
    /** Every booking and desk stay arriving in `[from, until)`, one row each ([StayArrivalFact]). */
    fun arrivals(
        accommodationId: String,
        from: Instant,
        until: Instant,
    ): List<StayArrivalFact>
}

fun interface ReportingStayGuests {
    /** The common data of the guests declared for [arrivals]; never anything that identifies a guest. */
    fun guests(
        accommodationId: String,
        arrivals: List<StayArrivalFact>,
    ): List<StayGuestFact>
}

fun interface ReportingGuests {
    fun guests(
        accommodationId: String,
        guestIds: Set<String>,
    ): List<GuestFact>
}

fun interface ReportingVouchers {
    fun usage(
        accommodationId: String,
        from: LocalDate,
        to: LocalDate,
    ): List<VoucherUsageFact>
}

fun interface ReportingEinvoices {
    fun invoices(
        accommodationId: String,
        from: LocalDate,
        to: LocalDate,
        pendingBefore: Instant?,
    ): InvoiceFacts
}

fun interface ReportingTasks {
    /**
     * Open tasks per category and the oldest open [staleCategories] tasks created before [staleBefore]; with [openAt]
     * the stale tasks are those still open at that instant.
     */
    fun open(
        accommodationId: String,
        staleCategories: Set<String>,
        staleBefore: Instant,
        openAt: Instant?,
    ): OpenTaskFacts
}

fun interface ReportingStaff {
    /** Display names of the staff of the accommodation among [staffIds]; unknown ids are absent. */
    fun names(
        accommodationId: String,
        staffIds: Set<String>,
    ): Map<String, String>
}

fun interface ReportingStays {
    /** Rooms among [roomIds] holding a guest stay window that contains [at]. */
    fun roomsWithStay(
        accommodationId: String,
        roomIds: Set<String>,
        at: Instant,
    ): Set<String>
}

fun interface ReportWorkbook {
    fun render(report: Report): ByteArray
}
