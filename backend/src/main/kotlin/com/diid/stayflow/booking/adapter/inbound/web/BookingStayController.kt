package com.diid.stayflow.booking.adapter.inbound.web

import com.diid.stayflow.booking.adapter.inbound.web.mapper.response
import com.diid.stayflow.booking.adapter.inbound.web.request.CheckInRoomRequest
import com.diid.stayflow.booking.adapter.inbound.web.request.CheckOutRoomRequest
import com.diid.stayflow.booking.adapter.inbound.web.request.MoveRoomRequest
import com.diid.stayflow.booking.adapter.inbound.web.request.RecordCheckoutChargesRequest
import com.diid.stayflow.booking.adapter.inbound.web.request.ReturnCheckoutKeyRequest
import com.diid.stayflow.booking.adapter.inbound.web.request.ReverseCheckInRequest
import com.diid.stayflow.booking.adapter.inbound.web.response.CheckInResponse
import com.diid.stayflow.booking.application.command.CancelCheckoutCommand
import com.diid.stayflow.booking.application.command.CheckInRoomCommand
import com.diid.stayflow.booking.application.command.CheckOutRoomCommand
import com.diid.stayflow.booking.application.command.CheckoutStepCommand
import com.diid.stayflow.booking.application.command.MoveRoomCommand
import com.diid.stayflow.booking.application.command.RecordCheckoutChargesCommand
import com.diid.stayflow.booking.application.command.ReturnCheckoutKeyCommand
import com.diid.stayflow.booking.application.command.ReverseCheckInCommand
import com.diid.stayflow.booking.application.port.inbound.AcceptCheckoutInspectionUseCase
import com.diid.stayflow.booking.application.port.inbound.CancelCheckoutUseCase
import com.diid.stayflow.booking.application.port.inbound.CheckInRoomUseCase
import com.diid.stayflow.booking.application.port.inbound.CheckOutRoomUseCase
import com.diid.stayflow.booking.application.port.inbound.FinalizeCheckoutUseCase
import com.diid.stayflow.booking.application.port.inbound.InitiateCheckoutUseCase
import com.diid.stayflow.booking.application.port.inbound.MarkCheckoutInvoicePrintedUseCase
import com.diid.stayflow.booking.application.port.inbound.MoveRoomUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadCheckoutUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadEarlyCheckInUseCase
import com.diid.stayflow.booking.application.port.inbound.RecordCheckoutChargesUseCase
import com.diid.stayflow.booking.application.port.inbound.RequestCheckoutInspectionUseCase
import com.diid.stayflow.booking.application.port.inbound.ReturnCheckoutKeyUseCase
import com.diid.stayflow.booking.application.port.inbound.ReverseCheckInUseCase
import com.diid.stayflow.booking.application.port.inbound.SkipCheckoutInspectionUseCase
import com.diid.stayflow.booking.application.query.BookingQuery
import com.diid.stayflow.booking.application.query.BookingRoomQuery
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

/**
 * Contract 03 §5 check-in of one room (and its early check-in quote), check-out, move and reversed check-in of one
 * in-house room, and
 * the checkout workflow; checkout steps take no body except charges.
 */
