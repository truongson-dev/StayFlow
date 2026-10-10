package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.command.RefundPaymentCommand
import com.diid.stayflow.billing.application.port.inbound.RefundPaymentUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingAudit
import com.diid.stayflow.billing.application.port.outbound.BillingAuditEvent
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.application.result.PaymentResult
import com.diid.stayflow.billing.domain.model.PaymentKind
import com.diid.stayflow.billing.domain.model.PaymentRequest

/**
 * A refund in money records a new cash OUT line (group REFUND); the original payment's line is never reversed. A
 * refund on account (OTA_COLLECT, DIRECT_BILL) credits the receivable of an earlier payment of that method instead.
 */
class RefundPaymentService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val desk: PaymentDesk,
    private val audit: BillingAudit,
    private val notices: RefundNotices,
) : RefundPaymentUseCase {
    override fun execute(command: RefundPaymentCommand) =
        billingOperation {
            work.execute {
                val scope = access.require(command.accommodationId, BillingPermission.PAYMENT_REFUND, write = true)
                val request =
                    PaymentRequest.of(
                        PaymentKind.REFUND,
                        command.method,
                        command.amount,
                        null,
                        command.reason,
                        command.sourcePaymentId,
                    )
                val result = desk.take(scope, command.bookingId, command.idempotencyKey, request)
                if (!result.idempotent) {
                    audit.paymentRefunded(scope, command.bookingId, result.payment)
                    notices.refunded(scope.id, command.bookingId, request)
                }
                result
            }
        }
}

/** The audit row of a refund, once per payment: callers write it only for a refund they just recorded. */
internal fun BillingAudit.paymentRefunded(
    scope: BillingScope,
    bookingId: String,
    payment: PaymentResult,
) {
    record(
        BillingAuditEvent(
            scope.id,
            "billing.payment.refunded",
            scope.actor?.type ?: "SYSTEM",
            scope.actor?.id,
            "payment",
            payment.id,
            scope.now,
            before = emptyMap(),
            after = mapOf("amount" to payment.amount, "method" to payment.method),
            links = mapOf("booking" to bookingId),
            deduplicationKey = "billing.payment.refunded:${payment.id}",
        ),
    )
}
