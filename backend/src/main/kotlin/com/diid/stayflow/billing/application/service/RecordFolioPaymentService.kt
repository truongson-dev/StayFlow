package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.command.FolioPaymentCommand
import com.diid.stayflow.billing.application.port.inbound.RecordFolioPaymentUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingAudit
import com.diid.stayflow.billing.application.port.outbound.BillingAuditEvent
import com.diid.stayflow.billing.application.port.outbound.BillingLocks
import com.diid.stayflow.billing.application.port.outbound.BillingStays
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.domain.exception.missing
import com.diid.stayflow.billing.domain.model.BillingAccount
import com.diid.stayflow.billing.domain.model.BillingAccountStatus
import com.diid.stayflow.billing.domain.model.PaymentIdempotency
import com.diid.stayflow.billing.domain.model.PaymentKind
import com.diid.stayflow.billing.domain.model.PaymentRequest
import com.diid.stayflow.billing.domain.model.ReceivableContact
import com.diid.stayflow.billing.domain.port.outbound.ReservationFolioRepository

class RecordFolioPaymentService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val ledger: FolioLedger,
    private val accounts: FolioAccounts,
    private val reservations: ReservationFolios,
    private val stays: BillingStays,
    private val desk: PaymentDesk,
    private val audit: BillingAudit,
    private val locks: BillingLocks,
    private val notices: RefundNotices,
) : RecordFolioPaymentUseCase {
    override fun execute(command: FolioPaymentCommand) =
        billingOperation {
            work.execute {
                val permission =
                    when {
                        command.refund -> BillingPermission.PAYMENT_REFUND
                        command.method == "DIRECT_BILL" -> BillingPermission.FOLIO_TRANSFER_RECEIVABLE
                        else -> BillingPermission.PAYMENT_CREATE
                    }
                val scope = access.require(command.accommodationId, permission, write = true)
                val request =
                    if (!command.refund && command.method == "DIRECT_BILL") {
                        val contact = ReceivableContact.of(command.contactName, command.contactPhone, command.contactEmail)
                        PaymentRequest.transfer(command.amount, command.debtor, command.note, contact)
                    } else {
                        PaymentRequest.of(
                            if (command.refund) PaymentKind.REFUND else PaymentKind.PAYMENT,
                            command.method,
                            command.amount,
                            command.reference,
                            command.note,
                            command.sourcePaymentId,
                        )
                    }
                PaymentIdempotency.requireKey(command.idempotencyKey)
                // Same lock order as the legacy booking payment API: request key, booking, folio, then Finance.
                locks.acquire(scope.id, "billing:payment:CLIENT:${command.idempotencyKey}")
                desk.secureHold(scope, ledger.byId(scope.id, command.folioId).folio.bookingId, request)
                val state = ledger.byId(scope.id, command.folioId, lock = true)
                command.reservationId?.let { reservations.requireCovered(state, it) }
                val account =
                    command.reservationId?.let { id ->
                        val stay = stays.find(scope.id, id) ?: missing("Reservation not found")
                        BillingAccount(
                            state.folio.id,
                            stay.code ?: accounts.read(state.folio).code,
                            when (stay.status) {
                                "PENDING" -> BillingAccountStatus.CONFIRMED
                                "IN_HOUSE" -> BillingAccountStatus.CHECKED_IN
                                "CHECKED_OUT" -> BillingAccountStatus.CHECKED_OUT
                                "NO_SHOW" -> BillingAccountStatus.NO_SHOW
                                else -> BillingAccountStatus.CANCELLED
                            },
                            stay.channel,
                            stay.bookingId,
                            settleAfterDeparture = true,
                        )
                    } ?: accounts.read(state.folio)
                val result = desk.takeFolio(scope, state.folio, account, command.idempotencyKey, request, command.reservationId)
                if (!result.idempotent) {
                    audit.record(
                        BillingAuditEvent(
                            scope.id,
                            if (command.refund) "billing.payment.refunded" else "billing.payment.recorded",
                            scope.author().type,
                            scope.author().id,
                            "payment",
                            result.payment.id,
                            scope.now,
                            after = mapOf("amount" to result.payment.amount, "method" to request.method.name),
                            links =
                                mapOf(
                                    "folio" to state.folio.id,
                                ) + listOfNotNull(command.reservationId?.let { "reservation" to it }).toMap(),
                            deduplicationKey = "billing.payment:${result.payment.id}",
                        ),
                    )
                    notices.refunded(scope.id, account.bookingId, request)
                }
                result
            }
        }
}
