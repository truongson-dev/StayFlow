package com.diid.stayflow.einvoice.adapter.outbound.email

import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceOwnerContact
import com.diid.stayflow.shared.testing.MailProbe
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class EmailEinvoiceFailureMailTest {
    private val probe = MailProbe()

    @Test
    fun `a failed invoice tells the Owner which invoice and for how much`() {
        EmailEinvoiceFailureMail(
            probe.mailer,
            probe.notices,
        ).failed(EinvoiceOwnerContact("An", "owner@hotel.test", "Sông Hàn"), "INV-1", "Công ty A", 1_250_000)
        assertEquals(listOf("owner@hotel.test"), probe.recipients())
        val text = probe.texts().single()
        assertTrue(text.contains("INV-1"))
        assertTrue(text.contains("1.250.000"))
    }
}
