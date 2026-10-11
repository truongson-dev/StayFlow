package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.port.outbound.BillingGuestContacts
import com.diid.stayflow.billing.application.port.outbound.BillingRefundMail
import com.diid.stayflow.billing.application.port.outbound.BillingRefundNoticeFailures
import com.diid.stayflow.billing.domain.model.PaymentKind
import com.diid.stayflow.billing.domain.model.PaymentRequest

/**
 * The one place a recorded refund tells the guest that made the booking, when an email is on record. A refund on account
 * (credited to the OTA's or a debtor's receivable) returns no money to the guest and tells nobody. A replayed request is
 * never announced twice because callers announce only a payment they just recorded. A notice that cannot be prepared
 * never undoes the refund.
 */
class RefundNotices(
    private val contacts: BillingGuestContacts,
    private val mail: BillingRefundMail,
    private val failures: BillingRefundNoticeFailures,
) {
    fun refunded(
        accommodationId: String,
        bookingId: String?,
        request: PaymentRequest,
    ) {
        if (bookingId == null || request.kind != PaymentKind.REFUND || request.method.onAccount) return
        try {
            contacts.contact(accommodationId, bookingId)?.let { mail.refunded(it, request.amount) }
        } catch (_: RuntimeException) {
            failures.report(bookingId)
        }
    }
}
