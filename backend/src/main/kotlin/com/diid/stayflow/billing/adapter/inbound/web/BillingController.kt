package com.diid.stayflow.billing.adapter.inbound.web

import com.diid.stayflow.billing.adapter.inbound.web.mapper.response
import com.diid.stayflow.billing.adapter.inbound.web.request.AdjustFolioRequest
import com.diid.stayflow.billing.adapter.inbound.web.request.RecordPaymentRequest
import com.diid.stayflow.billing.adapter.inbound.web.request.RefundPaymentRequest
import com.diid.stayflow.billing.adapter.inbound.web.request.TransferToReceivableRequest
import com.diid.stayflow.billing.application.command.AdjustFolioCommand
import com.diid.stayflow.billing.application.command.RecordPaymentCommand
import com.diid.stayflow.billing.application.command.RefundPaymentCommand
import com.diid.stayflow.billing.application.command.TransferToReceivableCommand
import com.diid.stayflow.billing.application.port.inbound.AdjustFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.ReadFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.RecordPaymentUseCase
import com.diid.stayflow.billing.application.port.inbound.RefundPaymentUseCase
import com.diid.stayflow.billing.application.port.inbound.TransferToReceivableUseCase
import com.diid.stayflow.billing.application.query.FolioQuery
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/billing/accommodations/{accommodationId}/bookings/{bookingId}")
class BillingController(
    private val read: ReadFolioUseCase,
    private val adjust: AdjustFolioUseCase,
    private val pay: RecordPaymentUseCase,
    private val refund: RefundPaymentUseCase,
    private val transfer: TransferToReceivableUseCase,
) {
    @GetMapping("/folio")
    fun folio(
        @PathVariable accommodationId: String,
        @PathVariable bookingId: String,
    ) = read.execute(FolioQuery(accommodationId, bookingId)).response()

    @PostMapping("/folio/adjustments")
    @ResponseStatus(HttpStatus.CREATED)
    fun adjust(
        @PathVariable accommodationId: String,
        @PathVariable bookingId: String,
        @RequestBody request: AdjustFolioRequest,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
    ) = adjust
        .execute(AdjustFolioCommand(accommodationId, bookingId, request.amount, request.reason, idempotencyKey, request.reservationId))
        .response()

    /** A replay with the same `Idempotency-Key` and body returns the stored payment with `idempotent = true`. */
    @PostMapping("/payments")
    @ResponseStatus(HttpStatus.CREATED)
    fun pay(
        @PathVariable accommodationId: String,
        @PathVariable bookingId: String,
        @RequestHeader("Idempotency-Key") idempotencyKey: String,
        @RequestBody request: RecordPaymentRequest,
    ) = pay
        .execute(
            RecordPaymentCommand(
                accommodationId,
                bookingId,
                idempotencyKey,
                request.amount,
                request.method,
                request.reference,
                request.note,
            ),
        ).response()

    /** "Chuyển công nợ": `amount` must be the current balance; replays like a payment. */
    @PostMapping("/receivable-transfers")
    @ResponseStatus(HttpStatus.CREATED)
    fun transfer(
        @PathVariable accommodationId: String,
        @PathVariable bookingId: String,
        @RequestHeader("Idempotency-Key") idempotencyKey: String,
        @RequestBody request: TransferToReceivableRequest,
    ) = transfer
        .execute(
            TransferToReceivableCommand(
                accommodationId,
                bookingId,
                idempotencyKey,
                request.amount,
                request.partyName,
                request.note,
                request.contactName,
                request.contactPhone,
                request.contactEmail,
            ),
        ).response()

    @PostMapping("/refunds")
    @ResponseStatus(HttpStatus.CREATED)
    fun refund(
        @PathVariable accommodationId: String,
        @PathVariable bookingId: String,
        @RequestHeader("Idempotency-Key") idempotencyKey: String,
        @RequestBody request: RefundPaymentRequest,
    ) = refund
        .execute(
            RefundPaymentCommand(
                accommodationId,
                bookingId,
                idempotencyKey,
                request.amount,
                request.method,
                request.reason,
                request.sourcePaymentId,
            ),
        ).response()
}
