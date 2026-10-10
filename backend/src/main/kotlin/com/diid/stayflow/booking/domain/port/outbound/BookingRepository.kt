package com.diid.stayflow.booking.domain.port.outbound

import com.diid.stayflow.booking.domain.model.Booking
import com.diid.stayflow.booking.domain.model.BookingAttentionClaim
import com.diid.stayflow.booking.domain.model.BookingCheckout
import com.diid.stayflow.booking.domain.model.BookingHistoryEntry
import com.diid.stayflow.booking.domain.model.BookingJobCandidate
import com.diid.stayflow.booking.domain.model.BookingJobCursor
import com.diid.stayflow.booking.domain.model.BookingOccupant
import com.diid.stayflow.booking.domain.model.BookingPage
import com.diid.stayflow.booking.domain.model.BookingRoom
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.BookingSearch
import com.diid.stayflow.booking.domain.model.BookingStatus
import com.diid.stayflow.booking.domain.model.ReleasedStay
import com.diid.stayflow.booking.domain.model.RoomClaim
import com.diid.stayflow.booking.domain.model.RoomMove
import com.diid.stayflow.booking.domain.model.RoomTypeClaim
import com.diid.stayflow.booking.domain.model.UnassignedBookingRooms
import java.time.Instant
import java.time.LocalDate

/** Every read and write is scoped by accommodation. */
interface BookingRepository {
    fun find(
        accommodationId: String,
        id: String,
        lock: Boolean = false,
    ): Booking?

    fun insert(booking: Booking)

    /** Writes [booking] over version `booking.version - 1`; false when another writer got there first. */
    fun update(booking: Booking): Boolean

    /** Highest sequence used under a code [prefix] such as `BK26-`, 0 when none. */
    fun lastCodeSequence(
        accommodationId: String,
        prefix: String,
    ): Int

    fun rooms(
        accommodationId: String,
        bookingIds: Collection<String>,
    ): List<BookingRoom>

    fun insertRoom(room: BookingRoom)

    fun updateRoom(room: BookingRoom)

    /**
     * Reverse Check In: the PENDING row of [stay] drops its stay (code, guest access window, occupancy and checkout marks)
     * and is a plain booking row again, expiring at [ReleasedStay.expiresAt]; the row id stays, so its tasks keep their key.
     * Only a PENDING booking row is written.
     */
    fun releaseStay(stay: ReleasedStay)

    fun findStayRoom(
        accommodationId: String,
        reservationId: String,
    ): BookingRoom?

    /** When the booking room behind [reservationId] last checked in; null for a hold or a row not checked in. */
    fun findAdmittedAt(
        accommodationId: String,
        reservationId: String,
    ): Instant?

    /** The ids among [reservationIds] that a booking row (any status) references: stays a check-in created. */
    fun ownedStays(
        accommodationId: String,
        reservationIds: Collection<String>,
    ): Set<String>

    /** The accommodation's bookings not yet checked in ([BookingStatus.editable]): HOLD or CONFIRMED. */
    fun awaitingArrival(accommodationId: String): List<Booking>

    /** Booking code by id of the [bookingIds] the accommodation has, whatever their status. */
    fun codes(
        accommodationId: String,
        bookingIds: Collection<String>,
    ): Map<String, String>

    fun checkouts(
        accommodationId: String,
        bookingIds: Collection<String>,
    ): List<BookingCheckout>

    fun findCheckout(
        accommodationId: String,
        bookingId: String,
        lock: Boolean = false,
    ): BookingCheckout?

    /**
     * When the guest first asked to check out, by booking id, for the [bookingIds] whose open checkout the guest started
     * or with an in-house room the guest asked to check out alone (B73).
     */
    fun guestCheckoutRequests(
        accommodationId: String,
        bookingIds: Collection<String>,
    ): Map<String, Instant>

    fun insertCheckout(checkout: BookingCheckout)

    fun updateCheckout(checkout: BookingCheckout)

    /** B73 cancelled checkout: the workflow row goes, so the next checkout starts over from initiate. */
    fun deleteCheckout(
        accommodationId: String,
        checkoutId: String,
    )

    fun appendHistory(entry: BookingHistoryEntry)

    /** B77: the room moves (`room_moved` history) of [bookingIds], oldest first. */
    fun roomMoves(
        accommodationId: String,
        bookingIds: Collection<String>,
    ): List<RoomMove>

    fun search(
        accommodationId: String,
        search: BookingSearch,
    ): BookingPage

    /**
     * Live rows holding a room over `[from, to)` (see [RoomClaim]); [roomIds] null means every room. Rows of
     * [excludeBookingId] are left out so an edit does not collide with itself.
     */
    fun claims(
        accommodationId: String,
        roomIds: Set<String>?,
        from: Instant,
        to: Instant,
        excludeBookingId: String?,
        now: Instant,
    ): List<RoomClaim>

    /** Today's live booking rows for dashboard attention, including rows whose physical room is still unassigned. */
    fun attentionClaims(
        accommodationId: String,
        from: Instant,
        to: Instant,
        now: Instant,
    ): List<BookingAttentionClaim>

    /**
     * Rows that were in house in their room at [at] by their own instants (checked in by then, not checked out before),
     * as in-house claims, whatever they are now; for a closed business day's night audit (R6-web-05).
     */
    fun inHouseAt(
        accommodationId: String,
        at: Instant,
    ): List<RoomClaim>

    /** Live rows of [roomTypeId], assigned or not, that may hold it over `[from, to)`; same exclusions as [claims]. */
    fun typeClaims(
        accommodationId: String,
        roomTypeId: String,
        from: Instant,
        to: Instant,
        excludeBookingId: String?,
        now: Instant,
    ): List<RoomTypeClaim>

    /**
     * Bookings whose stay overlaps `[from, to)` in any of [statuses]. R6-web-03: once [now] is past [from], a CHECKED_IN
     * booking still holding an IN_HOUSE room is kept after its check-out passed ([Booking.overdue]), since its guest is
     * still there.
     */
    fun overlapping(
        accommodationId: String,
        from: Instant,
        to: Instant,
        statuses: Set<BookingStatus>,
        now: Instant,
    ): List<Booking>

    /**
     * Rows without a room that are still to be handled: row [BookingRoomStatus.live] (PENDING or IN_HOUSE) of a booking in
     * [statuses], whatever their dates, ordered by the booking's check-in, then booking and row. Only the first [limit]
     * rows come back; `total` counts them all.
     */
    fun unassigned(
        accommodationId: String,
        statuses: Set<BookingStatus>,
        limit: Int,
    ): UnassignedBookingRooms

    /** Bookings touching the instant window or carrying a priced night in the inclusive local date range. */
    fun activity(
        accommodationId: String,
        from: Instant,
        to: Instant,
        pricedFrom: LocalDate,
        pricedTo: LocalDate,
    ): List<Booking>

    /** HOLD bookings with `hold_expires_at ≤ now`, all accommodations, ordered by expiry then id. */
    fun dueHolds(
        now: Instant,
        after: BookingJobCursor?,
        limit: Int,
    ): List<BookingJobCandidate>

    /**
     * Bookings past `check_in_at ≤ now` with rooms nobody arrived in: CONFIRMED without check-in, and CHECKED_IN with
     * PENDING rows. Ordered by check-in then id; the policy decides.
     */
    fun noShowCandidates(
        now: Instant,
        after: BookingJobCursor?,
        limit: Int,
    ): List<BookingJobCandidate>
}
