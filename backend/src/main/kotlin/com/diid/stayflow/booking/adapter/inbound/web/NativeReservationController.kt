package com.diid.stayflow.booking.adapter.inbound.web

import com.diid.stayflow.booking.adapter.inbound.web.mapper.ReservationWebMapper
import com.diid.stayflow.booking.adapter.inbound.web.mapper.response
import com.diid.stayflow.booking.adapter.inbound.web.request.CheckoutReservationRequest
import com.diid.stayflow.booking.adapter.inbound.web.request.ExtendManagedReservationRequest
import com.diid.stayflow.booking.adapter.inbound.web.request.MoveManagedReservationRequest
import com.diid.stayflow.booking.adapter.inbound.web.request.ReceiveReservationRequest
import com.diid.stayflow.booking.adapter.inbound.web.response.ReceivedReservationResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.ReservationCheckoutPreviewResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.ReservationCheckoutResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.ReservationQrResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.contextResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.managedResponse
import com.diid.stayflow.booking.application.command.CheckoutReservationCommand
import com.diid.stayflow.booking.application.command.ExtendReservationCommand
import com.diid.stayflow.booking.application.command.MoveReservationCommand
import com.diid.stayflow.booking.application.command.ReceiveReservationCommand
import com.diid.stayflow.booking.application.port.inbound.CancelReservationCheckoutUseCase
import com.diid.stayflow.booking.application.port.inbound.CheckoutReservationUseCase
import com.diid.stayflow.booking.application.port.inbound.ExtendReservationUseCase
import com.diid.stayflow.booking.application.port.inbound.ListManagedReservationsUseCase
import com.diid.stayflow.booking.application.port.inbound.MoveReservationUseCase
import com.diid.stayflow.booking.application.port.inbound.PrintReservationCheckoutInvoiceUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadManagedReservationUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadReservationCheckoutPreviewUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadReservationCheckoutUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadReservationContextUseCase
import com.diid.stayflow.booking.application.port.inbound.ReceiveReservationUseCase
import com.diid.stayflow.booking.application.port.inbound.RequestReservationCheckoutInspectionUseCase
import com.diid.stayflow.booking.application.port.inbound.SkipReservationCheckoutInspectionUseCase
import com.diid.stayflow.booking.application.query.ManagedReservationQuery
import com.diid.stayflow.booking.application.query.ManagedReservationsQuery
import com.diid.stayflow.booking.application.query.ReservationContextQuery
import com.diid.stayflow.booking.application.result.ReservationCheckoutPreviewResult
import org.springframework.http.CacheControl
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/booking/accommodations/{accommodationId}/reservations")
class NativeReservationController(
    private val receive: ReceiveReservationUseCase,
    private val mapper: ReservationWebMapper,
    private val checkout: CheckoutReservationUseCase,
    private val management: ReadManagedReservationUseCase,
    private val managedList: ListManagedReservationsUseCase,
    private val extend: ExtendReservationUseCase,
    private val move: MoveReservationUseCase,
    private val checkoutPreview: ReadReservationCheckoutPreviewUseCase,
    private val inspectionRequested: RequestReservationCheckoutInspectionUseCase,
    private val inspectionSkipped: SkipReservationCheckoutInspectionUseCase,
    private val invoicePrinted: PrintReservationCheckoutInvoiceUseCase,
    private val checkoutRead: ReadReservationCheckoutUseCase,
    private val checkoutCancel: CancelReservationCheckoutUseCase,
    private val context: ReadReservationContextUseCase,
) {
    @GetMapping("/context")
    fun context(
        @PathVariable accommodationId: String,
    ) = ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(
        context.execute(ReservationContextQuery(accommodationId)).contextResponse(),
    )

    @GetMapping("/managed")
    fun managed(
        @PathVariable accommodationId: String,
        @RequestParam(defaultValue = "true") inHouse: Boolean,
        @RequestParam(defaultValue = "0") offset: Int,
        @RequestParam(defaultValue = "100") limit: Int,
        @RequestParam(defaultValue = "false") checkoutPending: Boolean,
    ) = ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(
        managedList.execute(ManagedReservationsQuery(accommodationId, inHouse, offset, limit, checkoutPending)).managedResponse(),
    )

    @GetMapping("/{reservationId}/management")
    fun management(
        @PathVariable accommodationId: String,
        @PathVariable reservationId: String,
    ) = ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(
        management.execute(ManagedReservationQuery(accommodationId, reservationId)).managedResponse(),
    )

    @PostMapping("/{reservationId}/extend")
    fun extend(
        @PathVariable accommodationId: String,
        @PathVariable reservationId: String,
        @RequestBody request: ExtendManagedReservationRequest,
    ) = extend.execute(ExtendReservationCommand(accommodationId, reservationId, request.checkOut)).managedResponse()

    @PostMapping("/{reservationId}/move")
    fun move(
        @PathVariable accommodationId: String,
        @PathVariable reservationId: String,
        @RequestBody request: MoveManagedReservationRequest,
    ) = move
        .execute(
            MoveReservationCommand(
                accommodationId,
                reservationId,
                request.roomId,
                request.reason,
                request.rerate,
            ),
        ).managedResponse()

    @GetMapping("/{reservationId}/checkout/preview")
    fun checkoutPreview(
        @PathVariable accommodationId: String,
        @PathVariable reservationId: String,
    ) = checkoutPreview.preview(accommodationId, reservationId).noStore()

    /** Reception sends this stay's room to inspection before the fees (no body: mobile POSTs carry none). */
    @PostMapping("/{reservationId}/checkout/inspection-requested")
    fun requestInspection(
        @PathVariable accommodationId: String,
        @PathVariable reservationId: String,
    ) = inspectionRequested.requestInspection(accommodationId, reservationId).noStore()

    /** Reception goes on to the fees without inspecting; a sent inspection still open is cancelled. */
    @PostMapping("/{reservationId}/checkout/inspection-skipped")
    fun skipInspection(
        @PathVariable accommodationId: String,
        @PathVariable reservationId: String,
    ) = inspectionSkipped.skipInspection(accommodationId, reservationId).noStore()

    /** Reception printed the invoice of this stay's checkout; nothing is stored, the checkout process observes it. */
    @PostMapping("/{reservationId}/checkout/invoice-printed")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun printInvoice(
        @PathVariable accommodationId: String,
        @PathVariable reservationId: String,
    ) = invoicePrinted.printInvoice(accommodationId, reservationId)

    private fun ReservationCheckoutPreviewResult.noStore() =
        ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(
            ReservationCheckoutPreviewResponse(
                reservationId,
                state,
                folioId,
                balance,
                settlementReservationId,
                inspectionTaskId,
                inspectionRequired,
                inspectionCompletedAt,
                reviewNote,
                reviewedAt,
                reviewVersion,
                policyCode,
                policyParams,
                triggerSource,
                overdue?.response(),
                mustSettle,
            ),
        )

    @GetMapping("/{reservationId}/checkout")
    fun checkoutRead(
        @PathVariable accommodationId: String,
        @PathVariable reservationId: String,
    ) = checkoutRead
        .read(
            accommodationId,
            reservationId,
        )?.let { ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(it.response()) }
        ?: ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build()

    @PostMapping("/{reservationId}/checkout/cancel")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun checkoutCancel(
        @PathVariable accommodationId: String,
        @PathVariable reservationId: String,
    ) = checkoutCancel.cancel(accommodationId, reservationId)

    @PostMapping("/{reservationId}/checkout")
    fun checkout(
        @PathVariable accommodationId: String,
        @PathVariable reservationId: String,
        @RequestBody request: CheckoutReservationRequest,
    ): ReservationCheckoutResponse {
        val result =
            checkout.execute(
                CheckoutReservationCommand(
                    accommodationId,
                    reservationId,
                    request.keyReturned,
                    request.applyLateSurcharge,
                    request.confirmEarlyDeparture,
                    request.extras,
                    request.reviewNote,
                    request.expectedReviewVersion,
                ),
            )
        return ReservationCheckoutResponse(
            result.reservationId,
            result.state,
            result.folioId,
            result.balance,
            result.settlementReservationId,
            result.inspectionTaskId,
        )
    }

    @PostMapping("/walk-in")
    fun receive(
        @PathVariable accommodationId: String,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody request: ReceiveReservationRequest,
    ): ResponseEntity<ReceivedReservationResponse> {
        val result =
            receive.execute(
                ReceiveReservationCommand(
                    accommodationId,
                    request.roomId,
                    request.checkOut,
                    request.ratePlan,
                    request.people,
                    request.checkinGroupCode,
                    request.sharedFolioId,
                    key,
                    request.applyEarlySurcharge,
                ),
            )
        return ResponseEntity.status(if (result.idempotent) 200 else 201).cacheControl(CacheControl.noStore()).body(
            ReceivedReservationResponse(
                mapper.response(result.reservation),
                result.folioId,
                result.credential?.let {
                    ReservationQrResponse(it.accessToken, it.expiresAt, it.guestUrl, it.reservationId)
                },
                result.idempotent,
            ),
        )
    }
}
