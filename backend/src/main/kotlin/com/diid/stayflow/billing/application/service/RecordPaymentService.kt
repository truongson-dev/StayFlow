package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.command.RecordPaymentCommand
import com.diid.stayflow.billing.application.port.inbound.RecordPaymentUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingAudit
import com.diid.stayflow.billing.application.port.outbound.BillingAuditEvent
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.domain.model.PaymentKind
import com.diid.stayflow.billing.domain.model.PaymentRequest

class RecordPaymentService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val desk: PaymentDesk,
    private val audit: BillingAudit,
) : RecordPaymentUseCase {
    override fun execute(command: RecordPaymentCommand) =
        billingOperation {
            work.execute {
                val scope = access.require(command.accommodationId, BillingPermission.PAYMENT_CREATE, write = true)
                val request = PaymentRequest.of(PaymentKind.PAYMENT, command.method, command.amount, command.reference, command.note)
                val result = desk.take(scope, command.bookingId, command.idempotencyKey, request)
                if (!result.idempotent) {
                    audit.record(
                        BillingAuditEvent(
                            scope.id,
                            "billing.payment.recorded",
                            scope.actor?.type ?: "SYSTEM",
                            scope.actor?.id,
                            "payment",
                            result.payment.id,
                            scope.now,
                            before = emptyMap(),
                            after =
                                mapOf("amount" to command.amount, "method" to request.method.name),
                            links = mapOf("booking" to command.bookingId),
                            deduplicationKey = "billing.payment.recorded:${result.payment.id}",
                        ),
                    )
                }
                result
            }
        }
}
