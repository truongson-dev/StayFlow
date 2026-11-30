package com.diid.stayflow.billing

import com.diid.stayflow.billing.application.port.outbound.BillingGuestContact
import com.diid.stayflow.billing.application.port.outbound.BillingGuestContacts
import com.diid.stayflow.billing.application.port.outbound.BillingRefundMail
import com.diid.stayflow.billing.application.port.outbound.BillingRefundNoticeFailures
import com.diid.stayflow.billing.application.service.RefundNotices
import com.diid.stayflow.billing.domain.model.PaymentKind
import com.diid.stayflow.billing.domain.model.PaymentMethod
import com.diid.stayflow.billing.domain.model.PaymentRequest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class RefundNoticesTest {
    private val sent = mutableListOf<String>()
    private var contact: BillingGuestContact? = BillingGuestContact("Dũng", "guest@mail.test", "Sông Hàn", "BK26-0001")
    private var lookupFails = false
    private val notices =
        RefundNotices(
            BillingGuestContacts { _, _ ->
                if (lookupFails) error("directory down")
                contact
            },
            BillingRefundMail { to, amount -> sent += "${to.email} $amount" },
            BillingRefundNoticeFailures { },
        )

    private fun request(
        kind: PaymentKind = PaymentKind.REFUND,
        method: PaymentMethod = PaymentMethod.CASH,
    ) = PaymentRequest(kind, method, 500_000, null, null)

    @Test
    fun `a money refund tells the guest of the booking`() {
        notices.refunded("hotel", "booking", request())
        assertEquals(listOf("guest@mail.test 500000"), sent)
    }

    @Test
    fun `a payment, a refund on account and a folio without a booking tell nobody`() {
        notices.refunded("hotel", "booking", request(kind = PaymentKind.PAYMENT))
        notices.refunded("hotel", "booking", request(method = PaymentMethod.OTA_COLLECT))
        notices.refunded("hotel", null, request())
        assertTrue(sent.isEmpty())
    }

    @Test
    fun `a guest with no email on record is skipped silently and a failing lookup never undoes the refund`() {
        contact = null
        notices.refunded("hotel", "booking", request())
        lookupFails = true
        notices.refunded("hotel", "booking", request())
        assertTrue(sent.isEmpty())
    }
}
