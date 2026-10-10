package com.diid.stayflow.booking.adapter.inbound.web

import com.diid.stayflow.booking.adapter.inbound.web.mapper.response
import com.diid.stayflow.booking.adapter.inbound.web.request.CancelBookingRequest
import com.diid.stayflow.booking.adapter.inbound.web.request.CreateBookingRequest
import com.diid.stayflow.booking.adapter.inbound.web.request.UpdateBookingRequest
import com.diid.stayflow.booking.adapter.inbound.web.request.WalkInBookingRequest
import com.diid.stayflow.booking.adapter.inbound.web.response.RoomAvailabilityListResponse
import com.diid.stayflow.booking.application.command.CancelBookingCommand
import com.diid.stayflow.booking.application.command.ConfirmBookingCommand
import com.diid.stayflow.booking.application.command.CreateBookingCommand
import com.diid.stayflow.booking.application.command.CreateWalkInBookingCommand
import com.diid.stayflow.booking.application.command.ReinstateBookingCommand
import com.diid.stayflow.booking.application.command.ReinstateBookingRoomCommand
import com.diid.stayflow.booking.application.command.UpdateBookingCommand
import com.diid.stayflow.booking.application.port.inbound.CancelBookingUseCase
import com.diid.stayflow.booking.application.port.inbound.ConfirmBookingUseCase
import com.diid.stayflow.booking.application.port.inbound.CreateBookingUseCase
import com.diid.stayflow.booking.application.port.inbound.CreateWalkInBookingUseCase
import com.diid.stayflow.booking.application.port.inbound.ListBookingsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadAvailabilityUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadBookingUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadTapeChartUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadUnassignedRoomsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReinstateBookingRoomUseCase
import com.diid.stayflow.booking.application.port.inbound.ReinstateBookingUseCase
import com.diid.stayflow.booking.application.port.inbound.UpdateBookingUseCase
import com.diid.stayflow.booking.application.query.AvailabilityQuery
import com.diid.stayflow.booking.application.query.BookingQuery
import com.diid.stayflow.booking.application.query.ListBookingsQuery
import com.diid.stayflow.booking.application.query.TapeChartQuery
import com.diid.stayflow.booking.application.query.UnassignedRoomsQuery
import com.diid.stayflow.booking.domain.exception.invalidField
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.time.Instant
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.format.DateTimeParseException

