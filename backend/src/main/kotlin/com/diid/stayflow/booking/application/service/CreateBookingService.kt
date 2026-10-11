package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.CreateBookingCommand
import com.diid.stayflow.booking.application.port.inbound.CreateBookingUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingCreationRecord
import com.diid.stayflow.booking.application.port.outbound.BookingCreationRequests
import com.diid.stayflow.booking.application.port.outbound.BookingLocks
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.result.BookingDetailResult
import com.diid.stayflow.booking.domain.exception.conflict
import com.diid.stayflow.booking.domain.exception.invalidField
import com.diid.stayflow.booking.domain.model.Booking
import com.diid.stayflow.booking.domain.model.BookingSource
import com.diid.stayflow.booking.domain.model.BookingStatus
import com.diid.stayflow.booking.domain.model.optionalText
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository

/**
 * `POST /bookings`: HOLD by default (expires after `booking.hold.holdMinutes`) or CONFIRMED at once. A booking created
 * CONFIRMED tells its guest by mail when the guest arrives after today ([BookingGuestNotices.created]).
 */
class CreateBookingService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val desk: BookingDesk,
    private val views: BookingViews,
    private val requests: BookingCreationRequests,
    private val locks: BookingLocks,
    private val bookings: BookingRepository,
    private val guests: BookingGuestNotices,
) : CreateBookingUseCase {
    override fun execute(command: CreateBookingCommand): BookingDetailResult =
        bookingOperation {
            val status = command.status?.let { BookingStatus.parse(it, "status") } ?: BookingStatus.HOLD
            if (status != BookingStatus.HOLD &&
                status != BookingStatus.CONFIRMED
            ) {
                invalidField("status", "A booking starts as HOLD or CONFIRMED")
            }
            val request =
                NewBooking(
                    command.bookerGuestId,
                    command.booker,
                    command.source?.let { BookingSource.parse(it, "source") } ?: BookingSource.DIRECT,
                    status,
                    stayInterval(command.checkIn, command.checkOut),
                    (command.rooms ?: invalidField("rooms", "rooms is required")).mapIndexed { index, room ->
                        RoomRequest("rooms[$index]", null, room.roomTypeId, room.roomId, room.ratePlan)
                    },
                    command.voucherCode?.trim()?.takeIf { it.isNotEmpty() },
                    optionalText(command.note, "note", Booking.NOTE_MAX),
                    bookingForOther = command.bookingForOther,
                    stayingGuestId = command.stayingGuestId,
                    stayingGuest = command.stayingGuest,
                )
            val scope = access.require(command.accommodationId, BookingPermission.BOOKING_CREATE, write = true)
            // Required, so a double submit replays the first booking instead of opening a second one.
            val key = command.idempotencyKey
            if (key.isBlank() || key.length > 200) invalidField("Idempotency-Key", "Submission key must contain 1 to 200 characters")
            val fingerprint = creationFingerprint(command)
            val id =
                work.execute {
                    val actor = scope.author()
                    locks.acquire(scope.id, "booking:create:${actor.type}:${actor.id}:$key")
                    requests.find(scope.id, actor, key)?.let { stored ->
                        if (stored.fingerprint != fingerprint) {
                            conflict("Submission key belongs to another request", "BOOKING_IDEMPOTENCY_CONFLICT")
                        }
                        return@execute stored.bookingId
                    }
                    val created = desk.open(scope, request, requireReady = false)
                    requests.insert(scope.id, actor, key, BookingCreationRecord(fingerprint, created))
                    // Only a new booking is announced; a replayed submission returned above.
                    bookings.find(scope.id, created, lock = false)?.let { guests.created(scope, it) }
                    created
                }
            views.detail(scope, id)
        }
}
