package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.command.RecordGuestOrderPaymentCommand
import com.diid.stayflow.billing.application.port.inbound.RecordGuestOrderPaymentUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingLocks
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.domain.exception.invalidField
import com.diid.stayflow.billing.domain.model.MoneyKind
import com.diid.stayflow.billing.domain.model.PaymentIdempotencySource
import com.diid.stayflow.billing.domain.model.PaymentKind
import com.diid.stayflow.billing.domain.model.PaymentRequest

class RecordGuestOrderPaymentService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val desk: PaymentDesk,
    private val reservations: ReservationFolios,
    private val accounts: FolioAccounts,
    private val locks: BillingLocks,
) : RecordGuestOrderPaymentUseCase {
    override fun execute(command: RecordGuestOrderPaymentCommand) =
        billingOperation {
            work.execute {
                val scope = access.require(command.accommodationId, BillingPermission.PAYMENT_CREATE, write = true)
                if (command.orderId.isBlank()) invalidField("orderId", "Order identifier is required")
                val request = PaymentRequest.of(PaymentKind.PAYMENT, "CASH", command.amount, command.orderCode, null)
                val key = "guest-cash:${command.orderId}"
                locks.acquire(scope.id, "billing:payment:INTERNAL:$key")
                val state = reservations.target(scope.id, command.bookingId, command.reservationId, MoneyKind.SERVICE, scope.now)
                desk.takeFolio(
                    scope,
                    state.folio,
                    accounts.read(state.folio),
                    key,
                    request,
                    command.reservationId,
                    PaymentIdempotencySource.INTERNAL,
                )
            }
        }
}