@RestController
@RequestMapping("/api/booking/accommodations/{accommodationId}")
class BookingController(
    private val list: ListBookingsUseCase,
    private val read: ReadBookingUseCase,
    private val availability: ReadAvailabilityUseCase,
    private val tapeChart: ReadTapeChartUseCase,
    private val unassignedRooms: ReadUnassignedRoomsUseCase,
    private val create: CreateBookingUseCase,
    private val walkIn: CreateWalkInBookingUseCase,
    private val receiveWalkIn: com.diid.stayflow.booking.application.port.inbound.ReceiveWalkInUseCase,
    private val update: UpdateBookingUseCase,
    private val previewUpdate: com.diid.stayflow.booking.application.port.inbound.PreviewBookingUpdateUseCase,
    private val confirm: ConfirmBookingUseCase,
    private val cancel: CancelBookingUseCase,
    private val reinstate: ReinstateBookingUseCase,
    private val reinstateRoom: ReinstateBookingRoomUseCase,
) {
    /**
     * [from]/[to] are inclusive business dates the stay overlaps; [guestId] is the booker or an occupant;
     * [includeOverdue] also lists in-house stays past their check-out, first and longest overdue first;
     * [roomTypeId] keeps bookings holding a room of that type.
     */
    @GetMapping("/bookings")
    fun list(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) status: String?,
        @RequestParam(required = false) source: String?,
        @RequestParam(required = false) from: String?,
        @RequestParam(required = false) to: String?,
        @RequestParam(required = false) guestId: String?,
        @RequestParam(required = false) q: String?,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
        @RequestParam(defaultValue = "false") includeOverdue: Boolean,
        @RequestParam(defaultValue = "false") checkoutPending: Boolean,
        @RequestParam(required = false) roomTypeId: String?,
    ) = list
        .execute(
            ListBookingsQuery(
                accommodationId,
                status,
                source,
                date(from, "from"),
                date(to, "to"),
                guestId,
                q,
                page,
                size,
                includeOverdue,
                checkoutPending,
                roomTypeId,
            ),
        ).response()

    @GetMapping("/bookings/{bookingId}")
    fun read(
        @PathVariable accommodationId: String,
        @PathVariable bookingId: String,
    ) = read.execute(BookingQuery(accommodationId, bookingId)).response()

    @GetMapping("/availability")
    fun availability(
        @PathVariable accommodationId: String,
        @RequestParam checkIn: String,
        @RequestParam checkOut: String,
        @RequestParam(required = false) roomTypeId: String?,
    ) = availability
        .execute(AvailabilityQuery(accommodationId, instant(checkIn, "checkIn"), instant(checkOut, "checkOut"), roomTypeId))
        .let { rooms -> RoomAvailabilityListResponse(rooms.map { it.response() }) }

    @GetMapping("/tape-chart")
    fun tapeChart(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) from: String?,
        @RequestParam(required = false) to: String?,
    ) = tapeChart.execute(TapeChartQuery(accommodationId, date(from, "from"), date(to, "to"))).response()

    @GetMapping("/unassigned-rooms")
    fun unassignedRooms(
        @PathVariable accommodationId: String,
    ) = unassignedRooms.execute(UnassignedRoomsQuery(accommodationId)).response()

    @PostMapping("/bookings")
    @ResponseStatus(HttpStatus.CREATED)
    fun create(
        @PathVariable accommodationId: String,
        @RequestBody request: CreateBookingRequest,
        @RequestHeader("Idempotency-Key") idempotencyKey: String,
    ) = create
        .execute(
            CreateBookingCommand(
                accommodationId,
                request.bookerGuestId,
                request.booker,
                request.checkIn,
                request.checkOut,
                request.source,
                request.rooms,
                request.voucherCode,
                request.status,
                request.note,
                request.bookingForOther,
                request.stayingGuestId,
                request.stayingGuest,
                idempotencyKey,
            ),
        ).response()

    @PostMapping("/bookings/walk-in/check-in")
    @ResponseStatus(HttpStatus.CREATED)
    fun receiveWalkIn(
        @PathVariable accommodationId: String,
        @RequestBody request: com.diid.stayflow.booking.adapter.inbound.web.request.ReceiveWalkInRequest,
    ) = receiveWalkIn
        .execute(
            com.diid.stayflow.booking.application.command.ReceiveWalkInCommand(
                CreateWalkInBookingCommand(
                    accommodationId,
                    request.booking.bookerGuestId,
                    request.booking.booker,
                    request.booking.checkOut,
                    null,
                    request.booking.note,
                    request.booking.ratePlan,
                ),
                request.groupCode,
                request.allocations,
                request.applyEarlySurcharge,
                request.bookerIdentityId,
                request.paymentMode,
                request.processCaseId,
            ),
        ).response()

    @PostMapping("/bookings/walk-in")
    @ResponseStatus(HttpStatus.CREATED)
    fun walkIn(
        @PathVariable accommodationId: String,
        @RequestBody request: WalkInBookingRequest,
    ) = walkIn
        .execute(
            CreateWalkInBookingCommand(
                accommodationId,
                request.bookerGuestId,
                request.booker,
                request.checkOut,
                request.roomIds,
                request.note,
                request.ratePlan,
            ),
        ).response()

    @PostMapping("/bookings/{bookingId}/preview-update")
    fun previewUpdate(
        @PathVariable accommodationId: String,
        @PathVariable bookingId: String,
        @RequestBody request: UpdateBookingRequest,
    ) = previewUpdate.preview(request.command(accommodationId, bookingId)).response()

    @PatchMapping("/bookings/{bookingId}")
    fun update(
        @PathVariable accommodationId: String,
        @PathVariable bookingId: String,
        @RequestBody request: UpdateBookingRequest,
    ) = update.execute(request.command(accommodationId, bookingId)).response()

    private fun UpdateBookingRequest.command(
        accommodationId: String,
        bookingId: String,
    ) = UpdateBookingCommand(
        accommodationId,
        bookingId,
        version,
        checkIn,
        checkOut,
        source,
        note,
        voucherCode,
        rooms,
        bookerGuestId,
        booker,
        bookingForOther,
        stayingGuestId,
        stayingGuest,
        confirmationToken,
    )

    @PostMapping("/bookings/{bookingId}/confirm")
    fun confirm(
        @PathVariable accommodationId: String,
        @PathVariable bookingId: String,
    ) = confirm.execute(ConfirmBookingCommand(accommodationId, bookingId)).response()

    @PostMapping("/bookings/{bookingId}/cancel")
    fun cancel(
        @PathVariable accommodationId: String,
        @PathVariable bookingId: String,
        @RequestBody request: CancelBookingRequest,
    ) = cancel.execute(CancelBookingCommand(accommodationId, bookingId, request.reason)).response()

    /** B36: a no-show the guest turned up for after all, on the business date it was posted. */
    @PostMapping("/bookings/{bookingId}/reinstate")
    fun reinstate(
        @PathVariable accommodationId: String,
        @PathVariable bookingId: String,
    ) = reinstate.execute(ReinstateBookingCommand(accommodationId, bookingId)).response()

    /** B79: one no-show room of an in-house booking whose guests turned up after all, on the business date it was posted. */
    @PostMapping("/bookings/{bookingId}/rooms/{bookingRoomId}/reinstate")
    fun reinstateRoom(
        @PathVariable accommodationId: String,
        @PathVariable bookingId: String,
        @PathVariable bookingRoomId: String,
    ) = reinstateRoom.execute(ReinstateBookingRoomCommand(accommodationId, bookingId, bookingRoomId)).response()

    private fun instant(
        value: String,
        field: String,
    ): Instant =
        try {
            OffsetDateTime.parse(value).toInstant()
        } catch (failure: DateTimeParseException) {
            invalidField(field, "$field must be an ISO-8601 instant with offset")
        }

    private fun date(
        value: String?,
        field: String,
    ): LocalDate? =
        value?.let {
            try {
                LocalDate.parse(it)
            } catch (failure: DateTimeParseException) {
                invalidField(field, "$field must be an ISO-8601 date")
            }
        }
}
