package com.diid.stayflow.einvoice

import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceFailureMail
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceNoticeFailures
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceOwnerContact
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceOwners
import com.diid.stayflow.einvoice.application.service.EinvoiceFailureNotices
import com.diid.stayflow.einvoice.domain.model.Einvoice
import com.diid.stayflow.einvoice.domain.model.EinvoiceBuyer
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatus
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.`when`

class EinvoiceFailureNoticesTest {
    private val sent = mutableListOf<String>()
    private var known: EinvoiceOwnerContact? = EinvoiceOwnerContact("An", "owner@hotel.test", "Sông Hàn")
    private var lookupFails = false
    private val notices =
        EinvoiceFailureNotices(
            EinvoiceOwners {
                if (lookupFails) error("directory down")
                known
            },
            EinvoiceFailureMail { to, code, buyer, total -> sent += "${to.email} $code $buyer $total" },
            EinvoiceNoticeFailures { },
        )

    private fun invoice(status: EinvoiceStatus): Einvoice {
        val buyer = mock(EinvoiceBuyer::class.java)
        `when`(buyer.name).thenReturn("Công ty A")
        val invoice = mock(Einvoice::class.java)
        `when`(invoice.status).thenReturn(status)
        `when`(invoice.accommodationId).thenReturn("hotel")
        `when`(invoice.code).thenReturn("INV-1")
        `when`(invoice.id).thenReturn("inv-id")
        `when`(invoice.buyer).thenReturn(buyer)
        `when`(invoice.total).thenReturn(1_000L)
        return invoice
    }

    @Test
    fun `an invoice that moves into FAILED tells the Owner once`() {
        notices.moved(EinvoiceStatus.ISSUING, invoice(EinvoiceStatus.FAILED), null)
        assertEquals(listOf("owner@hotel.test INV-1 Công ty A 1000"), sent)
    }

    @Test
    fun `an invoice already FAILED or moving to another status tells nobody`() {
        notices.moved(EinvoiceStatus.FAILED, invoice(EinvoiceStatus.FAILED), null)
        notices.moved(EinvoiceStatus.ISSUING, invoice(EinvoiceStatus.ISSUED), null)
        assertTrue(sent.isEmpty())
    }

    @Test
    fun `an Owner who triggered the failure is not mailed about it`() {
        notices.moved(EinvoiceStatus.ISSUING, invoice(EinvoiceStatus.FAILED), "OWNER")
        notices.moved(EinvoiceStatus.ISSUING, invoice(EinvoiceStatus.FAILED), "STAFF")
        assertEquals(1, sent.size)
    }

    @Test
    fun `an unknown Owner or a failing lookup never breaks the status change`() {
        known = null
        notices.moved(EinvoiceStatus.ISSUING, invoice(EinvoiceStatus.FAILED), null)
        lookupFails = true
        notices.moved(EinvoiceStatus.ISSUING, invoice(EinvoiceStatus.FAILED), null)
        assertTrue(sent.isEmpty())
    }
}