@RestController
@RequestMapping("/api/booking/accommodations/{accommodationId}/bookings/{bookingId}")
class BookingStayController(
    private val checkIn: CheckInRoomUseCase,
    private val earlyCheckIn: ReadEarlyCheckInUseCase,
    private val readCheckout: ReadCheckoutUseCase,
    private val initiate: InitiateCheckoutUseCase,
    private val inspectionAccepted: AcceptCheckoutInspectionUseCase,
    private val inspectionRequested: RequestCheckoutInspectionUseCase,
    private val inspectionSkipped: SkipCheckoutInspectionUseCase,
    private val charges: RecordCheckoutChargesUseCase,
    private val invoicePrinted: MarkCheckoutInvoicePrintedUseCase,
    private val keyReturned: ReturnCheckoutKeyUseCase,
    private val finalize: FinalizeCheckoutUseCase,
    private val checkOutRoom: CheckOutRoomUseCase,
    private val moveRoom: MoveRoomUseCase,
    private val reverseCheckIn: ReverseCheckInUseCase,
    private val cancel: CancelCheckoutUseCase,
) {
    /** The answer carries the guest's access token, so it is never cached. */
    @PostMapping("/rooms/{bookingRoomId}/check-in")
    fun checkIn(
        @PathVariable accommodationId: String,
        @PathVariable bookingId: String,
        @PathVariable bookingRoomId: String,
        @RequestBody request: CheckInRoomRequest,
    ): ResponseEntity<CheckInResponse> =
        ResponseEntity
            .ok()
            .cacheControl(CacheControl.noStore())
            .body(
                checkIn
                    .execute(
                        CheckInRoomCommand(
                            accommodationId,
                            bookingId,
                            bookingRoomId,
                            request.roomId,
                            request.people,
                            request.checkinGroupCode,
                            request.applyEarlySurcharge,
                            request.paymentMode,
                            request.processCaseId,
                        ),
                    ).response(),
            )

    /** The early check-in surcharge if this room checked in now, shown before the clerk confirms (B34). */
    @GetMapping("/rooms/{bookingRoomId}/early-check-in")
    fun earlyCheckIn(
        @PathVariable accommodationId: String,
        @PathVariable bookingId: String,
        @PathVariable bookingRoomId: String,
    ) = earlyCheckIn.execute(BookingRoomQuery(accommodationId, bookingId, bookingRoomId)).response()

    /** B40: one in-house room leaves while others stay; CO-04: after its inspection, with its own EXTRA lines. */
    @PostMapping("/rooms/{bookingRoomId}/check-out")
    fun checkOutRoom(
        @PathVariable accommodationId: String,
        @PathVariable bookingId: String,
        @PathVariable bookingRoomId: String,
        @RequestBody request: CheckOutRoomRequest,
    ) = checkOutRoom
        .execute(
            CheckOutRoomCommand(
                accommodationId,
                bookingId,
                bookingRoomId,
                request.confirmEarlyDeparture,
                request.applyLateSurcharge,
                request.lines,
            ),
        ).response()

    /** CI-05 (OPERA Cloud Reverse Check In): an in-house room checked in today by mistake goes back to Due In. */
    @PostMapping("/rooms/{bookingRoomId}/check-in/reverse")
    fun reverseCheckIn(
        @PathVariable accommodationId: String,
        @PathVariable bookingId: String,
        @PathVariable bookingRoomId: String,
        @RequestBody request: ReverseCheckInRequest,
    ) = reverseCheckIn.execute(ReverseCheckInCommand(accommodationId, bookingId, bookingRoomId, request.roomStatus)).response()

    /** B39: an in-house room moves to another room. */
    @PostMapping("/rooms/{bookingRoomId}/move")
    fun moveRoom(
        @PathVariable accommodationId: String,
        @PathVariable bookingId: String,
        @PathVariable bookingRoomId: String,
        @RequestBody request: MoveRoomRequest,
    ) = moveRoom
        .execute(MoveRoomCommand(accommodationId, bookingId, bookingRoomId, request.roomId, request.reason, request.rerate))
        .response()

    @GetMapping("/checkout")
    fun checkout(
        @PathVariable accommodationId: String,
        @PathVariable bookingId: String,
    ) = readCheckout.execute(BookingQuery(accommodationId, bookingId)).response()

    @PostMapping("/checkout/initiate")
    fun initiate(
        @PathVariable accommodationId: String,
        @PathVariable bookingId: String,
    ) = initiate.execute(CheckoutStepCommand(accommodationId, bookingId)).response()

    @PostMapping("/checkout/inspection-accepted")
    fun acceptInspection(
        @PathVariable accommodationId: String,
        @PathVariable bookingId: String,
    ) = inspectionAccepted.execute(accommodationId, bookingId).response()

    /** The desk sends every in-house room to inspection (no body: mobile POSTs carry none). */
    @PostMapping("/checkout/inspection-requested")
    fun requestInspection(
        @PathVariable accommodationId: String,
        @PathVariable bookingId: String,
    ) = inspectionRequested.execute(CheckoutStepCommand(accommodationId, bookingId)).response()

    /** The desk goes on to the fees without inspecting. */
    @PostMapping("/checkout/inspection-skipped")
    fun skipInspection(
        @PathVariable accommodationId: String,
        @PathVariable bookingId: String,
    ) = inspectionSkipped.execute(CheckoutStepCommand(accommodationId, bookingId)).response()

    @PostMapping("/checkout/charges")
    fun charges(
        @PathVariable accommodationId: String,
        @PathVariable bookingId: String,
        @RequestBody request: RecordCheckoutChargesRequest,
    ) = charges
        .execute(
            RecordCheckoutChargesCommand(
                accommodationId,
                bookingId,
                request.lines,
                request.applyLateSurcharge,
                request.confirmEarlyDeparture,
            ),
        ).response()

    @PostMapping("/checkout/invoice-printed")
    fun invoicePrinted(
        @PathVariable accommodationId: String,
        @PathVariable bookingId: String,
    ) = invoicePrinted.execute(CheckoutStepCommand(accommodationId, bookingId)).response()

    /**
     * The body is optional: `confirmEarlyDeparture` only answers BOOKING_EARLY_DEPARTURE_CONFIRM_REQUIRED (B30),
     * `applyLateSurcharge` BOOKING_LATE_SURCHARGE_CONFIRM_REQUIRED (CO-08).
     */
    @PostMapping("/checkout/key-returned")
    fun keyReturned(
        @PathVariable accommodationId: String,
        @PathVariable bookingId: String,
        @RequestBody(required = false) request: ReturnCheckoutKeyRequest?,
    ) = keyReturned
        .execute(
            ReturnCheckoutKeyCommand(accommodationId, bookingId, request?.confirmEarlyDeparture, request?.applyLateSurcharge),
        ).response()

    @PostMapping("/checkout/finalize")
    fun finalize(
        @PathVariable accommodationId: String,
        @PathVariable bookingId: String,
    ) = finalize.execute(CheckoutStepCommand(accommodationId, bookingId)).response()

    /**
     * B73: cancels a checkout not finalized yet (room checkout requests too), or with [bookingRoomId] only that room's
     * guest checkout request; a repeat answers the state unchanged. A query parameter, not a body: mobile POSTs send none.
     */
    @PostMapping("/checkout/cancel")
    fun cancel(
        @PathVariable accommodationId: String,
        @PathVariable bookingId: String,
        @RequestParam(required = false) bookingRoomId: String?,
    ) = cancel.execute(CancelCheckoutCommand(accommodationId, bookingId, bookingRoomId)).response()
}
