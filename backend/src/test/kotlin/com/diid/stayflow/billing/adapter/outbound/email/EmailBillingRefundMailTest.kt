package com.diid.stayflow.billing.adapter.outbound.email

import com.diid.stayflow.billing.application.port.outbound.BillingGuestContact
import com.diid.stayflow.shared.testing.MailProbe
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class EmailBillingRefundMailTest {
    private val probe = MailProbe()

    @Test
    fun `a refund tells the guest the amount and the booking code`() {
        EmailBillingRefundMail(
            probe.mailer,
            probe.notices,
        ).refunded(BillingGuestContact("Dũng", "guest@mail.test", "Sông Hàn", "BK26-0001"), 500_000)
        assertEquals(listOf("guest@mail.test"), probe.recipients())
        val text = probe.texts().single()
        assertTrue(text.contains("BK26-0001"))
        assertTrue(text.contains("500.000"))
    }
}
