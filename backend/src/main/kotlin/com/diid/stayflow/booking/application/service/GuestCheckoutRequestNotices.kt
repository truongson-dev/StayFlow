package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.outbound.BookingActiveStaff
import com.diid.stayflow.booking.application.port.outbound.BookingJobFailures
import com.diid.stayflow.booking.application.port.outbound.BookingOnShiftStaff
import com.diid.stayflow.booking.application.port.outbound.BookingPermissionHolders
import com.diid.stayflow.booking.application.port.outbound.BookingRoomCatalog
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.port.outbound.CheckoutRequestNotice
import com.diid.stayflow.booking.application.port.outbound.CheckoutRequestNotifier
import com.diid.stayflow.booking.domain.model.BookingRoom
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import java.time.Duration
import java.time.Instant

/**
 * K4: a guest checkout request tells every active staff member on shift who holds `booking.stay.check_out`. B103: with
 * none of them on shift (a manager signed in without a shift is not on duty), it escalates to every active holder, on
 * or off shift, so the request is never silent. The key dedupes the push per workflow, or per room request (B73).
 * Runs after the request commits; any failure is reported and never reaches the guest.
 */
class GuestCheckoutRequestNotices(
    private val work: BookingUnitOfWork,
    private val bookings: BookingRepository,
    private val catalog: BookingRoomCatalog,
    private val onShift: BookingOnShiftStaff,
    private val holders: BookingPermissionHolders,
    private val active: BookingActiveStaff,
    private val notifier: CheckoutRequestNotifier,
    private val failures: BookingJobFailures,
) {
    /** The whole booking: the push lists every room still in house. */
    fun requested(
        accommodationId: String,
        bookingId: String,
        checkoutId: String,
        now: Instant,
    ) = notify(accommodationId, bookingId, "checkout-request:$checkoutId", now, null) { it.status == BookingRoomStatus.IN_HOUSE }

    /** B73: one room of the booking asked to leave alone; the push lists that room only and names it (B98). */
    fun roomRequested(
        accommodationId: String,
        bookingId: String,
        bookingRoomId: String,
        requestedAt: Instant,
    ) = notify(
        accommodationId,
        bookingId,
        "checkout-request:room:$bookingRoomId:${requestedAt.toEpochMilli()}",
        requestedAt,
        bookingRoomId,
    ) { it.id == bookingRoomId }

    /** Standalone walk-in notices navigate directly to the stay and never manufacture a booking link. */
    fun reservationRequested(
        accommodationId: String,
        reservationId: String,
        roomId: String,
        code: String,
        requestedAt: Instant,
    ) {
        try {
            val checkers = holders.ids(accommodationId, BookingPermission.STAY_CHECK_OUT)
            val staffIds = (onShift.ids(accommodationId, requestedAt) intersect checkers).ifEmpty { active.ids(accommodationId, checkers) }
            if (staffIds.isEmpty()) return
            val roomCodes = catalog.rooms(accommodationId, setOf(roomId)).map { it.roomCode }
            notifier.notify(
                CheckoutRequestNotice(
                    accommodationId,
                    "checkout-request:reservation:$reservationId:$requestedAt",
                    staffIds,
                    null,
                    code,
                    roomCodes,
                    requestedAt.plus(PUSH_TTL),
                    reservationId = reservationId,
                ),
            )
        } catch (failure: RuntimeException) {
            failures.report("guest-checkout-notice", reservationId, failure)
        }
    }

    private fun notify(
        accommodationId: String,
        bookingId: String,
        key: String,
        now: Instant,
        bookingRoomId: String?,
        listed: (BookingRoom) -> Boolean,
    ) {
        try {
            val checkers = holders.ids(accommodationId, BookingPermission.STAY_CHECK_OUT)
            val staffIds = (onShift.ids(accommodationId, now) intersect checkers).ifEmpty { active.ids(accommodationId, checkers) }
            if (staffIds.isEmpty()) return
            val (code, roomIds) =
                work.execute {
                    val booking = bookings.find(accommodationId, bookingId) ?: return@execute null
                    val rooms = bookings.rooms(accommodationId, listOf(bookingId)).filter(listed)
                    booking.code to rooms.mapNotNull { it.roomId }.toSet()
                } ?: return
            val roomCodes = if (roomIds.isEmpty()) emptyList() else catalog.rooms(accommodationId, roomIds).map { it.roomCode }.sorted()
            notifier.notify(
                CheckoutRequestNotice(accommodationId, key, staffIds, bookingId, code, roomCodes, now.plus(PUSH_TTL), bookingRoomId),
            )
        } catch (failure: RuntimeException) {
            failures.report("guest-checkout-notice", bookingId, failure)
        }
    }

    private companion object {
        val PUSH_TTL: Duration = Duration.ofHours(12)
    }
}
