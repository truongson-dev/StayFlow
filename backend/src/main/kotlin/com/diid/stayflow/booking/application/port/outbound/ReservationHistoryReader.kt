package com.diid.stayflow.booking.application.port.outbound

import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import java.time.Instant

/** Admission snapshots known at a business instant, never inferred from today's room or deadline. */
interface ReservationHistoryReader {
    fun inHouseAt(
        accommodationId: String,
        at: Instant,
    ): List<HistoricalReservationWindow>

    fun windows(
        accommodationId: String,
        from: Instant,
        until: Instant,
        now: Instant,
    ): List<ReservationTimelineWindow>

    /** Includes each requested stay's first known room anchor even outside the query; callers filter rendered spans. */
    fun bookedWindows(
        accommodationId: String,
        reservationIds: Set<String>,
        from: Instant,
        until: Instant,
        now: Instant,
    ): List<ReservationTimelineWindow>

    fun coverageBetween(
        accommodationId: String,
        from: Instant,
        until: Instant,
    ): ReservationHistoryCoverage

    fun coverageAt(
        accommodationId: String,
        at: Instant,
    ): ReservationHistoryCoverage
}

data class HistoricalReservationWindow(
    val reservationId: String,
    val bookingId: String?,
    val code: String?,
    val roomId: String,
    val checkedInAt: Instant,
    val expiresAt: Instant,
)

/** A frozen migration baseline may be a best-effort view before knownFrom, never verified history. */
data class ReservationHistoryCoverage(
    val complete: Boolean,
    val knownFrom: Instant?,
)

/** A known physical room span. Overdue overlap extends to now without changing the accepted deadline. */
data class ReservationTimelineWindow(
    val reservationId: String,
    val code: String,
    val roomId: String,
    val roomTypeId: String,
    val status: BookingRoomStatus,
    val from: Instant,
    val until: Instant,
    val movedOut: Boolean,
    val overdue: Boolean,
    val historyComplete: Boolean,
    val historyKnownFrom: Instant? = null,
)
