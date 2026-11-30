package com.diid.stayflow.billing.adapter.inbound.web

import com.diid.stayflow.billing.adapter.inbound.web.mapper.response
import com.diid.stayflow.billing.adapter.inbound.web.request.AdjustFolioRequest
import com.diid.stayflow.billing.adapter.inbound.web.request.RecordPaymentRequest
import com.diid.stayflow.billing.adapter.inbound.web.request.RefundPaymentRequest
import com.diid.stayflow.billing.adapter.inbound.web.request.TransferToReceivableRequest
import com.diid.stayflow.billing.application.command.FolioAdjustmentCommand
import com.diid.stayflow.billing.application.command.FolioPaymentCommand
import com.diid.stayflow.billing.application.port.inbound.AdjustFolioByIdUseCase
import com.diid.stayflow.billing.application.port.inbound.FindReceivablePartiesUseCase
import com.diid.stayflow.billing.application.port.inbound.ReadBookingFoliosUseCase
import com.diid.stayflow.billing.application.port.inbound.ReadReservationFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.RecordFolioPaymentUseCase
import com.diid.stayflow.billing.application.query.FindReceivablePartiesQuery
import com.diid.stayflow.billing.application.query.FolioQuery
import com.diid.stayflow.billing.application.query.ReservationFolioQuery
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
@RequestMapping("/api/billing/accommodations/{accommodationId}")
class ReservationFolioController(
    private val read: ReadReservationFolioUseCase,
    private val readBooking: ReadBookingFoliosUseCase,
    private val pay: RecordFolioPaymentUseCase,
    private val adjust: AdjustFolioByIdUseCase,
    private val parties: FindReceivablePartiesUseCase,
) {
    @GetMapping("/reservations/{reservationId}/folio")
    fun read(
        @PathVariable accommodationId: String,
        @PathVariable reservationId: String,
    ) = ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(
        read.execute(ReservationFolioQuery(accommodationId, reservationId)).response(),
    )

    @GetMapping("/bookings/{bookingId}/folios")
    fun readBooking(
        @PathVariable accommodationId: String,
        @PathVariable bookingId: String,
    ) = ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(
        readBooking.execute(FolioQuery(accommodationId, bookingId)).response(),
    )

    @GetMapping("/receivable-parties")
    fun receivableParties(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) q: String?,
        @RequestParam(defaultValue = "20") size: Int,
    ) = ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(
        parties.execute(FindReceivablePartiesQuery(accommodationId, q, size)).response(),
    )

    @PostMapping("/folios/{folioId}/adjustments")
    @ResponseStatus(HttpStatus.CREATED)
    fun adjust(
        @PathVariable accommodationId: String,
        @PathVariable folioId: String,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody request: AdjustFolioRequest,
    ) = adjust
        .execute(FolioAdjustmentCommand(accommodationId, folioId, request.amount, request.reason, key, request.reservationId))
        .response()

    @PostMapping("/folios/{folioId}/payments")
    @ResponseStatus(HttpStatus.CREATED)
    fun pay(
        @PathVariable accommodationId: String,
        @PathVariable folioId: String,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody request: RecordPaymentRequest,
        @RequestParam(required = false) reservationId: String?,
    ) = pay
        .execute(
            FolioPaymentCommand(
                accommodationId,
                folioId,
                key,
                request.amount,
                request.method,
                request.reference,
                request.note,
                reservationId = reservationId,
            ),
        ).response()

    @PostMapping("/folios/{folioId}/refunds")
    @ResponseStatus(HttpStatus.CREATED)
    fun refund(
        @PathVariable accommodationId: String,
        @PathVariable folioId: String,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody request: RefundPaymentRequest,
        @RequestParam(required = false) reservationId: String?,
    ) = pay
        .execute(
            FolioPaymentCommand(
                accommodationId,
                folioId,
                key,
                request.amount,
                request.method,
                null,
                request.reason,
                refund = true,
                sourcePaymentId = request.sourcePaymentId,
                reservationId = reservationId,
            ),
        ).response()

    @PostMapping("/folios/{folioId}/receivable-transfers")
    @ResponseStatus(HttpStatus.CREATED)
    fun transfer(
        @PathVariable accommodationId: String,
        @PathVariable folioId: String,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody request: TransferToReceivableRequest,
        @RequestParam(required = false) reservationId: String?,
    ) = pay
        .execute(
            FolioPaymentCommand(
                accommodationId,
                folioId,
                key,
                request.amount,
                "DIRECT_BILL",
                null,
                request.note,
                debtor = request.partyName,
                reservationId = reservationId,
                contactName = request.contactName,
                contactPhone = request.contactPhone,
                contactEmail = request.contactEmail,
            ),
        ).response()
}
